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
} from '../core/models/domain';

export interface SelectedFileResult {
  name: string;
  mimeType: string;
  data: ArrayBuffer;
}

export interface MediaFolderItem {
  relativePath: string;
  name: string;
  folder: string;
  kind: 'image' | 'audio' | 'video' | 'document';
  mimeType: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface MediaFolderListing {
  mediaRoot: string;
  folders: string[];
  items: MediaFolderItem[];
}

export interface BunboardDesktopBridge {
  readonly isDesktop: true;
  readonly platform: string;

  // Storage initialization & project folder
  initStorage(): Promise<{ storageRoot: string; backend: 'sqlite+fs' }>;
  selectProjectFolder(): Promise<string | null>;
  saveProfileAs(defaultName?: string): Promise<string | null>;
  getProjectFolder(): Promise<string>;

  // Media Bin folder
  listMediaFolderFiles(): Promise<MediaFolderListing>;
  readMediaFolderFile(relativePath: string): Promise<SelectedFileResult>;
  createMediaSubfolder(relativePath: string): Promise<string>;
  openMediaFolder(subpath?: string): Promise<string>;
  importFilesToMediaFolder(targetSubfolder?: string): Promise<string[]>;
  onMediaFolderChanged(callback: () => void): () => void;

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

  // Workspace State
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

  // Assets (controlled filesystem)
  listAssets(projectId: string): Promise<Asset[]>;
  getAsset(assetId: string): Promise<Asset | null>;
  saveAsset(asset: Asset, data: ArrayBuffer): Promise<Asset>;
  getAssetData(asset: Asset): Promise<ArrayBuffer | null>;
  deleteAsset(assetId: string): Promise<void>;

  // Audio Tracks & Clips
  listAudioTracks(projectId: string): Promise<AudioTrack[]>;
  saveAudioTrack(track: AudioTrack): Promise<AudioTrack>;
  deleteAudioTrack(trackId: string): Promise<void>;

  listAudioClips(projectId: string, trackId?: string): Promise<AudioClip[]>;
  saveAudioClip(clip: AudioClip): Promise<AudioClip>;
  deleteAudioClip(clipId: string): Promise<void>;

  // Snapshots & Backups
  exportProjectSnapshot(projectId: string): Promise<ProjectSnapshot>;
  importProjectSnapshot(
    snapshot: ProjectSnapshot,
    assetBinaries: Record<string, ArrayBuffer>,
  ): Promise<Project>;
  createBackup(projectId: string, label?: string): Promise<BackupRecord>;
  listBackups(projectId: string): Promise<BackupRecord[]>;
  restoreBackup(backupId: string): Promise<Project>;

  // Native Dialogs & Clipboard
  openImageFiles(): Promise<SelectedFileResult[]>;
  openAudioFiles(): Promise<SelectedFileResult[]>;
  saveProjectBundle(defaultName: string, data: ArrayBuffer): Promise<boolean>;
  openProjectBundle(): Promise<SelectedFileResult | null>;
  readClipboardImage(): Promise<SelectedFileResult | null>;
}

declare global {
  interface Window {
    bunboardDesktop?: BunboardDesktopBridge;
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.bunboardDesktop?.isDesktop);
}

export function getDesktopBridge(): BunboardDesktopBridge | null {
  if (!isElectronRuntime()) return null;
  return window.bunboardDesktop ?? null;
}
