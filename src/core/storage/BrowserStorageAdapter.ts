import type {
  Asset,
  AudioClip,
  AudioTrack,
  BackupRecord,
  CanvasObject,
  Frame,
  Project,
  ProjectSnapshot,
  ProjectWorkspaceState,
  Scene,
  Sequence,
} from '../models/domain';
import type { StorageAdapter, StorageCapabilities } from './StorageAdapter';

const DB_NAME = 'bunboard-db';
const DB_VERSION = 2;

const STORES = {
  projects: 'projects',
  sequences: 'sequences',
  scenes: 'scenes',
  frames: 'frames',
  canvasObjects: 'canvasObjects',
  referenceObjects: 'referenceObjects',
  workspaceStates: 'workspaceStates',
  assets: 'assets',
  assetBlobs: 'assetBlobs',
  audioTracks: 'audioTracks',
  audioClips: 'audioClips',
  backups: 'backups',
} as const;

interface StoredAssetBlob {
  storageKey: string;
  mimeType: string;
  buffer: ArrayBuffer;
}

interface StoredBackup extends BackupRecord {
  snapshot: ProjectSnapshot;
  assetBuffers: Record<string, { mimeType: string; buffer: ArrayBuffer }>;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

async function toBlob(data: Blob | ArrayBuffer, mimeType: string): Promise<Blob> {
  if (data instanceof Blob) return data;
  return new Blob([data], { type: mimeType });
}

async function toArrayBuffer(data: Blob | ArrayBuffer): Promise<ArrayBuffer> {
  if (data instanceof ArrayBuffer) return data;
  if (typeof data.arrayBuffer === 'function') {
    return data.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob'));
    reader.readAsArrayBuffer(data);
  });
}

