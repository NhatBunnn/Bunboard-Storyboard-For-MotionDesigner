export type RuntimeEnvironment = 'browser' | 'electron';

export type WorkspaceMode = 'dual' | 'reference' | 'storyboard';
export type ActiveWorkspace = 'reference' | 'storyboard';

export interface SyncMetadata {
  version: number;
  dirty: boolean;
  lastSyncedAt?: string;
  remoteId?: string;
}

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  sync?: SyncMetadata;
}

export interface Project extends BaseEntity {
  name: string;
  description?: string;
  fps: number;
  canvasWidth: number;
  canvasHeight: number;
  activeSceneId?: string;
}

export interface Sequence extends BaseEntity {
  projectId: string;
  name: string;
  order: number;
}

export interface Scene extends BaseEntity {
  projectId: string;
  sequenceId?: string;
  name: string;
  description?: string;
  estimatedDurationMs?: number;
  order: number;
}

export interface Frame extends BaseEntity {
  projectId: string;
  sceneId: string;
  name: string;
  order: number;
  durationMs: number;
  backgroundColor: string;
  notes?: string;
  thumbnailAssetId?: string;
}

export interface CanvasObjectBase extends BaseEntity {
  projectId: string;
  frameId: string;
  groupId?: string;
  name?: string;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  zIndex: number;
  locked: boolean;
  visible: boolean;
}

export interface ImageCanvasObject extends CanvasObjectBase {
  type: 'image';
  assetId: string;
  width: number;
  height: number;
}

export interface StrokeCanvasObject extends CanvasObjectBase {
  type: 'stroke';
  points: number[];
  stroke: string;
  strokeWidth: number;
  tension?: number;
}

export interface ArrowCanvasObject extends CanvasObjectBase {
  type: 'arrow';
  points: number[];
  stroke: string;
  strokeWidth: number;
  pointerLength?: number;
  pointerWidth?: number;
}

export interface RectCanvasObject extends CanvasObjectBase {
  type: 'rect';
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius?: number;
}

export interface TextCanvasObject extends CanvasObjectBase {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: string;
  fill: string;
  width?: number;
}

export interface StickyNoteCanvasObject extends CanvasObjectBase {
  type: 'sticky';
  text: string;
  width: number;
  height: number;
  backgroundColor: string;
  textColor: string;
  fontSize: number;
}

export type LinkProvider = 'youtube' | 'facebook' | 'tiktok' | 'web';

export interface LinkCanvasObject extends CanvasObjectBase {
  type: 'link';
  url: string;
  title: string;
  provider: LinkProvider;
  width: number;
  height: number;
}

export interface MediaCardCanvasObject extends CanvasObjectBase {
  type: 'media';
  assetId: string;
  mediaKind: 'video' | 'audio' | 'document';
  title: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface SectionCanvasObject extends CanvasObjectBase {
  type: 'section';
  variant?: 'region' | 'paper';
  title: string;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export type ShapeKind = 'circle' | 'triangle' | 'diamond' | 'star' | 'line';

export interface ShapeCanvasObject extends CanvasObjectBase {
  type: 'shape';
  shapeKind: ShapeKind;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  points?: number[];
}

export type CanvasObject =
  | ImageCanvasObject
  | StrokeCanvasObject
  | ArrowCanvasObject
  | RectCanvasObject
  | TextCanvasObject
  | StickyNoteCanvasObject
  | LinkCanvasObject
  | MediaCardCanvasObject
  | SectionCanvasObject
  | ShapeCanvasObject;

export type AssetKind = 'image' | 'audio' | 'video' | 'document' | 'thumbnail';

export interface Asset extends BaseEntity {
  projectId: string;
  kind: AssetKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  durationMs?: number;
  width?: number;
  height?: number;
}

export interface AudioTrack extends BaseEntity {
  projectId: string;
  name: string;
  order: number;
  volume: number;
  muted: boolean;
  solo: boolean;
  color: string;
}

export interface AudioClip extends BaseEntity {
  projectId: string;
  trackId: string;
  assetId: string;
  name: string;
  startTimeMs: number;
  durationMs: number;
  offsetMs: number;
  volume: number;
}

export interface WorkspaceViewport {
  zoom: number;
  panX: number;
  panY: number;
}

export interface TimelineMarker {
  id: string;
  timeMs: number;
  label: string;
  color: string;
}

export interface ProjectWorkspaceState {
  projectId: string;
  displayMode: WorkspaceMode;
  activeWorkspace: ActiveWorkspace;
  dividerRatio: number;
  referenceViewport: WorkspaceViewport;
  storyboardViewport: WorkspaceViewport;
  selectedSequenceId?: string;
  selectedSceneId?: string;
  selectedFrameId?: string;
  timelineZoom: number;
  timelineScrollLeft: number;
  snapToGrid: boolean;
  smartGuides: boolean;
  markers?: TimelineMarker[];
  updatedAt: string;
}

export interface ProjectSnapshot {
  schemaVersion: 1 | 2;
  exportedAt: string;
  project: Project;
  sequences?: Sequence[];
  scenes: Scene[];
  frames: Frame[];
  objects: CanvasObject[];
  referenceObjects?: CanvasObject[];
  assets: Asset[];
  tracks: AudioTrack[];
  clips: AudioClip[];
  workspaceState?: ProjectWorkspaceState | null;
}

export interface BackupRecord {
  id: string;
  projectId: string;
  createdAt: string;
  label: string;
  sizeBytes: number;
}
