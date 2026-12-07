import JSZip from 'jszip';
import type { Project, ProjectSnapshot } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob'));
    reader.readAsArrayBuffer(blob);
  });
}

export class ExportImportService {
  constructor(private readonly storage: StorageAdapter) {}

  async exportProjectBundle(projectId: string): Promise<{
    fileName: string;
    blob: Blob;
  }> {
    const snapshot = await this.storage.exportProjectSnapshot(projectId);
    const zip = new JSZip();

    zip.file('manifest.json', JSON.stringify(snapshot, null, 2));

    const assetsFolder = zip.folder('assets');
    if (assetsFolder) {
      for (const asset of snapshot.assets) {
        const blob = await this.storage.getAssetData(asset);
        if (blob) {
          const buffer = await blobToArrayBuffer(blob);
          assetsFolder.file(asset.id, buffer);
        }
      }
    }

    const bundleBlob = await zip.generateAsync({ type: 'blob' });
    const safeName = snapshot.project.name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '');

    return {
      fileName: `${safeName || 'bunboard-project'}.bunboard`,
      blob: bundleBlob,
    };
  }

  async importProjectBundle(bundleData: Blob | ArrayBuffer): Promise<Project> {
    const zip = await JSZip.loadAsync(bundleData);
    const manifestFile = zip.file('manifest.json');
    if (!manifestFile) {
      throw new Error('Invalid .bunboard bundle: missing manifest.json');
    }

    const manifestText = await manifestFile.async('string');
    const snapshot = JSON.parse(manifestText) as ProjectSnapshot;

    if ((snapshot.schemaVersion !== 1 && snapshot.schemaVersion !== 2) || !snapshot.project?.id) {
      throw new Error('Unsupported or corrupted .bunboard manifest');
    }

    const assetBinaries: Record<string, ArrayBuffer> = {};
    for (const asset of snapshot.assets) {
      const entry = zip.file(`assets/${asset.id}`);
      if (entry) {
        assetBinaries[asset.id] = await entry.async('arraybuffer');
      }
    }

    return this.storage.importProjectSnapshot(snapshot, assetBinaries);
  }
}
