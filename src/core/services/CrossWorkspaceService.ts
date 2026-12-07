import type { CanvasObject } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { createSyncMeta, nowIso } from './ProjectService';

function getObjectBounds(obj: CanvasObject): { width: number; height: number } {
  if ('width' in obj && 'height' in obj && typeof obj.width === 'number' && typeof obj.height === 'number') {
    return { width: obj.width, height: obj.height };
  }
  return { width: 220, height: 140 };
}

function cloneObjectForDestination(
  source: CanvasObject,
  params: {
    projectId: string;
    frameId: string;
    x: number;
    y: number;
    zIndex: number;
    scaleX?: number;
    scaleY?: number;
  },
): CanvasObject {
  const timestamp = nowIso();
  return {
    ...source,
    id: crypto.randomUUID(),
    projectId: params.projectId,
    frameId: params.frameId,
    groupId: undefined,
    x: params.x,
    y: params.y,
    scaleX: params.scaleX ?? source.scaleX,
    scaleY: params.scaleY ?? source.scaleY,
    zIndex: params.zIndex,
    createdAt: timestamp,
    updatedAt: timestamp,
    sync: createSyncMeta(),
  };
}

/**
 * Handles explicit Move, Copy, and Duplicate operations between Reference
 * and Storyboard workspaces while ensuring object independence and asset reuse.
 */
export class CrossWorkspaceService {
  constructor(private readonly storage: StorageAdapter) {}

  async copyToStoryboard(
    objects: CanvasObject[],
    targetProjectId: string,
    targetFrameId: string,
    canvasSize: { width: number; height: number },
  ): Promise<CanvasObject[]> {
    if (objects.length === 0) return [];
    const existing = await this.storage.listCanvasObjects(targetFrameId);
    let nextZ = existing.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;

    const minX = Math.min(...objects.map((o) => o.x));
    const minY = Math.min(...objects.map((o) => o.y));

    const clones = objects.map((obj, idx) => {
      const bounds = getObjectBounds(obj);
      const fitScale = Math.min(
        (canvasSize.width * 0.55) / Math.max(1, bounds.width),
        (canvasSize.height * 0.55) / Math.max(1, bounds.height),
        1,
      );
      const relX = (obj.x - minX) * 0.5 + idx * 12;
      const relY = (obj.y - minY) * 0.5 + idx * 12;
      const x = Math.max(24, Math.min(canvasSize.width - 120, 80 + relX));
      const y = Math.max(24, Math.min(canvasSize.height - 120, 60 + relY));

      return cloneObjectForDestination(obj, {
        projectId: targetProjectId,
        frameId: targetFrameId,
        x: Math.round(x),
        y: Math.round(y),
        scaleX: obj.scaleX * fitScale,
        scaleY: obj.scaleY * fitScale,
        zIndex: nextZ++,
      });
    });

    return this.storage.saveCanvasObjectsBatch(clones);
  }

  async moveToStoryboard(
    objects: CanvasObject[],
    targetProjectId: string,
    targetFrameId: string,
    canvasSize: { width: number; height: number },
  ): Promise<CanvasObject[]> {
    const created = await this.copyToStoryboard(
      objects,
      targetProjectId,
      targetFrameId,
      canvasSize,
    );
    for (const obj of objects) {
      await this.storage.deleteReferenceObject(obj.id);
    }
    return created;
  }

  async duplicateToFrames(
    objects: CanvasObject[],
    targetProjectId: string,
    targetFrameIds: string[],
    canvasSize: { width: number; height: number },
  ): Promise<CanvasObject[]> {
    const allCreated: CanvasObject[] = [];
    for (const frameId of targetFrameIds) {
      const created = await this.copyToStoryboard(
        objects,
        targetProjectId,
        frameId,
        canvasSize,
      );
      allCreated.push(...created);
    }
    return allCreated;
  }

  async copyToReference(
    objects: CanvasObject[],
    targetProjectId: string,
    anchorPoint: { x: number; y: number } = { x: 120, y: 120 },
  ): Promise<CanvasObject[]> {
    if (objects.length === 0) return [];
    const existing = await this.storage.listReferenceObjects(targetProjectId);
    let nextZ = existing.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;

    const minX = Math.min(...objects.map((o) => o.x));
    const minY = Math.min(...objects.map((o) => o.y));

    const clones = objects.map((obj) =>
      cloneObjectForDestination(obj, {
        projectId: targetProjectId,
        frameId: 'reference',
        x: Math.round(anchorPoint.x + (obj.x - minX)),
        y: Math.round(anchorPoint.y + (obj.y - minY)),
        zIndex: nextZ++,
      }),
    );

    return this.storage.saveReferenceObjectsBatch(clones);
  }

  async moveToReference(
    objects: CanvasObject[],
    targetProjectId: string,
    anchorPoint?: { x: number; y: number },
  ): Promise<CanvasObject[]> {
    const created = await this.copyToReference(objects, targetProjectId, anchorPoint);
    for (const obj of objects) {
      await this.storage.deleteCanvasObject(obj.id);
    }
    return created;
  }
}
