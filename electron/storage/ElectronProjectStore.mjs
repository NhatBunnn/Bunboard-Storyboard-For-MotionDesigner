import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

/**
 * Controlled SQLite + Native Filesystem store for Electron desktop runtime.
 * Structured entities live in SQLite (bunboard.sqlite); binary assets and
 * backup archives live in controlled subdirectories under storageRoot.
 */
export class ElectronProjectStore {
  /** @type {string} */
  storageRoot;
  /** @type {DatabaseSync | null} */
  db = null;

  constructor(storageRoot) {
    this.storageRoot = path.resolve(storageRoot);
  }

  async initialize() {
    await fs.mkdir(this.storageRoot, { recursive: true });
    await fs.mkdir(this.assetsDir(), { recursive: true });
    await fs.mkdir(this.backupsDir(), { recursive: true });
    await this.ensureMediaFolders();

    const dbPath = path.join(this.storageRoot, 'bunboard.sqlite');
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        updated_at TEXT NOT NULL,
        data TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sequences (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sequences_project ON sequences(project_id);

      CREATE TABLE IF NOT EXISTS reference_objects (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        z_index INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ref_objects_project ON reference_objects(project_id);

      CREATE TABLE IF NOT EXISTS workspace_states (
        project_id TEXT PRIMARY KEY,
        updated_at TEXT NOT NULL,
        data TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scenes (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_scenes_project ON scenes(project_id);

      CREATE TABLE IF NOT EXISTS frames (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        scene_id TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_frames_project ON frames(project_id);
      CREATE INDEX IF NOT EXISTS idx_frames_scene ON frames(scene_id);

      CREATE TABLE IF NOT EXISTS canvas_objects (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        frame_id TEXT NOT NULL,
        z_index INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_objects_frame ON canvas_objects(frame_id);
      CREATE INDEX IF NOT EXISTS idx_objects_project ON canvas_objects(project_id);

      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        storage_key TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_assets_project ON assets(project_id);

      CREATE TABLE IF NOT EXISTS audio_tracks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tracks_project ON audio_tracks(project_id);

      CREATE TABLE IF NOT EXISTS audio_clips (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        track_id TEXT NOT NULL,
        start_time_ms REAL NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_clips_project ON audio_clips(project_id);
      CREATE INDEX IF NOT EXISTS idx_clips_track ON audio_clips(track_id);

      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        label TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        file_name TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_backups_project ON backups(project_id);
    `);

    return { storageRoot: this.storageRoot, backend: 'sqlite+fs' };
  }

  async setStorageRoot(newRoot) {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.storageRoot = path.resolve(newRoot);
    return this.initialize();
  }

  assetsDir() {
    return path.join(this.storageRoot, 'assets');
  }

  backupsDir() {
    return path.join(this.storageRoot, 'backups');
  }

  mediaDir() {
    return path.join(this.storageRoot, 'media');
  }

  async ensureMediaFolders() {
    await fs.mkdir(this.mediaDir(), { recursive: true });
    await fs.mkdir(path.join(this.mediaDir(), 'Audio'), { recursive: true });
    await fs.mkdir(path.join(this.mediaDir(), 'Images'), { recursive: true });
    await fs.mkdir(path.join(this.mediaDir(), 'Video'), { recursive: true });
  }

  safeMediaPath(relativePath) {
    const normalized = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const resolved = path.resolve(this.mediaDir(), normalized);
    const rootWithSep = this.mediaDir() + path.sep;
    if (resolved !== this.mediaDir() && !resolved.startsWith(rootWithSep)) {
      throw new Error('Invalid media relative path');
    }
    return resolved;
  }

  safeAssetPath(storageKey) {
    const safeName = String(storageKey).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(this.assetsDir(), safeName);
    if (!resolved.startsWith(this.assetsDir() + path.sep)) {
      throw new Error('Invalid asset storage key');
    }
    return resolved;
  }

  ensureDb() {
    if (!this.db) throw new Error('ElectronProjectStore not initialized');
    return this.db;
  }

  // Projects
  listProjects() {
    const db = this.ensureDb();
    const rows = db.prepare('SELECT data FROM projects ORDER BY updated_at DESC').all();
    return rows.map((r) => JSON.parse(r.data));
  }

  getProject(projectId) {
    const db = this.ensureDb();
    const row = db.prepare('SELECT data FROM projects WHERE id = ?').get(projectId);
    return row ? JSON.parse(row.data) : null;
  }

  saveProject(project) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO projects (id, updated_at, data) VALUES (?, ?, ?)',
    ).run(project.id, project.updatedAt, JSON.stringify(project));
    return project;
  }

  async deleteProject(projectId) {
    const assets = this.listAssets(projectId);
    for (const asset of assets) {
      await fs.rm(this.safeAssetPath(asset.storageKey), { force: true });
    }
    const db = this.ensureDb();
    const backups = db
      .prepare('SELECT file_name FROM backups WHERE project_id = ?')
      .all(projectId);
    for (const b of backups) {
      await fs.rm(path.join(this.backupsDir(), b.file_name), { force: true });
    }
    db.prepare('DELETE FROM audio_clips WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM audio_tracks WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM assets WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM canvas_objects WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM reference_objects WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM workspace_states WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM frames WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM scenes WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM sequences WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM backups WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
  }

  // Sequences
  listSequences(projectId) {
    const db = this.ensureDb();
    const rows = db
      .prepare('SELECT data FROM sequences WHERE project_id = ? ORDER BY sort_order ASC')
      .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveSequence(sequence) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO sequences (id, project_id, sort_order, data) VALUES (?, ?, ?, ?)',
    ).run(sequence.id, sequence.projectId, sequence.order, JSON.stringify(sequence));
    return sequence;
  }

  deleteSequence(sequenceId) {
    const db = this.ensureDb();
    db.prepare('DELETE FROM sequences WHERE id = ?').run(sequenceId);
  }

  // Scenes
  listScenes(projectId) {
    const db = this.ensureDb();
    const rows = db
      .prepare('SELECT data FROM scenes WHERE project_id = ? ORDER BY sort_order ASC')
      .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveScene(scene) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO scenes (id, project_id, sort_order, data) VALUES (?, ?, ?, ?)',
    ).run(scene.id, scene.projectId, scene.order, JSON.stringify(scene));
    return scene;
  }

  deleteScene(sceneId) {
    const db = this.ensureDb();
    const frames = db.prepare('SELECT id FROM frames WHERE scene_id = ?').all(sceneId);
    for (const f of frames) {
      this.deleteFrame(f.id);
    }
    db.prepare('DELETE FROM scenes WHERE id = ?').run(sceneId);
  }

  // Frames
  listFrames(projectId, sceneId) {
    const db = this.ensureDb();
    const rows = sceneId
      ? db
          .prepare('SELECT data FROM frames WHERE scene_id = ? ORDER BY sort_order ASC')
          .all(sceneId)
      : db
          .prepare('SELECT data FROM frames WHERE project_id = ? ORDER BY sort_order ASC')
          .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveFrame(frame) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO frames (id, project_id, scene_id, sort_order, data) VALUES (?, ?, ?, ?, ?)',
    ).run(frame.id, frame.projectId, frame.sceneId, frame.order, JSON.stringify(frame));
    return frame;
  }

  deleteFrame(frameId) {
    const db = this.ensureDb();
    db.prepare('DELETE FROM canvas_objects WHERE frame_id = ?').run(frameId);
    db.prepare('DELETE FROM frames WHERE id = ?').run(frameId);
  }

  // Canvas Objects
  listCanvasObjects(frameId) {
    const db = this.ensureDb();
    const rows = db
      .prepare('SELECT data FROM canvas_objects WHERE frame_id = ? ORDER BY z_index ASC')
      .all(frameId);
    return rows.map((r) => JSON.parse(r.data));
  }

  listProjectCanvasObjects(projectId) {
    const db = this.ensureDb();
    const rows = db
      .prepare('SELECT data FROM canvas_objects WHERE project_id = ?')
      .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveCanvasObject(obj) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO canvas_objects (id, project_id, frame_id, z_index, data) VALUES (?, ?, ?, ?, ?)',
    ).run(obj.id, obj.projectId, obj.frameId, obj.zIndex, JSON.stringify(obj));
    return obj;
  }

  saveCanvasObjectsBatch(objs) {
    for (const obj of objs) {
      this.saveCanvasObject(obj);
    }
    return objs;
  }

  deleteCanvasObject(objectId) {
    const db = this.ensureDb();
    db.prepare('DELETE FROM canvas_objects WHERE id = ?').run(objectId);
  }

  // Reference Objects
  listReferenceObjects(projectId) {
    const db = this.ensureDb();
    const rows = db
      .prepare('SELECT data FROM reference_objects WHERE project_id = ? ORDER BY z_index ASC')
      .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveReferenceObject(obj) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO reference_objects (id, project_id, z_index, data) VALUES (?, ?, ?, ?)',
    ).run(obj.id, obj.projectId, obj.zIndex, JSON.stringify(obj));
    return obj;
  }

  saveReferenceObjectsBatch(objs) {
    for (const obj of objs) {
      this.saveReferenceObject(obj);
    }
    return objs;
  }

  deleteReferenceObject(objectId) {
    const db = this.ensureDb();
    db.prepare('DELETE FROM reference_objects WHERE id = ?').run(objectId);
  }

  // Workspace State
  getWorkspaceState(projectId) {
    const db = this.ensureDb();
    const row = db
      .prepare('SELECT data FROM workspace_states WHERE project_id = ?')
      .get(projectId);
    return row ? JSON.parse(row.data) : null;
  }

  saveWorkspaceState(state) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO workspace_states (project_id, updated_at, data) VALUES (?, ?, ?)',
    ).run(state.projectId, state.updatedAt, JSON.stringify(state));
    return state;
  }

  // Assets
  listAssets(projectId) {
    const db = this.ensureDb();
    const rows = db.prepare('SELECT data FROM assets WHERE project_id = ?').all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  getAsset(assetId) {
    const db = this.ensureDb();
    const row = db.prepare('SELECT data FROM assets WHERE id = ?').get(assetId);
    return row ? JSON.parse(row.data) : null;
  }

  async saveAsset(asset, arrayBuffer) {
    const filePath = this.safeAssetPath(asset.storageKey);
    await fs.writeFile(filePath, Buffer.from(arrayBuffer));
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO assets (id, project_id, storage_key, data) VALUES (?, ?, ?, ?)',
    ).run(asset.id, asset.projectId, asset.storageKey, JSON.stringify(asset));
    return asset;
  }

  async getAssetData(asset) {
    const filePath = this.safeAssetPath(asset.storageKey);
    try {
      const buf = await fs.readFile(filePath);
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    } catch {
      return null;
    }
  }

  async deleteAsset(assetId) {
    const asset = this.getAsset(assetId);
    if (asset) {
      await fs.rm(this.safeAssetPath(asset.storageKey), { force: true });
    }
    const db = this.ensureDb();
    db.prepare('DELETE FROM assets WHERE id = ?').run(assetId);
  }

  // Audio Tracks & Clips
  listAudioTracks(projectId) {
    const db = this.ensureDb();
    const rows = db
      .prepare('SELECT data FROM audio_tracks WHERE project_id = ? ORDER BY sort_order ASC')
      .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveAudioTrack(track) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO audio_tracks (id, project_id, sort_order, data) VALUES (?, ?, ?, ?)',
    ).run(track.id, track.projectId, track.order, JSON.stringify(track));
    return track;
  }

  deleteAudioTrack(trackId) {
    const db = this.ensureDb();
    db.prepare('DELETE FROM audio_clips WHERE track_id = ?').run(trackId);
    db.prepare('DELETE FROM audio_tracks WHERE id = ?').run(trackId);
  }

  listAudioClips(projectId, trackId) {
    const db = this.ensureDb();
    const rows = trackId
      ? db
          .prepare('SELECT data FROM audio_clips WHERE track_id = ? ORDER BY start_time_ms ASC')
          .all(trackId)
      : db
          .prepare('SELECT data FROM audio_clips WHERE project_id = ? ORDER BY start_time_ms ASC')
          .all(projectId);
    return rows.map((r) => JSON.parse(r.data));
  }

  saveAudioClip(clip) {
    const db = this.ensureDb();
    db.prepare(
      'INSERT OR REPLACE INTO audio_clips (id, project_id, track_id, start_time_ms, data) VALUES (?, ?, ?, ?, ?)',
    ).run(clip.id, clip.projectId, clip.trackId, clip.startTimeMs, JSON.stringify(clip));
    return clip;
  }

  deleteAudioClip(clipId) {
    const db = this.ensureDb();
    db.prepare('DELETE FROM audio_clips WHERE id = ?').run(clipId);
  }

  // Snapshots & Backups
  exportProjectSnapshot(projectId) {
    const project = this.getProject(projectId);
    if (!project) throw new Error(`Project not found: ${projectId}`);
    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      project,
      sequences: this.listSequences(projectId),
      scenes: this.listScenes(projectId),
      frames: this.listFrames(projectId),
      objects: this.listProjectCanvasObjects(projectId),
      referenceObjects: this.listReferenceObjects(projectId),
      assets: this.listAssets(projectId),
      tracks: this.listAudioTracks(projectId),
      clips: this.listAudioClips(projectId),
      workspaceState: this.getWorkspaceState(projectId),
    };
  }

  async importProjectSnapshot(snapshot, assetBinaries) {
    this.saveProject(snapshot.project);
    if (snapshot.sequences) {
      for (const seq of snapshot.sequences) this.saveSequence(seq);
    }
    for (const s of snapshot.scenes) this.saveScene(s);
    for (const f of snapshot.frames) this.saveFrame(f);
    this.saveCanvasObjectsBatch(snapshot.objects);
    if (snapshot.referenceObjects) {
      this.saveReferenceObjectsBatch(snapshot.referenceObjects);
    }
    if (snapshot.workspaceState) {
      this.saveWorkspaceState(snapshot.workspaceState);
    }
    for (const t of snapshot.tracks) this.saveAudioTrack(t);
    for (const c of snapshot.clips) this.saveAudioClip(c);
    for (const a of snapshot.assets) {
      const bin = assetBinaries[a.id] ?? assetBinaries[a.storageKey];
      if (bin) {
        await this.saveAsset(a, bin);
      } else {
        const db = this.ensureDb();
        db.prepare(
          'INSERT OR REPLACE INTO assets (id, project_id, storage_key, data) VALUES (?, ?, ?, ?)',
        ).run(a.id, a.projectId, a.storageKey, JSON.stringify(a));
      }
    }
    return snapshot.project;
  }

  async createBackup(projectId, label = 'Autosave') {
    const snapshot = this.exportProjectSnapshot(projectId);
    const assetBase64 = {};
    for (const asset of snapshot.assets) {
      const buf = await this.getAssetData(asset);
      if (buf) {
        assetBase64[asset.id] = Buffer.from(buf).toString('base64');
      }
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const fileName = `${projectId}_${id}.json`;
    const payload = JSON.stringify({ snapshot, assetBase64 });
    await fs.writeFile(path.join(this.backupsDir(), fileName), payload, 'utf8');

    const sizeBytes = Buffer.byteLength(payload, 'utf8');
    const db = this.ensureDb();
    db.prepare(
      'INSERT INTO backups (id, project_id, created_at, label, size_bytes, file_name) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, projectId, createdAt, label, sizeBytes, fileName);

    return { id, projectId, createdAt, label, sizeBytes };
  }

  listBackups(projectId) {
    const db = this.ensureDb();
    const rows = db
      .prepare(
        'SELECT id, project_id as projectId, created_at as createdAt, label, size_bytes as sizeBytes FROM backups WHERE project_id = ? ORDER BY created_at DESC',
      )
      .all(projectId);
    return rows;
  }

  async restoreBackup(backupId) {
    const db = this.ensureDb();
    const row = db.prepare('SELECT file_name FROM backups WHERE id = ?').get(backupId);
    if (!row) throw new Error(`Backup not found: ${backupId}`);

    const raw = await fs.readFile(path.join(this.backupsDir(), row.file_name), 'utf8');
    const parsed = JSON.parse(raw);
    const binaries = {};
    for (const [assetId, b64] of Object.entries(parsed.assetBase64 || {})) {
      const buf = Buffer.from(b64, 'base64');
      binaries[assetId] = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    }
    return this.importProjectSnapshot(parsed.snapshot, binaries);
  }

  /**
   * Save the current profile (database, assets, backups, and media folder)
   * into a brand-new folder on disk and switch storageRoot to it.
   */
  async saveProfileAs(targetDir) {
    const resolvedTarget = path.resolve(targetDir);
    if (resolvedTarget === this.storageRoot) {
      await this.ensureMediaFolders();
      return { storageRoot: this.storageRoot, backend: 'sqlite+fs' };
    }

    const previousRoot = this.storageRoot;
    if (this.db) {
      try {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch {
        // Ignore checkpoint errors before closing
      }
      this.db.close();
      this.db = null;
    }

    await fs.mkdir(resolvedTarget, { recursive: true });

    const copyDirIfExists = async (src, dest) => {
      try {
        await fs.access(src);
        await fs.cp(src, dest, { recursive: true, force: true });
      } catch {
        // Ignore missing optional folder
      }
    };

    const copyFileIfExists = async (src, dest) => {
      try {
        await fs.access(src);
        await fs.copyFile(src, dest);
      } catch {
        // Ignore missing optional file
      }
    };

    await copyFileIfExists(
      path.join(previousRoot, 'bunboard.sqlite'),
      path.join(resolvedTarget, 'bunboard.sqlite'),
    );
    await copyDirIfExists(
      path.join(previousRoot, 'assets'),
      path.join(resolvedTarget, 'assets'),
    );
    await copyDirIfExists(
      path.join(previousRoot, 'backups'),
      path.join(resolvedTarget, 'backups'),
    );
    await copyDirIfExists(
      path.join(previousRoot, 'media'),
      path.join(resolvedTarget, 'media'),
    );

    this.storageRoot = resolvedTarget;
    return this.initialize();
  }

  async listMediaFolderFiles() {
    await this.ensureMediaFolders();
    const mediaRoot = this.mediaDir();
    const items = [];
    const folders = [];

    const classifyExt = (ext) => {
      const imageExts = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.bmp': 'image/bmp',
      };
      const audioExts = {
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.ogg': 'audio/ogg',
        '.m4a': 'audio/mp4',
        '.flac': 'audio/flac',
        '.aac': 'audio/aac',
      };
      const videoExts = {
        '.mp4': 'video/mp4',
        '.mov': 'video/quicktime',
        '.webm': 'video/webm',
        '.mkv': 'video/x-matroska',
        '.avi': 'video/x-msvideo',
      };
      if (imageExts[ext]) return { kind: 'image', mimeType: imageExts[ext] };
      if (audioExts[ext]) return { kind: 'audio', mimeType: audioExts[ext] };
      if (videoExts[ext]) return { kind: 'video', mimeType: videoExts[ext] };
      return { kind: 'document', mimeType: 'application/octet-stream' };
    };

    const walk = async (dir, relBase) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'Thumbs.db') continue;
        const fullPath = path.join(dir, entry.name);
        const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          folders.push(relPath);
          await walk(fullPath, relPath);
        } else if (entry.isFile()) {
          const stat = await fs.stat(fullPath);
          const ext = path.extname(entry.name).toLowerCase();
          const { kind, mimeType } = classifyExt(ext);
          items.push({
            relativePath: relPath,
            name: entry.name,
            folder: relBase,
            kind,
            mimeType,
            sizeBytes: stat.size,
            modifiedAt: stat.mtime.toISOString(),
          });
        }
      }
    };

    await walk(mediaRoot, '');
    folders.sort((a, b) => a.localeCompare(b));
    items.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    return { mediaRoot, folders, items };
  }

  async readMediaFolderFile(relativePath) {
    const filePath = this.safeMediaPath(relativePath);
    const buf = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mimeMap = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.bmp': 'image/bmp',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.m4a': 'audio/mp4',
      '.flac': 'audio/flac',
      '.aac': 'audio/aac',
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.webm': 'video/webm',
      '.mkv': 'video/x-matroska',
      '.avi': 'video/x-msvideo',
    };
    return {
      name: path.basename(filePath),
      mimeType: mimeMap[ext] || 'application/octet-stream',
      data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  }

  async saveMediaFolderFile(relativePath, data) {
    const filePath = this.safeMediaPath(relativePath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, Buffer.from(data));
    return relativePath;
  }

  async createMediaSubfolder(relativePath) {
    const dirPath = this.safeMediaPath(relativePath);
    await fs.mkdir(dirPath, { recursive: true });
    return relativePath;
  }
}
