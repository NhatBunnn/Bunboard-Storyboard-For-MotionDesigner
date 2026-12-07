import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import { watch as fsWatch } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ElectronProjectStore } from './storage/ElectronProjectStore.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_STORAGE_ROOT = path.join(app.getPath('userData'), 'BunboardProjects');
const store = new ElectronProjectStore(DEFAULT_STORAGE_ROOT);
let mediaWatcher = null;
let mediaWatchTimer = null;

function notifyMediaChanged() {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('bunboard:media:changed');
    }
  }
}

function startMediaWatcher() {
  if (mediaWatcher) {
    try {
      mediaWatcher.close();
    } catch {
      // Ignore close error
    }
    mediaWatcher = null;
  }
  const mediaDir = store.mediaDir();
  try {
    mediaWatcher = fsWatch(mediaDir, { recursive: true }, () => {
      if (mediaWatchTimer) clearTimeout(mediaWatchTimer);
      mediaWatchTimer = setTimeout(() => {
        notifyMediaChanged();
      }, 250);
    });
  } catch {
    // Fallback if recursive watch is unsupported on some platforms
  }
}

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
};

function toArrayBuffer(buf) {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function registerIpcHandlers() {
  ipcMain.handle('bunboard:storage:init', async () => {
    const res = await store.initialize();
    startMediaWatcher();
    return res;
  });
  ipcMain.handle('bunboard:storage:getFolder', () => store.storageRoot);
  ipcMain.handle('bunboard:storage:selectFolder', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Open Bunboard Profile Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    await store.setStorageRoot(result.filePaths[0]);
    startMediaWatcher();
    notifyMediaChanged();
    return store.storageRoot;
  });
  ipcMain.handle('bunboard:storage:saveProfileAs', async (_e, defaultName) => {
    const suggested = defaultName
      ? path.join(path.dirname(store.storageRoot), defaultName)
      : path.join(path.dirname(store.storageRoot), 'BunboardProfile');
    const result = await dialog.showSaveDialog({
      title: 'Save Profile As (Create Project Folder)',
      defaultPath: suggested,
      buttonLabel: 'Create Profile Folder',
    });
    if (result.canceled || !result.filePath) return null;
    await store.saveProfileAs(result.filePath);
    startMediaWatcher();
    notifyMediaChanged();
    return store.storageRoot;
  });

  // Media Bin Folder (Premiere-style project media folder)
  ipcMain.handle('bunboard:media:list', () => store.listMediaFolderFiles());
  ipcMain.handle('bunboard:media:readFile', (_e, relativePath) =>
    store.readMediaFolderFile(relativePath),
  );
  ipcMain.handle('bunboard:media:createSubfolder', async (_e, relativePath) => {
    const created = await store.createMediaSubfolder(relativePath);
    notifyMediaChanged();
    return created;
  });
  ipcMain.handle('bunboard:media:openFolder', async (_e, subpath) => {
    await store.ensureMediaFolders();
    const target = subpath ? store.safeMediaPath(subpath) : store.mediaDir();
    await shell.openPath(target);
    return target;
  });
  ipcMain.handle('bunboard:media:importToFolder', async (_e, targetSubfolder = '') => {
    const result = await dialog.showOpenDialog({
      title: 'Add Media Files to Profile Folder',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'All Media',
          extensions: [
            'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp',
            'mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac',
            'mp4', 'mov', 'webm', 'mkv', 'avi',
          ],
        },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'] },
        { name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'] },
        { name: 'Video', extensions: ['mp4', 'mov', 'webm', 'mkv', 'avi'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    const added = [];
    for (const filePath of result.filePaths) {
      const buf = await fs.readFile(filePath);
      const baseName = path.basename(filePath);
      const ext = path.extname(baseName).toLowerCase();
      let folder = targetSubfolder;
      if (!folder) {
        if (['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac'].includes(ext)) folder = 'Audio';
        else if (['.mp4', '.mov', '.webm', '.mkv', '.avi'].includes(ext)) folder = 'Video';
        else if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp'].includes(ext)) {
          folder = 'Images';
        }
      }
      const rel = folder ? `${folder}/${baseName}` : baseName;
      await store.saveMediaFolderFile(rel, buf);
      added.push(rel);
    }
    notifyMediaChanged();
    return added;
  });

  // Projects
  ipcMain.handle('bunboard:projects:list', () => store.listProjects());
  ipcMain.handle('bunboard:projects:get', (_e, id) => store.getProject(id));
  ipcMain.handle('bunboard:projects:save', (_e, project) => store.saveProject(project));
  ipcMain.handle('bunboard:projects:delete', (_e, id) => store.deleteProject(id));

  // Sequences
  ipcMain.handle('bunboard:sequences:list', (_e, projectId) =>
    store.listSequences(projectId),
  );
  ipcMain.handle('bunboard:sequences:save', (_e, sequence) =>
    store.saveSequence(sequence),
  );
  ipcMain.handle('bunboard:sequences:delete', (_e, sequenceId) =>
    store.deleteSequence(sequenceId),
  );

  // Scenes
  ipcMain.handle('bunboard:scenes:list', (_e, projectId) => store.listScenes(projectId));
  ipcMain.handle('bunboard:scenes:save', (_e, scene) => store.saveScene(scene));
  ipcMain.handle('bunboard:scenes:delete', (_e, sceneId) => store.deleteScene(sceneId));

  // Reference Objects
  ipcMain.handle('bunboard:refObjects:list', (_e, projectId) =>
    store.listReferenceObjects(projectId),
  );
  ipcMain.handle('bunboard:refObjects:save', (_e, obj) =>
    store.saveReferenceObject(obj),
  );
  ipcMain.handle('bunboard:refObjects:saveBatch', (_e, objs) =>
    store.saveReferenceObjectsBatch(objs),
  );
  ipcMain.handle('bunboard:refObjects:delete', (_e, id) =>
    store.deleteReferenceObject(id),
  );

  // Workspace State
  ipcMain.handle('bunboard:workspaceState:get', (_e, projectId) =>
    store.getWorkspaceState(projectId),
  );
  ipcMain.handle('bunboard:workspaceState:save', (_e, state) =>
    store.saveWorkspaceState(state),
  );

  // Frames
  ipcMain.handle('bunboard:frames:list', (_e, projectId, sceneId) =>
    store.listFrames(projectId, sceneId),
  );
  ipcMain.handle('bunboard:frames:save', (_e, frame) => store.saveFrame(frame));
  ipcMain.handle('bunboard:frames:delete', (_e, frameId) => store.deleteFrame(frameId));

  // Canvas Objects
  ipcMain.handle('bunboard:objects:listByFrame', (_e, frameId) =>
    store.listCanvasObjects(frameId),
  );
  ipcMain.handle('bunboard:objects:listByProject', (_e, projectId) =>
    store.listProjectCanvasObjects(projectId),
  );
  ipcMain.handle('bunboard:objects:save', (_e, obj) => store.saveCanvasObject(obj));
  ipcMain.handle('bunboard:objects:saveBatch', (_e, objs) =>
    store.saveCanvasObjectsBatch(objs),
  );
  ipcMain.handle('bunboard:objects:delete', (_e, id) => store.deleteCanvasObject(id));

  // Assets
  ipcMain.handle('bunboard:assets:list', (_e, projectId) => store.listAssets(projectId));
  ipcMain.handle('bunboard:assets:get', (_e, assetId) => store.getAsset(assetId));
  ipcMain.handle('bunboard:assets:save', (_e, asset, data) => store.saveAsset(asset, data));
  ipcMain.handle('bunboard:assets:getData', (_e, asset) => store.getAssetData(asset));
  ipcMain.handle('bunboard:assets:delete', (_e, assetId) => store.deleteAsset(assetId));

  // Audio Tracks & Clips
  ipcMain.handle('bunboard:tracks:list', (_e, projectId) =>
    store.listAudioTracks(projectId),
  );
  ipcMain.handle('bunboard:tracks:save', (_e, track) => store.saveAudioTrack(track));
  ipcMain.handle('bunboard:tracks:delete', (_e, trackId) =>
    store.deleteAudioTrack(trackId),
  );

  ipcMain.handle('bunboard:clips:list', (_e, projectId, trackId) =>
    store.listAudioClips(projectId, trackId),
  );
  ipcMain.handle('bunboard:clips:save', (_e, clip) => store.saveAudioClip(clip));
  ipcMain.handle('bunboard:clips:delete', (_e, clipId) => store.deleteAudioClip(clipId));

  // Snapshots & Backups
  ipcMain.handle('bunboard:snapshots:export', (_e, projectId) =>
    store.exportProjectSnapshot(projectId),
  );
  ipcMain.handle('bunboard:snapshots:import', (_e, snapshot, assetBinaries) =>
    store.importProjectSnapshot(snapshot, assetBinaries),
  );
  ipcMain.handle('bunboard:backups:create', (_e, projectId, label) =>
    store.createBackup(projectId, label),
  );
  ipcMain.handle('bunboard:backups:list', (_e, projectId) => store.listBackups(projectId));
  ipcMain.handle('bunboard:backups:restore', (_e, backupId) =>
    store.restoreBackup(backupId),
  );

  // Native File Dialogs & Clipboard
  ipcMain.handle('bunboard:dialog:openImages', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Import Images',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
    });
    if (result.canceled) return [];
    const files = [];
    for (const filePath of result.filePaths) {
      const buf = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      files.push({
        name: path.basename(filePath),
        mimeType: MIME_BY_EXT[ext] || 'image/png',
        data: toArrayBuffer(buf),
      });
    }
    return files;
  });

  ipcMain.handle('bunboard:dialog:openAudio', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Import Audio',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac'] }],
    });
    if (result.canceled) return [];
    const files = [];
    for (const filePath of result.filePaths) {
      const buf = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      files.push({
        name: path.basename(filePath),
        mimeType: MIME_BY_EXT[ext] || 'audio/mpeg',
        data: toArrayBuffer(buf),
      });
    }
    return files;
  });

  ipcMain.handle('bunboard:dialog:saveBundle', async (_e, defaultName, data) => {
    const result = await dialog.showSaveDialog({
      title: 'Export Bunboard Project',
      defaultPath: defaultName,
      filters: [{ name: 'Bunboard Project', extensions: ['bunboard'] }],
    });
    if (result.canceled || !result.filePath) return false;
    await fs.writeFile(result.filePath, Buffer.from(data));
    return true;
  });

  ipcMain.handle('bunboard:dialog:openBundle', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Import Bunboard Project',
      properties: ['openFile'],
      filters: [{ name: 'Bunboard Project', extensions: ['bunboard', 'zip'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const buf = await fs.readFile(filePath);
    return {
      name: path.basename(filePath),
      mimeType: 'application/zip',
      data: toArrayBuffer(buf),
    };
  });

  ipcMain.handle('bunboard:clipboard:readImage', () => {
    const image = clipboard.readImage();
    if (image.isEmpty()) return null;
    const pngBuf = image.toPNG();
    return {
      name: `clipboard-${Date.now()}.png`,
      mimeType: 'image/png',
      data: toArrayBuffer(pngBuf),
    };
  });
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(async () => {
  await store.initialize();
  startMediaWatcher();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
