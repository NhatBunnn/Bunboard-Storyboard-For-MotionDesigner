import type { BackupRecord } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';

export class AutosaveService {
  private timerId: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly storage: StorageAdapter) {}

  scheduleBackup(
    projectId: string,
    delayMs = 15000,
    onBackupCreated?: (record: BackupRecord) => void,
  ): void {
    this.cancelScheduledBackup();
    this.timerId = setTimeout(async () => {
      try {
        const record = await this.storage.createBackup(projectId, 'Autosave');
        onBackupCreated?.(record);
      } catch {
        // Non-fatal autosave error
      }
    }, delayMs);
  }

  cancelScheduledBackup(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  createManualBackup(projectId: string, label = 'Manual Backup'): Promise<BackupRecord> {
    return this.storage.createBackup(projectId, label);
  }

  listBackups(projectId: string): Promise<BackupRecord[]> {
    return this.storage.listBackups(projectId);
  }

  restoreBackup(backupId: string) {
    return this.storage.restoreBackup(backupId);
  }
}
