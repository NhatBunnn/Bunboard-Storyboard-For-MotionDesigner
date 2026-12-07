import React, { useRef } from 'react';
import type { CanvasObject, WorkspaceViewport } from '../core/models/domain';
import { CanvasBoard, type BoardTool, type CanvasBoardHandle } from '../engines/canvas/CanvasBoard';
import { AdobeToolDock } from './AdobeToolDock';
import { WorkspaceOptionsBar } from './WorkspaceOptionsBar';

interface ReferenceWorkspacePaneProps {
  projectId: string;
  objects: CanvasObject[];
  selectedIds: string[];
  tool: BoardTool;
  strokeColor: string;
  strokeWidth: number;
  viewport: WorkspaceViewport;
  snapToGrid: boolean;
  smartGuides: boolean;
  showFrameBorder?: boolean;
  frameWidth?: number;
  frameHeight?: number;
  showProperties?: boolean;
  isDropTargetActive: boolean;
  onToolChange: (tool: BoardTool) => void;
  onStrokeColorChange: (c: string) => void;
  onStrokeWidthChange: (w: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onViewportChange: (vp: WorkspaceViewport) => void;
  onToggleSnapToGrid: () => void;
  onToggleSmartGuides: () => void;
  onToggleFrameBorder?: () => void;
  onFrameResize?: (width: number, height: number) => void;
  onToggleProperties?: () => void;
  onSelectIds: (ids: string[]) => void;
  onSaveObject: (obj: CanvasObject) => void;
  onSaveObjectsBatch: (objs: CanvasObject[]) => void;
  onDeleteSelected: () => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onImportMediaClick: () => void;
  onAddLinkClick: () => void;
  onCopyToStoryboard: () => void;
  onStartCrossDrag: () => void;
  onEndCrossDrag: () => void;
  onDropFromStoryboard: () => void;
  onContextMenu: (e: { clientX: number; clientY: number; objectIds: string[] }) => void;
  resolveImageUrl: (assetId: string) => Promise<string | null>;
}

export const ReferenceWorkspacePane: React.FC<ReferenceWorkspacePaneProps> = ({
  projectId,
  objects,
  selectedIds,
  tool,
  strokeColor,
  strokeWidth,
  viewport,
  snapToGrid,
  smartGuides,
  showFrameBorder = false,
  frameWidth = 1920,
  frameHeight = 1080,
  showProperties = false,
  isDropTargetActive,
  onToolChange,
  onStrokeColorChange,
  onStrokeWidthChange,
  onUndo,
  onRedo,
  onViewportChange,
  onToggleSnapToGrid,
  onToggleSmartGuides,
  onToggleFrameBorder,
  onFrameResize,
  onToggleProperties,
  onSelectIds,
  onSaveObject,
  onSaveObjectsBatch,
  onDeleteSelected,
  onGroupSelected,
  onUngroupSelected,
  onBringToFront,
  onSendToBack,
  onImportMediaClick,
  onAddLinkClick,
  onCopyToStoryboard,
  onStartCrossDrag,
  onEndCrossDrag,
  onDropFromStoryboard,
  onContextMenu,
  resolveImageUrl,
}) => {
  const boardRef = useRef<CanvasBoardHandle | null>(null);

  return (
    <section
      className={`flex flex-col h-full min-w-0 bg-[#0d1016] relative ${
        isDropTargetActive ? 'ring-2 ring-inset ring-emerald-400' : ''
      }`}
      onDragOver={(e) => {
        if (isDropTargetActive) e.preventDefault();
      }}
      onDrop={(e) => {
        if (isDropTargetActive) {
          e.preventDefault();
          onDropFromStoryboard();
        }
      }}
    >
      {/* Reference Options Bar (Adobe Control Bar) */}
      <WorkspaceOptionsBar
        workspace="reference"
        strokeColor={strokeColor}
        strokeWidth={strokeWidth}
        selectedCount={selectedIds.length}
        zoom={viewport.zoom}
        snapToGrid={snapToGrid}
        smartGuides={smartGuides}
        showFrameBorder={showFrameBorder}
        frameWidth={frameWidth}
        frameHeight={frameHeight}
        showProperties={showProperties}
        onStrokeColorChange={onStrokeColorChange}
        onStrokeWidthChange={onStrokeWidthChange}
        onUndo={onUndo}
        onRedo={onRedo}
        onTransferSelected={onCopyToStoryboard}
        onStartCrossDrag={onStartCrossDrag}
        onEndCrossDrag={onEndCrossDrag}
        onGroupSelected={onGroupSelected}
        onUngroupSelected={onUngroupSelected}
        onBringToFront={onBringToFront}
        onSendToBack={onSendToBack}
        onDeleteSelected={onDeleteSelected}
        onToggleSnapToGrid={onToggleSnapToGrid}
        onToggleSmartGuides={onToggleSmartGuides}
        onToggleFrameBorder={onToggleFrameBorder}
        onZoomToFit={() => boardRef.current?.zoomToFit()}
        onToggleProperties={onToggleProperties ?? (() => {})}
      />

      {/* Left Vertical Tool Dock + Infinite Canvas */}
      <div className="flex-1 flex min-h-0 relative">
        <AdobeToolDock
          accent="amber"
          tool={tool}
          strokeColor={strokeColor}
          strokeWidth={strokeWidth}
          onToolChange={onToolChange}
          onStrokeColorChange={onStrokeColorChange}
          onImportMediaClick={onImportMediaClick}
          onAddLinkClick={onAddLinkClick}
        />

        <CanvasBoard
          ref={boardRef}
          mode="infinite"
          projectId={projectId}
          frameId="reference"
          frameWidth={frameWidth}
          frameHeight={frameHeight}
          showFrameBorder={showFrameBorder}
          onFrameResize={onFrameResize}
          objects={objects}
          selectedIds={selectedIds}
          tool={tool}
          strokeColor={strokeColor}
          strokeWidth={strokeWidth}
          viewport={viewport}
          snapToGrid={snapToGrid}
          smartGuides={smartGuides}
          onViewportChange={onViewportChange}
          onSelectIds={onSelectIds}
          onSaveObject={onSaveObject}
          onSaveObjectsBatch={onSaveObjectsBatch}
          onContextMenu={onContextMenu}
          resolveImageUrl={resolveImageUrl}
        />
      </div>
    </section>
  );
};
