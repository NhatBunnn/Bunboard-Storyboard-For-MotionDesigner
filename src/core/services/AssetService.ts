import type { Asset, AssetKind } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { createSyncMeta, nowIso } from './ProjectService';

export class AssetService {
  private readonly objectUrlCache = new Map<string, string>();

  constructor(private readonly storage: StorageAdapter) {}

  listAssets(projectId: string): Promise<Asset[]> {
    return this.storage.listAssets(projectId);
  }

  getAsset(assetId: string): Promise<Asset | null> {
    return this.storage.getAsset(assetId);
  }

  async importAsset(params: {
    projectId: string;
    kind: AssetKind;
    name: string;
    mimeType: string;
    data: Blob | ArrayBuffer;
    width?: number;
    height?: number;
    durationMs?: number;
  }): Promise<Asset> {
    const id = crypto.randomUUID();
    const timestamp = nowIso();
    const sizeBytes =
      params.data instanceof Blob ? params.data.size : params.data.byteLength;

    const asset: Asset = {
      id,
      projectId: params.projectId,
      kind: params.kind,
      name: params.name,
      mimeType: params.mimeType || 'application/octet-stream',
      sizeBytes,
      storageKey: `${params.projectId}_${id}`,
      width: params.width,
      height: params.height,
      durationMs: params.durationMs,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };

    return this.storage.saveAsset(asset, params.data);
  }

  getAssetData(asset: Asset): Promise<Blob | null> {
    return this.storage.getAssetData(asset);
  }

  async getAssetObjectUrl(asset: Asset): Promise<string | null> {
    const cached = this.objectUrlCache.get(asset.id);
    if (cached) return cached;

    const blob = await this.storage.getAssetData(asset);
    if (!blob) return null;

    const url = URL.createObjectURL(blob);
    this.objectUrlCache.set(asset.id, url);
    return url;
  }

  revokeObjectUrl(assetId: string): void {
    const url = this.objectUrlCache.get(assetId);
    if (url) {
      URL.revokeObjectURL(url);
      this.objectUrlCache.delete(assetId);
    }
  }

  revokeAllObjectUrls(): void {
    for (const url of this.objectUrlCache.values()) {
      URL.revokeObjectURL(url);
    }
    this.objectUrlCache.clear();
  }

  async deleteAsset(assetId: string): Promise<void> {
    this.revokeObjectUrl(assetId);
    await this.storage.deleteAsset(assetId);
  }

  async getAssetUsageCounts(projectId: string): Promise<Record<string, { reference: number; storyboard: number; timeline: number }>> {
    const [refObjs, sbObjs, clips] = await Promise.all([
      this.storage.listReferenceObjects(projectId),
      this.storage.listProjectCanvasObjects(projectId),
      this.storage.listAudioClips(projectId),
    ]);

    const counts: Record<string, { reference: number; storyboard: number; timeline: number }> = {};
    const ensure = (id: string) => {
      if (!counts[id]) counts[id] = { reference: 0, storyboard: 0, timeline: 0 };
      return counts[id];
    };

    for (const obj of refObjs) {
      if ('assetId' in obj) ensure(obj.assetId).reference += 1;
    }
    for (const obj of sbObjs) {
      if ('assetId' in obj) ensure(obj.assetId).storyboard += 1;
    }
    for (const clip of clips) {
      ensure(clip.assetId).timeline += 1;
    }
    return counts;
  }
}
