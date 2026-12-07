import type { Frame, Scene, Sequence } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { createSyncMeta, nowIso } from './ProjectService';

export class StoryboardService {
  constructor(private readonly storage: StorageAdapter) {}

  // Sequences
  listSequences(projectId: string): Promise<Sequence[]> {
    return this.storage.listSequences(projectId);
  }

  async createSequence(projectId: string, name?: string): Promise<Sequence> {
    const existing = await this.storage.listSequences(projectId);
    const timestamp = nowIso();
    const seq: Sequence = {
      id: crypto.randomUUID(),
      projectId,
      name: name?.trim() || `Sequence ${existing.length + 1}`,
      order: existing.length,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };
    return this.storage.saveSequence(seq);
  }

  async renameSequence(seq: Sequence, name: string): Promise<Sequence> {
    return this.storage.saveSequence({
      ...seq,
      name: name.trim() || seq.name,
      updatedAt: nowIso(),
      sync: createSyncMeta(seq.sync),
    });
  }

  deleteSequence(sequenceId: string): Promise<void> {
    return this.storage.deleteSequence(sequenceId);
  }

  // Scenes
  listScenes(projectId: string): Promise<Scene[]> {
    return this.storage.listScenes(projectId);
  }

  async createScene(
    projectId: string,
    name?: string,
    sequenceId?: string,
  ): Promise<Scene> {
    const existing = await this.storage.listScenes(projectId);
    const timestamp = nowIso();
    const scene: Scene = {
      id: crypto.randomUUID(),
      projectId,
      sequenceId,
      name: name?.trim() || `Scene ${existing.length + 1}`,
      description: '',
      estimatedDurationMs: 2500,
      order: existing.length,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };
    return this.storage.saveScene(scene);
  }

  async updateScene(scene: Scene, patch: Partial<Scene>): Promise<Scene> {
    return this.storage.saveScene({
      ...scene,
      ...patch,
      updatedAt: nowIso(),
      sync: createSyncMeta(scene.sync),
    });
  }

  async renameScene(scene: Scene, name: string): Promise<Scene> {
    return this.updateScene(scene, { name: name.trim() || scene.name });
  }

  deleteScene(sceneId: string): Promise<void> {
    return this.storage.deleteScene(sceneId);
  }

  // Frames
  listFrames(projectId: string, sceneId?: string): Promise<Frame[]> {
    return this.storage.listFrames(projectId, sceneId);
  }

  async createFrame(
    projectId: string,
    sceneId: string,
    options?: { name?: string; durationMs?: number; backgroundColor?: string },
  ): Promise<Frame> {
    const existing = await this.storage.listFrames(projectId, sceneId);
    const timestamp = nowIso();
    const frame: Frame = {
      id: crypto.randomUUID(),
      projectId,
      sceneId,
      name: options?.name?.trim() || `Shot ${existing.length + 1}`,
      order: existing.length,
      durationMs: options?.durationMs ?? 2500,
      backgroundColor: options?.backgroundColor ?? '#181b22',
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };
    return this.storage.saveFrame(frame);
  }

  async duplicateFrame(frame: Frame): Promise<Frame> {
    const existing = await this.storage.listFrames(frame.projectId, frame.sceneId);
    const objects = await this.storage.listCanvasObjects(frame.id);
    const timestamp = nowIso();
    const newFrameId = crypto.randomUUID();
    const clonedFrame: Frame = {
      ...frame,
      id: newFrameId,
      name: `${frame.name} (Copy)`,
      order: existing.length,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };
    await this.storage.saveFrame(clonedFrame);

    if (objects.length > 0) {
      const clonedObjects = objects.map((obj) => ({
        ...obj,
        id: crypto.randomUUID(),
        frameId: newFrameId,
        createdAt: timestamp,
        updatedAt: timestamp,
        sync: createSyncMeta(),
      }));
      await this.storage.saveCanvasObjectsBatch(clonedObjects);
    }

    return clonedFrame;
  }

  async updateFrame(frame: Frame, patch: Partial<Frame>): Promise<Frame> {
    return this.storage.saveFrame({
      ...frame,
      ...patch,
      updatedAt: nowIso(),
      sync: createSyncMeta(frame.sync),
    });
  }

  async reorderFrames(frames: Frame[]): Promise<Frame[]> {
    const timestamp = nowIso();
    const updated: Frame[] = [];
    for (let i = 0; i < frames.length; i++) {
      const saved = await this.storage.saveFrame({
        ...frames[i],
        order: i,
        updatedAt: timestamp,
        sync: createSyncMeta(frames[i].sync),
      });
      updated.push(saved);
    }
    return updated;
  }

  deleteFrame(frameId: string): Promise<void> {
    return this.storage.deleteFrame(frameId);
  }
}
