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
  RuntimeEnvironment,
  Scene,
  Sequence,
} from '../models/domain';

export interface StorageCapabilities {
  runtime: RuntimeEnvironment;
  supportsNativeDialogs: boolean;
  supportsProjectFolders: boolean;
  supportsNativeClipboard: boolean;
  supportsOfflinePersistence: boolean;
}

/**
 * StorageAdapter separates all application services and creative engines
 * from the underlying persistence mechanism (Browser IndexedDB/OPFS vs Electron SQLite/FS).
 */
export interface StorageAdapter {
  readonly capabilities: StorageCapabilities;

  initialize(): Promise<void>;

  // Projects
  listProjects(): Promise<Project[]>;
  getProject(projectId: string): Promise<Project | null>;
  saveProject(project: Project): Promise<Project>;
  deleteProject(projectId: string): Promise<void>;

  // Sequences
  listSequences(projectId: string): Promise<Sequence[]>;
  saveSequence(sequence: Sequence): Promise<Sequence>;
  deleteSequence(sequenceId: string): Promise<void>;

  // Scenes
  listScenes(projectId: string): Promise<Scene[]>;
  saveScene(scene: Scene): Promise<Scene>;
  deleteScene(sceneId: string): Promise<void>;

  // Reference Workspace Objects
  listReferenceObjects(projectId: string): Promise<CanvasObject[]>;
  saveReferenceObject(obj: CanvasObject): Promise<CanvasObject>;
  saveReferenceObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]>;
  deleteReferenceObject(objectId: string): Promise<void>;

  // Workspace State Persistence
  getWorkspaceState(projectId: string): Promise<ProjectWorkspaceState | null>;
  saveWorkspaceState(state: ProjectWorkspaceState): Promise<ProjectWorkspaceState>;

  // Frames
  listFrames(projectId: string, sceneId?: string): Promise<Frame[]>;
  saveFrame(frame: Frame): Promise<Frame>;
  deleteFrame(frameId: string): Promise<void>;

  // Canvas Objects
  listCanvasObjects(frameId: string): Promise<CanvasObject[]>;
  listProjectCanvasObjects(projectId: string): Promise<CanvasObject[]>;
  saveCanvasObject(obj: CanvasObject): Promise<CanvasObject>;
  saveCanvasObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]>;
  deleteCanvasObject(objectId: string): Promise<void>;

  // Assets (metadata + binary payload)
  listAssets(projectId: string): Promise<Asset[]>;
  getAsset(assetId: string): Promise<Asset | null>;
  saveAsset(asset: Asset, data: Blob | ArrayBuffer): Promise<Asset>;
  getAssetData(asset: Asset): Promise<Blob | null>;
  deleteAsset(assetId: string): Promise<void>;

  // Audio Tracks & Clips
  listAudioTracks(projectId: string): Promise<AudioTrack[]>;
  saveAudioTrack(track: AudioTrack): Promise<AudioTrack>;
  deleteAudioTrack(trackId: string): Promise<void>;

  listAudioClips(projectId: string, trackId?: string): Promise<AudioClip[]>;
  saveAudioClip(clip: AudioClip): Promise<AudioClip>;
  deleteAudioClip(clipId: string): Promise<void>;

  // Snapshots, Autosave & Backups
  exportProjectSnapshot(projectId: string): Promise<ProjectSnapshot>;
  importProjectSnapshot(
    snapshot: ProjectSnapshot,
    assetBinaries: Record<string, Blob | ArrayBuffer>,
  ): Promise<Project>;

  createBackup(projectId: string, label?: string): Promise<BackupRecord>;
  listBackups(projectId: string): Promise<BackupRecord[]>;
  restoreBackup(backupId: string): Promise<Project>;
}
