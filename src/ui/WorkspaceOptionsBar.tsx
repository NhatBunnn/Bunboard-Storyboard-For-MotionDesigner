import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BringToFront,
  Frame,
  Grid,
  Group,
  Magnet,
  Maximize2,
  Redo2,
  SendToBack,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Ungroup,
} from 'lucide-react';

export interface WorkspaceOptionsBarProps {
  workspace: 'reference' | 'storyboard';
  strokeColor: string;
  strokeWidth: number;
  selectedCount: number;
  zoom: number;
  snapToGrid: boolean;
  smartGuides: boolean;
  showFrameBorder?: boolean;
  frameWidth?: number;
  frameHeight?: number;
  showProperties: boolean;
  onStrokeColorChange: (color: string) => void;
  onStrokeWidthChange: (width: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onTransferSelected: () => void;
  onStartCrossDrag: () => void;
  onEndCrossDrag: () => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onDeleteSelected: () => void;
  onToggleSnapToGrid: () => void;
  onToggleSmartGuides: () => void;
  onToggleFrameBorder?: () => void;
  onZoomToFit: () => void;
  onToggleProperties: () => void;
}

/**
 * Adobe-style contextual top options bar for a canvas workspace:
 * Stroke options, Undo/Redo, Selection actions, and View/Snap controls.
 */
export const WorkspaceOptionsBar: React.FC<WorkspaceOptionsBarProps> = ({
  workspace,
  strokeColor,
  strokeWidth,
  selectedCount,
  zoom,
  snapToGrid,
  smartGuides,
  showFrameBorder = false,
  frameWidth = 1920,
  frameHeight = 1080,
  showProperties,
  onStrokeColorChange,
  onStrokeWidthChange,
  onUndo,
  onRedo,
  onTransferSelected,
  onStartCrossDrag,
  onEndCrossDrag,
  onGroupSelected,
  onUngroupSelected,
  onBringToFront,
  onSendToBack,
  onDeleteSelected,
  onToggleSnapToGrid,
  onToggleSmartGuides,
  onToggleFrameBorder,
  onZoomToFit,
  onToggleProperties,
}) => {
  const isRef = workspace === 'reference';

  return (
    <div className="h-9 px-2.5 border-b border-zinc-800 bg-[#141821] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
      {/* Left: Workspace Identity + Tool Options + History */}
      <div className="flex items-center gap-2 shrink-0">
        <span
          className={`text-[11px] font-semibold uppercase tracking-wider ${
            isRef ? 'text-amber-400' : 'text-indigo-400'
          }`}
        >
          {isRef ? 'Reference' : 'Storyboard'}
        </span>

        <div className="w-px h-4 bg-zinc-800" />

        {/* Stroke Color & Width */}
        <div className="flex items-center gap-1.5" title="Stroke Color & Weight">
          <input
            type="color"
            value={strokeColor}
            onChange={(e) => onStrokeColorChange(e.target.value)}
            className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
            aria-label="Stroke Color"
            title="Stroke Color"
          />
          <input
            type="range"
            min={1}
            max={18}
            value={strokeWidth}
            onChange={(e) => onStrokeWidthChange(Number(e.target.value))}
            className={`w-16 ${isRef ? 'accent-amber-500' : 'accent-indigo-500'}`}
            aria-label="Stroke Width"
            title="Stroke Width"
          />
          <span className="text-[10px] font-mono text-zinc-400 w-6 text-right">
            {strokeWidth}px
          </span>
        </div>

        <div className="w-px h-4 bg-zinc-800" />

        {/* History */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Contextual Selection Actions */}
        {selectedCount > 0 && (
          <>
            <div className="w-px h-4 bg-zinc-800" />
            <div className="flex items-center gap-1">
              <div
                draggable
                onDragStart={onStartCrossDrag}
                onDragEnd={onEndCrossDrag}
                onClick={onTransferSelected}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-grab active:cursor-grabbing ${
                  isRef
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                }`}
                title={
                  isRef
                    ? 'Drag to a Storyboard Frame or click to copy to active Frame'
                    : 'Send selected Storyboard objects to Reference'
                }
              >
                {isRef ? (
                  <>
                    <ArrowRight className="w-3 h-3" />
                    To Storyboard ({selectedCount})
                  </>
                ) : (
                  <>
                    <ArrowLeft className="w-3 h-3" />
                    To Ref ({selectedCount})
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onGroupSelected}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="Group"
                aria-label="Group"
              >
                <Group className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onUngroupSelected}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="Ungroup"
                aria-label="Ungroup"
              >
                <Ungroup className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onBringToFront}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="Bring to Front"
                aria-label="Bring to Front"
              >
                <BringToFront className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onSendToBack}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="Send to Back"
                aria-label="Send to Back"
              >
                <SendToBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                className="p-1 rounded hover:bg-rose-500/20 text-rose-400"
                title="Delete Selected"
                aria-label="Delete Selected"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Right: Snapping, Frame Border, Zoom & Properties */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleSnapToGrid}
          className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-xs ${
            snapToGrid ? 'bg-zinc-700 text-sky-300' : 'text-zinc-500 hover:text-zinc-300'
          }`}
          title="Snap to Grid (G)"
        >
          <Grid className="w-3.5 h-3.5" />
          <span className="text-[9px] font-mono opacity-75">G</span>
        </button>
        <button
          type="button"
          onClick={onToggleSmartGuides}
          className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-xs ${
            smartGuides ? 'bg-zinc-700 text-sky-300' : 'text-zinc-500 hover:text-zinc-300'
          }`}
          title="Smart Alignment Guides (M)"
        >
          <Magnet className="w-3.5 h-3.5" />
          <span className="text-[9px] font-mono opacity-75">M</span>
        </button>
        {onToggleFrameBorder && (
          <button
            type="button"
            onClick={onToggleFrameBorder}
            className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-xs ${
              showFrameBorder
                ? 'bg-indigo-600/30 text-indigo-300'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
            title={`Toggle Frame Border (${frameWidth}×${frameHeight})`}
          >
            <Frame className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onZoomToFit}
          className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
          title="Zoom to Fit (F)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span className="text-[9px] font-mono opacity-75">F</span>
        </button>
        <span className="text-[11px] font-mono text-zinc-400 min-w-[36px] text-right">
          {Math.round(zoom * 100)}%
        </span>
        <div className="w-px h-4 bg-zinc-800 mx-0.5" />
        <button
          type="button"
          onClick={onToggleProperties}
          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-xs ${
            showProperties
              ? 'bg-indigo-600 text-white'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
          }`}
          title="Toggle Properties Panel (I)"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
