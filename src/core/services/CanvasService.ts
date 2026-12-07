import type { CanvasObject } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { createSyncMeta, nowIso } from './ProjectService';

export class CanvasService {
  constructor(private readonly storage: StorageAdapter) {}

  listObjects(frameId: string): Promise<CanvasObject[]> {
    return this.storage.listCanvasObjects(frameId);
  }

  async saveObject<T extends CanvasObject>(obj: T): Promise<T> {
    const updated: T = {
      ...obj,
      updatedAt: nowIso(),
      sync: createSyncMeta(obj.sync),
    };
    return (await this.storage.saveCanvasObject(updated)) as T;
  }

  async saveObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]> {
    const timestamp = nowIso();
    const updated = objs.map((obj) => ({
      ...obj,
      updatedAt: timestamp,
      sync: createSyncMeta(obj.sync),
    }));
    return this.storage.saveCanvasObjectsBatch(updated);
  }

  deleteObject(objectId: string): Promise<void> {
    return this.storage.deleteCanvasObject(objectId);
  }
}
