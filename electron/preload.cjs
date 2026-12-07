const { contextBridge, ipcRenderer } = require('electron');

/**
 * Secure preload bridge for Bunboard.
 * - contextIsolation: true
 * - nodeIntegration: false
 * - Only explicit, allowlisted IPC channels are exposed.
 */
contextBridge.exposeInMainWorld('bunboardDesktop', {
  isDesktop: true,
  platform: process.platform,

  // Storage & project folder
  initStorage: () => ipcRenderer.invoke('bunboard:storage:init'),
  selectProjectFolder: () => ipcRenderer.invoke('bunboard:storage:selectFolder'),
  saveProfileAs: (defaultName) =>
    ipcRenderer.invoke('bunboard:storage:saveProfileAs', defaultName),
  getProjectFolder: () => ipcRenderer.invoke('bunboard:storage:getFolder'),

  // Media Bin folder
  listMediaFolderFiles: () => ipcRenderer.invoke('bunboard:media:list'),
  readMediaFolderFile: (relativePath) =>
    ipcRenderer.invoke('bunboard:media:readFile', relativePath),
  createMediaSubfolder: (relativePath) =>
    ipcRenderer.invoke('bunboard:media:createSubfolder', relativePath),
  openMediaFolder: (subpath) => ipcRenderer.invoke('bunboard:media:openFolder', subpath),
  importFilesToMediaFolder: (targetSubfolder) =>
    ipcRenderer.invoke('bunboard:media:importToFolder', targetSubfolder),
  onMediaFolderChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('bunboard:media:changed', listener);
    return () => ipcRenderer.removeListener('bunboard:media:changed', listener);
  },

  // Projects
  listProjects: () => ipcRenderer.invoke('bunboard:projects:list'),
  getProject: (projectId) => ipcRenderer.invoke('bunboard:projects:get', projectId),
  saveProject: (project) => ipcRenderer.invoke('bunboard:projects:save', project),
  deleteProject: (projectId) => ipcRenderer.invoke('bunboard:projects:delete', projectId),

  // Sequences
  listSequences: (projectId) => ipcRenderer.invoke('bunboard:sequences:list', projectId),
  saveSequence: (sequence) => ipcRenderer.invoke('bunboard:sequences:save', sequence),
  deleteSequence: (sequenceId) => ipcRenderer.invoke('bunboard:sequences:delete', sequenceId),

  // Scenes
  listScenes: (projectId) => ipcRenderer.invoke('bunboard:scenes:list', projectId),
  saveScene: (scene) => ipcRenderer.invoke('bunboard:scenes:save', scene),
  deleteScene: (sceneId) => ipcRenderer.invoke('bunboard:scenes:delete', sceneId),

  // Reference Objects
  listReferenceObjects: (projectId) =>
    ipcRenderer.invoke('bunboard:refObjects:list', projectId),
  saveReferenceObject: (obj) => ipcRenderer.invoke('bunboard:refObjects:save', obj),
  saveReferenceObjectsBatch: (objs) =>
    ipcRenderer.invoke('bunboard:refObjects:saveBatch', objs),
  deleteReferenceObject: (objectId) =>
    ipcRenderer.invoke('bunboard:refObjects:delete', objectId),

  // Workspace State
  getWorkspaceState: (projectId) =>
    ipcRenderer.invoke('bunboard:workspaceState:get', projectId),
  saveWorkspaceState: (state) =>
    ipcRenderer.invoke('bunboard:workspaceState:save', state),

  // Frames
  listFrames: (projectId, sceneId) =>
    ipcRenderer.invoke('bunboard:frames:list', projectId, sceneId),
  saveFrame: (frame) => ipcRenderer.invoke('bunboard:frames:save', frame),
  deleteFrame: (frameId) => ipcRenderer.invoke('bunboard:frames:delete', frameId),

  // Canvas Objects
  listCanvasObjects: (frameId) => ipcRenderer.invoke('bunboard:objects:listByFrame', frameId),
  listProjectCanvasObjects: (projectId) =>
    ipcRenderer.invoke('bunboard:objects:listByProject', projectId),
  saveCanvasObject: (obj) => ipcRenderer.invoke('bunboard:objects:save', obj),
  saveCanvasObjectsBatch: (objs) => ipcRenderer.invoke('bunboard:objects:saveBatch', objs),
  deleteCanvasObject: (objectId) => ipcRenderer.invoke('bunboard:objects:delete', objectId),

  // Assets
  listAssets: (projectId) => ipcRenderer.invoke('bunboard:assets:list', projectId),
  getAsset: (assetId) => ipcRenderer.invoke('bunboard:assets:get', assetId),
  saveAsset: (asset, data) => ipcRenderer.invoke('bunboard:assets:save', asset, data),
  getAssetData: (asset) => ipcRenderer.invoke('bunboard:assets:getData', asset),
  deleteAsset: (assetId) => ipcRenderer.invoke('bunboard:assets:delete', assetId),

  // Audio Tracks & Clips
  listAudioTracks: (projectId) => ipcRenderer.invoke('bunboard:tracks:list', projectId),
  saveAudioTrack: (track) => ipcRenderer.invoke('bunboard:tracks:save', track),
  deleteAudioTrack: (trackId) => ipcRenderer.invoke('bunboard:tracks:delete', trackId),

  listAudioClips: (projectId, trackId) =>
    ipcRenderer.invoke('bunboard:clips:list', projectId, trackId),
  saveAudioClip: (clip) => ipcRenderer.invoke('bunboard:clips:save', clip),
  deleteAudioClip: (clipId) => ipcRenderer.invoke('bunboard:clips:delete', clipId),

  // Snapshots & Backups
  exportProjectSnapshot: (projectId) =>
    ipcRenderer.invoke('bunboard:snapshots:export', projectId),
  importProjectSnapshot: (snapshot, assetBinaries) =>
    ipcRenderer.invoke('bunboard:snapshots:import', snapshot, assetBinaries),
  createBackup: (projectId, label) =>
    ipcRenderer.invoke('bunboard:backups:create', projectId, label),
  listBackups: (projectId) => ipcRenderer.invoke('bunboard:backups:list', projectId),
  restoreBackup: (backupId) => ipcRenderer.invoke('bunboard:backups:restore', backupId),

  // Native Dialogs & Clipboard
  openImageFiles: () => ipcRenderer.invoke('bunboard:dialog:openImages'),
  openAudioFiles: () => ipcRenderer.invoke('bunboard:dialog:openAudio'),
  saveProjectBundle: (defaultName, data) =>
    ipcRenderer.invoke('bunboard:dialog:saveBundle', defaultName, data),
  openProjectBundle: () => ipcRenderer.invoke('bunboard:dialog:openBundle'),
  readClipboardImage: () => ipcRenderer.invoke('bunboard:clipboard:readImage'),
});
