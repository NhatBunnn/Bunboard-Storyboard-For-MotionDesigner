import type { ProjectWorkspaceState } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { nowIso } from './ProjectService';

export function createDefaultWorkspaceState(projectId: string): ProjectWorkspaceState {
  return {
    projectId,
    displayMode: 'dual',
    activeWorkspace: 'reference',
    dividerRatio: 0.46,
    referenceViewport: { zoom: 1, panX: 0, panY: 0 },
    storyboardViewport: { zoom: 1, panX: 0, panY: 0 },
    timelineZoom: 80,
    timelineScrollLeft: 0,
    snapToGrid: false,
    smartGuides: true,
    updatedAt: nowIso(),
  };
}

export class WorkspaceStateService {
  constructor(private readonly storage: StorageAdapter) {}

  async getOrCreate(projectId: string): Promise<ProjectWorkspaceState> {
    const existing = await this.storage.getWorkspaceState(projectId);
    if (existing) return existing;
    const defaults = createDefaultWorkspaceState(projectId);
    return this.storage.saveWorkspaceState(defaults);
  }

  save(state: ProjectWorkspaceState): Promise<ProjectWorkspaceState> {
    return this.storage.saveWorkspaceState({
      ...state,
      updatedAt: nowIso(),
    });
  }
}
