import { getDesktopBridge } from '../../bridge/desktopBridge';
import { BrowserStorageAdapter } from './BrowserStorageAdapter';
import { ElectronStorageAdapter } from './ElectronStorageAdapter';
import type { StorageAdapter } from './StorageAdapter';

export function createStorageAdapter(): StorageAdapter {
  const bridge = getDesktopBridge();
  if (bridge) {
    return new ElectronStorageAdapter(bridge);
  }
  return new BrowserStorageAdapter();
}
