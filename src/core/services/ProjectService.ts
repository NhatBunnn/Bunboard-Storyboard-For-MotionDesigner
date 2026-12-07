import type {
  AudioTrack,
  Frame,
  Project,
  Scene,
  Sequence,
  SyncMetadata,
} from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';

export function nowIso(): string {
  return new Date().toISOString();
}

export function createSyncMeta(existing?: SyncMetadata): SyncMetadata {
  return {
    version: (existing?.version ?? 0) + 1,
    dirty: true,
    lastSyncedAt: existing?.lastSyncedAt,
    remoteId: existing?.remoteId,
  };
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  fps?: number;
  canvasWidth?: number;
  canvasHeight?: number;
}

export class ProjectService {
  constructor(private readonly storage: StorageAdapter) {}

  listProjects(): Promise<Project[]> {
    return this.storage.listProjects();
  }

  getProject(projectId: string): Promise<Project | null> {
    return this.storage.getProject(projectId);
  }

  async createProject(input: CreateProjectInput): Promise<{
    project: Project;
    sequence: Sequence;
    scene: Scene;
    frame: Frame;
    track: AudioTrack;
  }> {
    const timestamp = nowIso();
    const projectId = crypto.randomUUID();
    const sequenceId = crypto.randomUUID();
    const sceneId = crypto.randomUUID();
    const frameId = crypto.randomUUID();
    const trackId = crypto.randomUUID();

    const project: Project = {
      id: projectId,
      name: input.name.trim() || 'Untitled Storyboard',
      description: input.description,
      fps: input.fps ?? 24,
      canvasWidth: input.canvasWidth ?? 1280,
      canvasHeight: input.canvasHeight ?? 720,
      activeSceneId: sceneId,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };

    const sequence: Sequence = {
      id: sequenceId,
      projectId,
      name: 'Sequence 1',
      order: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };

    const scene: Scene = {
      id: sceneId,
      projectId,
      sequenceId,
      name: 'Scene 1',
      description: '',
      estimatedDurationMs: 2500,
      order: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };

    const frame: Frame = {
      id: frameId,
      projectId,
      sceneId,
      name: 'Shot 1',
      order: 0,
      durationMs: 2500,
      backgroundColor: '#181b22',
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };

    const track: AudioTrack = {
      id: trackId,
      projectId,
      name: 'Dialogue / Main',
      order: 0,
      volume: 1,
      muted: false,
      solo: false,
      color: '#6366f1',
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };

    await this.storage.saveProject(project);
    await this.storage.saveSequence(sequence);
    await this.storage.saveScene(scene);
    await this.storage.saveFrame(frame);
    await this.storage.saveAudioTrack(track);

    return { project, sequence, scene, frame, track };
  }

  async updateProject(project: Project, patch: Partial<Project>): Promise<Project> {
    const updated: Project = {
      ...project,
      ...patch,
      updatedAt: nowIso(),
      sync: createSyncMeta(project.sync),
    };
    return this.storage.saveProject(updated);
  }

  deleteProject(projectId: string): Promise<void> {
    return this.storage.deleteProject(projectId);
  }
}