export class BrowserStorageAdapter implements StorageAdapter {
  readonly capabilities: StorageCapabilities = {
    runtime: 'browser',
    supportsNativeDialogs: false,
    supportsProjectFolders: false,
    supportsNativeClipboard:
      typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.read),
    supportsOfflinePersistence: true,
  };

  private db: IDBDatabase | null = null;
  private opfsRoot: FileSystemDirectoryHandle | null = null;
  private opfsChecked = false;

  async initialize(): Promise<void> {
    if (this.db) return;

    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains(STORES.projects)) {
          db.createObjectStore(STORES.projects, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(STORES.sequences)) {
          const store = db.createObjectStore(STORES.sequences, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.scenes)) {
          const store = db.createObjectStore(STORES.scenes, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.frames)) {
          const store = db.createObjectStore(STORES.frames, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('sceneId', 'sceneId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.canvasObjects)) {
          const store = db.createObjectStore(STORES.canvasObjects, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('frameId', 'frameId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.referenceObjects)) {
          const store = db.createObjectStore(STORES.referenceObjects, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.workspaceStates)) {
          db.createObjectStore(STORES.workspaceStates, { keyPath: 'projectId' });
        }

        if (!db.objectStoreNames.contains(STORES.assets)) {
          const store = db.createObjectStore(STORES.assets, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.assetBlobs)) {
          db.createObjectStore(STORES.assetBlobs, { keyPath: 'storageKey' });
        }

        if (!db.objectStoreNames.contains(STORES.audioTracks)) {
          const store = db.createObjectStore(STORES.audioTracks, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.audioClips)) {
          const store = db.createObjectStore(STORES.audioClips, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('trackId', 'trackId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.backups)) {
          const store = db.createObjectStore(STORES.backups, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    });

    await this.initOpfs();
  }

  private async initOpfs(): Promise<void> {
    if (this.opfsChecked) return;
    this.opfsChecked = true;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
        const root = await navigator.storage.getDirectory();
        this.opfsRoot = await root.getDirectoryHandle('bunboard-assets', { create: true });
      }
    } catch {
      this.opfsRoot = null;
    }
  }

  private ensureDb(): IDBDatabase {
    if (!this.db) {
      throw new Error('BrowserStorageAdapter is not initialized. Call initialize() first.');
    }
    return this.db;
  }

  private async getAllByIndex<T>(
    storeName: string,
    indexName: string,
    key: string,
  ): Promise<T[]> {
    const db = this.ensureDb();
    const tx = db.transaction(storeName, 'readonly');
    const index = tx.objectStore(storeName).index(indexName);
    return requestToPromise(index.getAll(key) as IDBRequest<T[]>);
  }

  private async putItem<T>(storeName: string, item: T): Promise<T> {
    const db = this.ensureDb();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    await transactionDone(tx);
    return item;
  }

  private async deleteItem(storeName: string, key: string): Promise<void> {
    const db = this.ensureDb();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    await transactionDone(tx);
  }

  // Projects
  async listProjects(): Promise<Project[]> {
    const db = this.ensureDb();
    const tx = db.transaction(STORES.projects, 'readonly');
    const items = await requestToPromise(
      tx.objectStore(STORES.projects).getAll() as IDBRequest<Project[]>,
    );
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getProject(projectId: string): Promise<Project | null> {
    const db = this.ensureDb();
    const tx = db.transaction(STORES.projects, 'readonly');
    const result = await requestToPromise(
      tx.objectStore(STORES.projects).get(projectId) as IDBRequest<Project | undefined>,
    );
    return result ?? null;
  }

  saveProject(project: Project): Promise<Project> {
    return this.putItem(STORES.projects, project);
  }

  async deleteProject(projectId: string): Promise<void> {
    const [sequences, scenes, frames, objects, refObjects, assets, tracks, clips, backups] =
      await Promise.all([
        this.listSequences(projectId),
        this.listScenes(projectId),
        this.listFrames(projectId),
        this.listProjectCanvasObjects(projectId),
        this.listReferenceObjects(projectId),
        this.listAssets(projectId),
        this.listAudioTracks(projectId),
        this.listAudioClips(projectId),
        this.listBackups(projectId),
      ]);

    for (const asset of assets) {
      await this.deleteOpfsFile(asset.storageKey);
    }

    const db = this.ensureDb();
    const tx = db.transaction(
      [
        STORES.projects,
        STORES.sequences,
        STORES.scenes,
        STORES.frames,
        STORES.canvasObjects,
        STORES.referenceObjects,
        STORES.workspaceStates,
        STORES.assets,
        STORES.assetBlobs,
        STORES.audioTracks,
        STORES.audioClips,
        STORES.backups,
      ],
      'readwrite',
    );

    tx.objectStore(STORES.projects).delete(projectId);
    tx.objectStore(STORES.workspaceStates).delete(projectId);
    sequences.forEach((seq) => tx.objectStore(STORES.sequences).delete(seq.id));
    scenes.forEach((s) => tx.objectStore(STORES.scenes).delete(s.id));
    frames.forEach((f) => tx.objectStore(STORES.frames).delete(f.id));
    objects.forEach((o) => tx.objectStore(STORES.canvasObjects).delete(o.id));
    refObjects.forEach((o) => tx.objectStore(STORES.referenceObjects).delete(o.id));
    assets.forEach((a) => {
      tx.objectStore(STORES.assets).delete(a.id);
      tx.objectStore(STORES.assetBlobs).delete(a.storageKey);
    });
    tracks.forEach((t) => tx.objectStore(STORES.audioTracks).delete(t.id));
    clips.forEach((c) => tx.objectStore(STORES.audioClips).delete(c.id));
    backups.forEach((b) => tx.objectStore(STORES.backups).delete(b.id));

    await transactionDone(tx);
  }

  // Sequences
  async listSequences(projectId: string): Promise<Sequence[]> {
    const items = await this.getAllByIndex<Sequence>(STORES.sequences, 'projectId', projectId);
    return items.sort((a, b) => a.order - b.order);
  }

  saveSequence(sequence: Sequence): Promise<Sequence> {
    return this.putItem(STORES.sequences, sequence);
  }

  async deleteSequence(sequenceId: string): Promise<void> {
    await this.deleteItem(STORES.sequences, sequenceId);
  }

  // Scenes
  async listScenes(projectId: string): Promise<Scene[]> {
    const items = await this.getAllByIndex<Scene>(STORES.scenes, 'projectId', projectId);
    return items.sort((a, b) => a.order - b.order);
  }

  saveScene(scene: Scene): Promise<Scene> {
    return this.putItem(STORES.scenes, scene);
  }

  async deleteScene(sceneId: string): Promise<void> {
    const frames = await this.getAllByIndex<Frame>(STORES.frames, 'sceneId', sceneId);
    for (const frame of frames) {
      await this.deleteFrame(frame.id);
    }
    await this.deleteItem(STORES.scenes, sceneId);
  }

  // Frames
  async listFrames(projectId: string, sceneId?: string): Promise<Frame[]> {
    const items = sceneId
      ? await this.getAllByIndex<Frame>(STORES.frames, 'sceneId', sceneId)
      : await this.getAllByIndex<Frame>(STORES.frames, 'projectId', projectId);
    return items.sort((a, b) => a.order - b.order);
  }

  saveFrame(frame: Frame): Promise<Frame> {
    return this.putItem(STORES.frames, frame);
  }

  async deleteFrame(frameId: string): Promise<void> {
    const objects = await this.listCanvasObjects(frameId);
    const db = this.ensureDb();
    const tx = db.transaction([STORES.frames, STORES.canvasObjects], 'readwrite');
    tx.objectStore(STORES.frames).delete(frameId);
    objects.forEach((obj) => tx.objectStore(STORES.canvasObjects).delete(obj.id));
    await transactionDone(tx);
  }

  // Canvas Objects
  async listCanvasObjects(frameId: string): Promise<CanvasObject[]> {
    const items = await this.getAllByIndex<CanvasObject>(
      STORES.canvasObjects,
      'frameId',
      frameId,
    );
    return items.sort((a, b) => a.zIndex - b.zIndex);
  }

  async listProjectCanvasObjects(projectId: string): Promise<CanvasObject[]> {
    return this.getAllByIndex<CanvasObject>(STORES.canvasObjects, 'projectId', projectId);
  }

  saveCanvasObject(obj: CanvasObject): Promise<CanvasObject> {
    return this.putItem(STORES.canvasObjects, obj);
  }

  async saveCanvasObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]> {
    if (objs.length === 0) return [];
    const db = this.ensureDb();
    const tx = db.transaction(STORES.canvasObjects, 'readwrite');
    const store = tx.objectStore(STORES.canvasObjects);
    for (const obj of objs) {
      store.put(obj);
    }
    await transactionDone(tx);
    return objs;
  }

  deleteCanvasObject(objectId: string): Promise<void> {
    return this.deleteItem(STORES.canvasObjects, objectId);
  }

  // Reference Workspace Objects
  async listReferenceObjects(projectId: string): Promise<CanvasObject[]> {
    const items = await this.getAllByIndex<CanvasObject>(
      STORES.referenceObjects,
      'projectId',
      projectId,
    );
    return items.sort((a, b) => a.zIndex - b.zIndex);
  }

  saveReferenceObject(obj: CanvasObject): Promise<CanvasObject> {
    return this.putItem(STORES.referenceObjects, obj);
  }

  async saveReferenceObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]> {
    if (objs.length === 0) return [];
    const db = this.ensureDb();
    const tx = db.transaction(STORES.referenceObjects, 'readwrite');
    const store = tx.objectStore(STORES.referenceObjects);
    for (const obj of objs) {
      store.put(obj);
    }
    await transactionDone(tx);
    return objs;
  }

  deleteReferenceObject(objectId: string): Promise<void> {
    return this.deleteItem(STORES.referenceObjects, objectId);
  }

  // Workspace State Persistence
  async getWorkspaceState(projectId: string): Promise<ProjectWorkspaceState | null> {
    const db = this.ensureDb();
    const tx = db.transaction(STORES.workspaceStates, 'readonly');
    const item = await requestToPromise(
      tx.objectStore(STORES.workspaceStates).get(projectId) as IDBRequest<
        ProjectWorkspaceState | undefined
      >,
    );
    return item ?? null;
  }

  saveWorkspaceState(state: ProjectWorkspaceState): Promise<ProjectWorkspaceState> {
    return this.putItem(STORES.workspaceStates, state);
  }

  // Assets (OPFS primary + IndexedDB fallback)
  listAssets(projectId: string): Promise<Asset[]> {
    return this.getAllByIndex<Asset>(STORES.assets, 'projectId', projectId);
  }

  async getAsset(assetId: string): Promise<Asset | null> {
    const db = this.ensureDb();
    const tx = db.transaction(STORES.assets, 'readonly');
    const item = await requestToPromise(
      tx.objectStore(STORES.assets).get(assetId) as IDBRequest<Asset | undefined>,
    );
    return item ?? null;
  }

  async saveAsset(asset: Asset, data: Blob | ArrayBuffer): Promise<Asset> {
    const buffer = await toArrayBuffer(data);
    let savedToOpfs = false;

    if (this.opfsRoot) {
      try {
        const handle = await this.opfsRoot.getFileHandle(
          this.sanitizeStorageKey(asset.storageKey),
          { create: true },
        );
        const writable = await handle.createWritable();
        await writable.write(buffer);
        await writable.close();
        savedToOpfs = true;
      } catch {
        savedToOpfs = false;
      }
    }

    if (!savedToOpfs) {
      const record: StoredAssetBlob = {
        storageKey: asset.storageKey,
        mimeType: asset.mimeType,
        buffer,
      };
      await this.putItem(STORES.assetBlobs, record);
    }

    return this.putItem(STORES.assets, asset);
  }

  async getAssetData(asset: Asset): Promise<Blob | null> {
    if (this.opfsRoot) {
      try {
        const handle = await this.opfsRoot.getFileHandle(
          this.sanitizeStorageKey(asset.storageKey),
        );
        const file = await handle.getFile();
        return new Blob([await file.arrayBuffer()], { type: asset.mimeType });
      } catch {
        // Fallback to IndexedDB assetBlobs store
      }
    }

    const db = this.ensureDb();
    const tx = db.transaction(STORES.assetBlobs, 'readonly');
    const record = await requestToPromise(
      tx.objectStore(STORES.assetBlobs).get(asset.storageKey) as IDBRequest<
        StoredAssetBlob | undefined
      >,
    );
    if (!record) return null;
    return toBlob(record.buffer, asset.mimeType || record.mimeType);
  }

  async deleteAsset(assetId: string): Promise<void> {
    const asset = await this.getAsset(assetId);
    if (asset) {
      await this.deleteOpfsFile(asset.storageKey);
      await this.deleteItem(STORES.assetBlobs, asset.storageKey);
    }
    await this.deleteItem(STORES.assets, assetId);
  }

  private sanitizeStorageKey(key: string): string {
    return key.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  private async deleteOpfsFile(storageKey: string): Promise<void> {
    if (!this.opfsRoot) return;
    try {
      await this.opfsRoot.removeEntry(this.sanitizeStorageKey(storageKey));
    } catch {
      // Ignore if file does not exist in OPFS
    }
  }

  // Audio Tracks & Clips
  async listAudioTracks(projectId: string): Promise<AudioTrack[]> {
    const items = await this.getAllByIndex<AudioTrack>(
      STORES.audioTracks,
      'projectId',
      projectId,
    );
    return items.sort((a, b) => a.order - b.order);
  }

  saveAudioTrack(track: AudioTrack): Promise<AudioTrack> {
    return this.putItem(STORES.audioTracks, track);
  }

  async deleteAudioTrack(trackId: string): Promise<void> {
    const clips = await this.getAllByIndex<AudioClip>(
      STORES.audioClips,
      'trackId',
      trackId,
    );
    const db = this.ensureDb();
    const tx = db.transaction([STORES.audioTracks, STORES.audioClips], 'readwrite');
    tx.objectStore(STORES.audioTracks).delete(trackId);
    clips.forEach((c) => tx.objectStore(STORES.audioClips).delete(c.id));
    await transactionDone(tx);
  }

  async listAudioClips(projectId: string, trackId?: string): Promise<AudioClip[]> {
    const items = trackId
      ? await this.getAllByIndex<AudioClip>(STORES.audioClips, 'trackId', trackId)
      : await this.getAllByIndex<AudioClip>(STORES.audioClips, 'projectId', projectId);
    return items.sort((a, b) => a.startTimeMs - b.startTimeMs);
  }

  saveAudioClip(clip: AudioClip): Promise<AudioClip> {
    return this.putItem(STORES.audioClips, clip);
  }

  deleteAudioClip(clipId: string): Promise<void> {
    return this.deleteItem(STORES.audioClips, clipId);
  }

  // Snapshots & Backups
  async exportProjectSnapshot(projectId: string): Promise<ProjectSnapshot> {
    const project = await this.getProject(projectId);
    if (!project) {
      throw new Error(`Project not found: ${projectId}`);
    }

    const [
      sequences,
      scenes,
      frames,
      objects,
      referenceObjects,
      assets,
      tracks,
      clips,
      workspaceState,
    ] = await Promise.all([
      this.listSequences(projectId),
      this.listScenes(projectId),
      this.listFrames(projectId),
      this.listProjectCanvasObjects(projectId),
      this.listReferenceObjects(projectId),
      this.listAssets(projectId),
      this.listAudioTracks(projectId),
      this.listAudioClips(projectId),
      this.getWorkspaceState(projectId),
    ]);

    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      project,
      sequences,
      scenes,
      frames,
      objects,
      referenceObjects,
      assets,
      tracks,
      clips,
      workspaceState,
    };
  }

  async importProjectSnapshot(
    snapshot: ProjectSnapshot,
    assetBinaries: Record<string, Blob | ArrayBuffer>,
  ): Promise<Project> {
    await this.saveProject(snapshot.project);
    if (snapshot.sequences) {
      for (const seq of snapshot.sequences) await this.saveSequence(seq);
    }
    for (const scene of snapshot.scenes) await this.saveScene(scene);
    for (const frame of snapshot.frames) await this.saveFrame(frame);
    await this.saveCanvasObjectsBatch(snapshot.objects);
    if (snapshot.referenceObjects) {
      await this.saveReferenceObjectsBatch(snapshot.referenceObjects);
    }
    if (snapshot.workspaceState) {
      await this.saveWorkspaceState(snapshot.workspaceState);
    }
    for (const track of snapshot.tracks) await this.saveAudioTrack(track);
    for (const clip of snapshot.clips) await this.saveAudioClip(clip);
    for (const asset of snapshot.assets) {
      const bin = assetBinaries[asset.id] ?? assetBinaries[asset.storageKey];
      if (bin) {
        await this.saveAsset(asset, bin);
      } else {
        await this.putItem(STORES.assets, asset);
      }
    }
    return snapshot.project;
  }

  async createBackup(projectId: string, label = 'Autosave'): Promise<BackupRecord> {
    const snapshot = await this.exportProjectSnapshot(projectId);
    const assetBuffers: Record<string, { mimeType: string; buffer: ArrayBuffer }> = {};
    let totalBytes = JSON.stringify(snapshot).length;

    for (const asset of snapshot.assets) {
      const blob = await this.getAssetData(asset);
      if (blob) {
        const buffer = await toArrayBuffer(blob);
        assetBuffers[asset.id] = { mimeType: asset.mimeType, buffer };
        totalBytes += buffer.byteLength;
      }
    }

    const backup: StoredBackup = {
      id: crypto.randomUUID(),
      projectId,
      createdAt: new Date().toISOString(),
      label,
      sizeBytes: totalBytes,
      snapshot,
      assetBuffers,
    };

    await this.putItem(STORES.backups, backup);
    return {
      id: backup.id,
      projectId: backup.projectId,
      createdAt: backup.createdAt,
      label: backup.label,
      sizeBytes: backup.sizeBytes,
    };
  }

  async listBackups(projectId: string): Promise<BackupRecord[]> {
    const items = await this.getAllByIndex<StoredBackup>(
      STORES.backups,
      'projectId',
      projectId,
    );
    return items
      .map(({ id, projectId: pId, createdAt, label, sizeBytes }) => ({
        id,
        projectId: pId,
        createdAt,
        label,
        sizeBytes,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async restoreBackup(backupId: string): Promise<Project> {
    const db = this.ensureDb();
    const tx = db.transaction(STORES.backups, 'readonly');
    const backup = await requestToPromise(
      tx.objectStore(STORES.backups).get(backupId) as IDBRequest<StoredBackup | undefined>,
    );
    if (!backup) {
      throw new Error(`Backup not found: ${backupId}`);
    }

    const binaries: Record<string, ArrayBuffer> = {};
    for (const [assetId, entry] of Object.entries(backup.assetBuffers)) {
      binaries[assetId] = entry.buffer;
    }

    return this.importProjectSnapshot(backup.snapshot, binaries);
  }
}
