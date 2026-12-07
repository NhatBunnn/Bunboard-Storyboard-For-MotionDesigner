import type { CanvasObject } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { createSyncMeta, nowIso } from './ProjectService';

export class ReferenceService {
  constructor(private readonly storage: StorageAdapter) {}

  listObjects(projectId: string): Promise<CanvasObject[]> {
    return this.storage.listReferenceObjects(projectId);
  }

  async saveObject<T extends CanvasObject>(obj: T): Promise<T> {
    const updated: T = {
      ...obj,
      updatedAt: nowIso(),
      sync: createSyncMeta(obj.sync),
    };
    return (await this.storage.saveReferenceObject(updated)) as T;
  }

  async saveObjectsBatch(objs: CanvasObject[]): Promise<CanvasObject[]> {
    const timestamp = nowIso();
    const updated = objs.map((obj) => ({
      ...obj,
      updatedAt: timestamp,
      sync: createSyncMeta(obj.sync),
    }));
    return this.storage.saveReferenceObjectsBatch(updated);
  }

  deleteObject(objectId: string): Promise<void> {
    return this.storage.deleteReferenceObject(objectId);
  }
}
