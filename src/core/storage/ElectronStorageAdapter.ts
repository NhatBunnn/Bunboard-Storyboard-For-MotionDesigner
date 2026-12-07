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
import type { BunboardDesktopBridge } from '../../bridge/desktopBridge';

async function toArrayBuffer(data: Blob | ArrayBuffer): Promise<ArrayBuffer> {
  if (data instanceof ArrayBuffer) return data;
  return data.arrayBuffer();
}

export class ElectronStorageAdapter implements StorageAdapter {
  readonly capabilities: StorageCapabilities = {
    runtime: 'electron',
    supportsNativeDialogs: true,
    supportsProjectFolders: true,
    supportsNativeClipboard: true,
    supportsOfflinePersistence: true,
  };

  private readonly bridge: BunboardDesktopBridge;

  constructor(bridge: BunboardDesktopBridge) {
    this.bridge = bridge;
  }

  async initialize(): Promise<void> {
    await this.bridge.initStorage();
  }

  listProjects(): Promise<Project[]> {
    return this.bridge.listProjects();
  }

  getProject(projectId: string): Promise<Project | null> {
    return this.bridge.getProject(projectId);
  }

  saveProject(project: Project): Promise<Project> {
    return this.bridge.saveProject(project);
  }

  deleteProject(projectId: string): Promise<void> {
    return this.bridge.deleteProject(projectId);
  }

  listSequences(projectId: string): Promise<Sequence[]> {
    return this.bridge.listSequences(projectId);
  }

  saveSequence(sequence: Sequence): Promise<Sequence> {
    return this.bridge.saveSequence(sequence);
  }

  deleteSequence(sequenceId: string): Promise<void> {
    return this.bridge.deleteSequence(sequenceId);
  }

  listScenes(projectId: string): Promise<Scene[]> {
    return this.bridge.listScenes(projectId);
  }

  saveScene(scene: Scene): Promise<Scene> {
    return this.bridge.saveScene(scene);
  }

  deleteScene(sceneId: string): Promise<void> {
    return this.bridge.deleteScene(sceneId);
  }

  listReferenceObjects(projectId: string): Promise<CanvasObject[]> {
    return this.bridge.listReferenceObjects(projectId);
  }

  saveReferenceObject(obj: CanvasObject): Promise<CanvasObject> {
    return this.bridge.saveReferenceObject(obj);
  }

  saveReferenceObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]> {
    return this.bridge.saveReferenceObjectsBatch(objs);
  }

  deleteReferenceObject(objectId: string): Promise<void> {
    return this.bridge.deleteReferenceObject(objectId);
  }

  getWorkspaceState(projectId: string): Promise<ProjectWorkspaceState | null> {
    return this.bridge.getWorkspaceState(projectId);
  }

  saveWorkspaceState(state: ProjectWorkspaceState): Promise<ProjectWorkspaceState> {
    return this.bridge.saveWorkspaceState(state);
  }

  listFrames(projectId: string, sceneId?: string): Promise<Frame[]> {
    return this.bridge.listFrames(projectId, sceneId);
  }

  saveFrame(frame: Frame): Promise<Frame> {
    return this.bridge.saveFrame(frame);
  }

  deleteFrame(frameId: string): Promise<void> {
    return this.bridge.deleteFrame(frameId);
  }

  listCanvasObjects(frameId: string): Promise<CanvasObject[]> {
    return this.bridge.listCanvasObjects(frameId);
  }

  listProjectCanvasObjects(projectId: string): Promise<CanvasObject[]> {
    return this.bridge.listProjectCanvasObjects(projectId);
  }

  saveCanvasObject(obj: CanvasObject): Promise<CanvasObject> {
    return this.bridge.saveCanvasObject(obj);
  }

  saveCanvasObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]> {
    return this.bridge.saveCanvasObjectsBatch(objs);
  }

  deleteCanvasObject(objectId: string): Promise<void> {
    return this.bridge.deleteCanvasObject(objectId);
  }

  listAssets(projectId: string): Promise<Asset[]> {
    return this.bridge.listAssets(projectId);
  }

  getAsset(assetId: string): Promise<Asset | null> {
    return this.bridge.getAsset(assetId);
  }

  async saveAsset(asset: Asset, data: Blob | ArrayBuffer): Promise<Asset> {
    const buffer = await toArrayBuffer(data);
    return this.bridge.saveAsset(asset, buffer);
  }

  async getAssetData(asset: Asset): Promise<Blob | null> {
    const buffer = await this.bridge.getAssetData(asset);
    if (!buffer) return null;
    return new Blob([buffer], { type: asset.mimeType });
  }

  deleteAsset(assetId: string): Promise<void> {
    return this.bridge.deleteAsset(assetId);
  }

  listAudioTracks(projectId: string): Promise<AudioTrack[]> {
    return this.bridge.listAudioTracks(projectId);
  }

  saveAudioTrack(track: AudioTrack): Promise<AudioTrack> {
    return this.bridge.saveAudioTrack(track);
  }

  deleteAudioTrack(trackId: string): Promise<void> {
    return this.bridge.deleteAudioTrack(trackId);
  }

  listAudioClips(projectId: string, trackId?: string): Promise<AudioClip[]> {
    return this.bridge.listAudioClips(projectId, trackId);
  }

  saveAudioClip(clip: AudioClip): Promise<AudioClip> {
    return this.bridge.saveAudioClip(clip);
  }

  deleteAudioClip(clipId: string): Promise<void> {
    return this.bridge.deleteAudioClip(clipId);
  }

  exportProjectSnapshot(projectId: string): Promise<ProjectSnapshot> {
    return this.bridge.exportProjectSnapshot(projectId);
  }

  async importProjectSnapshot(
    snapshot: ProjectSnapshot,
    assetBinaries: Record<string, Blob | ArrayBuffer>,
  ): Promise<Project> {
    const buffers: Record<string, ArrayBuffer> = {};
    for (const [key, val] of Object.entries(assetBinaries)) {
      buffers[key] = await toArrayBuffer(val);
    }
    return this.bridge.importProjectSnapshot(snapshot, buffers);
  }

  createBackup(projectId: string, label?: string): Promise<BackupRecord> {
    return this.bridge.createBackup(projectId, label);
  }

  listBackups(projectId: string): Promise<BackupRecord[]> {
    return this.bridge.listBackups(projectId);
  }

  restoreBackup(backupId: string): Promise<Project> {
    return this.bridge.restoreBackup(backupId);
  }
}
