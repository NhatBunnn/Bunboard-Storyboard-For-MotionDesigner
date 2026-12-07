import type { StorageAdapter } from '../storage/StorageAdapter';
import { AssetService } from './AssetService';
import { AutosaveService } from './AutosaveService';
import { CanvasService } from './CanvasService';
import { CrossWorkspaceService } from './CrossWorkspaceService';
import { ExportImportService } from './ExportImportService';
import { ProjectService } from './ProjectService';
import { ReferenceService } from './ReferenceService';
import { StoryboardService } from './StoryboardService';
import { TimelineService } from './TimelineService';
import { WorkspaceStateService } from './WorkspaceStateService';

export interface AppServices {
  storage: StorageAdapter;
  projects: ProjectService;
  storyboard: StoryboardService;
  canvas: CanvasService;
  reference: ReferenceService;
  workspaceState: WorkspaceStateService;
  crossWorkspace: CrossWorkspaceService;
  assets: AssetService;
  timeline: TimelineService;
  exportImport: ExportImportService;
  autosave: AutosaveService;
}

export function createAppServices(storage: StorageAdapter): AppServices {
  return {
    storage,
    projects: new ProjectService(storage),
    storyboard: new StoryboardService(storage),
    canvas: new CanvasService(storage),
    reference: new ReferenceService(storage),
    workspaceState: new WorkspaceStateService(storage),
    crossWorkspace: new CrossWorkspaceService(storage),
    assets: new AssetService(storage),
    timeline: new TimelineService(storage),
    exportImport: new ExportImportService(storage),
    autosave: new AutosaveService(storage),
  };
}
