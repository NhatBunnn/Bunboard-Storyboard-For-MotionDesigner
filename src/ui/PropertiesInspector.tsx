import React from 'react';
import { Eye, EyeOff, Lock, RotateCcw, SlidersHorizontal, Unlock, X } from 'lucide-react';
import type {
  CanvasObject,
  LinkCanvasObject,
  RectCanvasObject,
  SectionCanvasObject,
  ShapeCanvasObject,
  StickyNoteCanvasObject,
  StrokeCanvasObject,
  ArrowCanvasObject,
  TextCanvasObject,
} from '../core/models/domain';

import type { BoardTool } from '../engines/canvas/CanvasBoard';

interface PropertiesInspectorProps {
  workspaceLabel: string;
  activeTool?: BoardTool;
  strokeColor?: string;
  strokeWidth?: number;
  snapToGrid?: boolean;
  smartGuides?: boolean;
  selectedObjects: CanvasObject[];
  onStrokeColorChange?: (color: string) => void;
  onStrokeWidthChange?: (width: number) => void;
  onToggleSnapToGrid?: () => void;
  onToggleSmartGuides?: () => void;
  onCreateSketchPaper?: (width: number, height: number) => void;
  onUpdateObject: (obj: CanvasObject) => void;
  onUpdateBatch: (objs: CanvasObject[]) => void;
  onResetObjects: (objs: CanvasObject[], mode: 'transform' | 'all') => void;
  onClose: () => void;
}

const TOOL_LABELS: Record<BoardTool, string> = {
  select: 'Select / Move (V)',
  marquee: 'Marquee Select (Q)',
  pan: 'Hand / Pan (H)',
  section: 'Section Frame (S)',
  paper: 'Sketch Paper (W)',
  pen: 'Brush / Pen (P)',
  line: 'Line (L)',
  arrow: 'Arrow (A)',
  rect: 'Rectangle (R)',
  circle: 'Ellipse / Circle (C)',
  triangle: 'Triangle',
  diamond: 'Diamond',
  star: 'Star',
  text: 'Type / Text (T)',
  sticky: 'Sticky Note (N)',
};

const QUICK_SWATCHES = [
  '#18181b',
  '#ffffff',
  '#ef4444',
  '#f59e0b',
  '#22c55e',
  '#38bdf8',
  '#818cf8',
  '#ec4899',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildResetObject(obj: CanvasObject, mode: 'transform' | 'all'): CanvasObject {
  const baseReset: CanvasObject = {
    ...obj,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
  };

  if (mode === 'transform') {
    return baseReset;
  }

  const withPos = {
    ...baseReset,
    x: 100,
    y: 100,
    locked: false,
    visible: true,
  };

  switch (withPos.type) {
    case 'rect':
      return {
        ...withPos,
        width: 160,
        height: 100,
        strokeWidth: 2,
        cornerRadius: 6,
      };
    case 'shape':
      return {
        ...withPos,
        width: withPos.shapeKind === 'line' ? 160 : 120,
        height: withPos.shapeKind === 'line' ? 4 : 120,
        strokeWidth: 2,
      };
    case 'section':
      return {
        ...withPos,
        width: 380,
        height: 260,
        strokeWidth: 2,
      };
    case 'sticky':
      return {
        ...withPos,
        width: 180,
        height: 120,
        fontSize: 14,
        backgroundColor: '#fef08a',
        textColor: '#18181b',
      };
    case 'text':
      return {
        ...withPos,
        fontSize: 24,
      };
    case 'stroke':
    case 'arrow':
      return {
        ...withPos,
        strokeWidth: 4,
      };
    case 'link': {
      const w =
        withPos.provider === 'tiktok'
          ? 240
          : withPos.provider === 'youtube' || withPos.provider === 'facebook'
            ? 384
            : 260;
      const h =
        withPos.provider === 'tiktok'
          ? 420
          : withPos.provider === 'youtube' || withPos.provider === 'facebook'
            ? 244
            : 86;
      return { ...withPos, width: w, height: h };
    }
    default:
      return withPos;
  }
}

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({
  workspaceLabel,
  activeTool = 'select',
  strokeColor = '#38bdf8',
  strokeWidth = 3,
  snapToGrid = false,
  smartGuides = true,
  selectedObjects,
  onStrokeColorChange,
  onStrokeWidthChange,
  onToggleSnapToGrid,
  onToggleSmartGuides,
  onCreateSketchPaper,
  onUpdateObject,
  onUpdateBatch,
  onResetObjects,
  onClose,
}) => {
  if (selectedObjects.length === 0) {
    return (
      <aside className="w-60 shrink-0 border-l border-zinc-800 bg-[#12161f] flex flex-col text-xs text-zinc-300 overflow-y-auto">
        <div className="h-9 px-3 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            Tool Properties
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
            title="Close Properties"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-3 space-y-4">
          {/* Active Tool Badge */}
          <div className="p-2 rounded bg-zinc-900/90 border border-zinc-800">
            <div className="text-[10px] uppercase tracking-wider text-zinc-500">
              Active Tool ({workspaceLabel})
            </div>
            <div className="text-xs font-semibold text-indigo-300 mt-0.5">
              {TOOL_LABELS[activeTool] ?? activeTool}
            </div>
          </div>

          {/* Color & Swatches */}
          {onStrokeColorChange && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Stroke / Ink Color</span>
                <span className="font-mono text-[10px] text-zinc-300">{strokeColor}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={strokeColor}
                  onChange={(e) => onStrokeColorChange(e.target.value)}
                  className="w-7 h-7 rounded bg-transparent border border-zinc-700 cursor-pointer shrink-0"
                  aria-label="Tool Stroke Color"
                />
                <div className="grid grid-cols-4 gap-1 flex-1">
                  {QUICK_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onStrokeColorChange(hex)}
                      style={{ backgroundColor: hex }}
                      className={`h-3.5 rounded-sm border ${
                        strokeColor.toLowerCase() === hex
                          ? 'border-indigo-400 ring-1 ring-indigo-400'
                          : 'border-zinc-700'
                      }`}
                      title={hex === '#18181b' ? 'Black Ink (Sketch Paper)' : hex}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Stroke Width */}
          {onStrokeWidthChange && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Stroke / Brush Size</span>
                <span className="font-mono text-[10px] text-zinc-200">{strokeWidth}px</span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                value={strokeWidth}
                onChange={(e) => onStrokeWidthChange(Number(e.target.value))}
                className="w-full accent-indigo-500"
              />
              <div className="flex items-center gap-1">
                {[1, 2, 4, 8, 12].map((px) => (
                  <button
                    key={px}
                    type="button"
                    onClick={() => onStrokeWidthChange(px)}
                    className={`flex-1 py-0.5 rounded text-[10px] font-mono border ${
                      strokeWidth === px
                        ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {px}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sketch Paper Quick Presets */}
          {activeTool === 'paper' && onCreateSketchPaper && (
            <div className="space-y-1.5 pt-1 border-t border-zinc-800">
              <div className="text-[11px] font-medium text-zinc-300">
                Quick Insert Sketch Paper
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: 'Standard 4:3', w: 560, h: 420 },
                  { label: 'Large', w: 800, h: 560 },
                  { label: 'Square 1:1', w: 500, h: 500 },
                  { label: 'Wide 16:9', w: 720, h: 405 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onCreateSketchPaper(preset.w, preset.h)}
                    className="px-2 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] text-zinc-200 text-left"
                  >
                    <div className="font-medium">{preset.label}</div>
                    <div className="text-[9px] text-zinc-500">
                      {preset.w}×{preset.h}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Grid & Alignment Guides */}
          {(onToggleSnapToGrid || onToggleSmartGuides) && (
            <div className="space-y-1.5 pt-2 border-t border-zinc-800">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Canvas Assistance
              </div>
              <div className="flex gap-1.5">
                {onToggleSnapToGrid && (
                  <button
                    type="button"
                    onClick={onToggleSnapToGrid}
                    className={`flex-1 py-1 rounded text-[10px] border ${
                      snapToGrid
                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    Grid Snap (G)
                  </button>
                )}
                {onToggleSmartGuides && (
                  <button
                    type="button"
                    onClick={onToggleSmartGuides}
                    className={`flex-1 py-1 rounded text-[10px] border ${
                      smartGuides
                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    Guides (Shift+M)
                  </button>
                )}
              </div>
            </div>
          )}

          <p className="text-[10px] text-zinc-500 leading-relaxed pt-1 border-t border-zinc-800/80">
            Select any item on {workspaceLabel} to inspect & edit its transform, color, or reset properties.
          </p>
        </div>
      </aside>
    );
  }

  const single = selectedObjects.length === 1 ? selectedObjects[0] : null;
  const first = selectedObjects[0];

  const handleNumber = (
    val: string,
    apply: (num: number) => void,
  ) => {
    const parsed = Number(val);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      apply(parsed);
    }
  };

  return (
    <aside className="w-60 shrink-0 border-l border-zinc-800 bg-[#12161f] flex flex-col text-xs text-zinc-200 overflow-y-auto">
      <div className="h-9 px-3 border-b border-zinc-800 flex items-center justify-between shrink-0">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
          {single ? `Properties (${single.type})` : `${selectedObjects.length} Selected`}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
          title="Close Properties"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 space-y-3">
        {/* Quick Reset Actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onResetObjects(selectedObjects, 'transform')}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-zinc-800 hover:bg-indigo-600/30 border border-zinc-700 text-[11px] text-zinc-200 transition"
            title="Reset rotation, scale, and opacity"
          >
            <RotateCcw className="w-3 h-3 text-indigo-400" />
            Reset Transform
          </button>
          <button
            type="button"
            onClick={() => onResetObjects(selectedObjects, 'all')}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-zinc-800 hover:bg-amber-500/20 border border-zinc-700 text-[11px] text-zinc-200 transition"
            title="Reset position, transform, size, and style"
          >
            <RotateCcw className="w-3 h-3 text-amber-400" />
            Reset All
          </button>
        </div>

        {/* Lock / Visibility */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={() =>
              onUpdateBatch(selectedObjects.map((o) => ({ ...o, locked: !first.locked })))
            }
            className={`flex-1 inline-flex items-center justify-center gap-1 py-1 rounded border text-[11px] ${
              first.locked
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {first.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            {first.locked ? 'Locked' : 'Lock'}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateBatch(selectedObjects.map((o) => ({ ...o, visible: !first.visible })))
            }
            className={`flex-1 inline-flex items-center justify-center gap-1 py-1 rounded border text-[11px] ${
              !first.visible
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {first.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            {first.visible ? 'Visible' : 'Hidden'}
          </button>
        </div>

        {/* Opacity */}
        <div>
          <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
            <span>Opacity</span>
            <span className="font-mono">{Math.round(first.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={first.opacity}
            onChange={(e) => {
              const opacity = Number(e.target.value);
              onUpdateBatch(selectedObjects.map((o) => ({ ...o, opacity })));
            }}
            className="w-full accent-indigo-500"
          />
        </div>

        {single && (
          <>
            {/* Name */}
            <label className="block">
              <span className="text-[11px] text-zinc-400">Name</span>
              <input
                type="text"
                value={single.name ?? ''}
                placeholder={single.type}
                onChange={(e) => onUpdateObject({ ...single, name: e.target.value })}
                className="mt-1 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
              />
            </label>

            {/* Position & Rotation */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800/80">
              <label className="block">
                <span className="text-[10px] text-zinc-400">X</span>
                <input
                  type="number"
                  value={Math.round(single.x)}
                  onChange={(e) => handleNumber(e.target.value, (x) => onUpdateObject({ ...single, x }))}
                  className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-zinc-400">Y</span>
                <input
                  type="number"
                  value={Math.round(single.y)}
                  onChange={(e) => handleNumber(e.target.value, (y) => onUpdateObject({ ...single, y }))}
                  className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-zinc-400">Scale X</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  value={round2(single.scaleX)}
                  onChange={(e) =>
                    handleNumber(e.target.value, (scaleX) =>
                      onUpdateObject({ ...single, scaleX: Math.max(0.1, scaleX) }),
                    )
                  }
                  className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-zinc-400">Scale Y</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.1}
                  value={round2(single.scaleY)}
                  onChange={(e) =>
                    handleNumber(e.target.value, (scaleY) =>
                      onUpdateObject({ ...single, scaleY: Math.max(0.1, scaleY) }),
                    )
                  }
                  className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-[10px] text-zinc-400">Rotation (°)</span>
                <input
                  type="number"
                  value={Math.round(single.rotation)}
                  onChange={(e) =>
                    handleNumber(e.target.value, (rotation) =>
                      onUpdateObject({ ...single, rotation }),
                    )
                  }
                  className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                />
              </label>
            </div>

            {/* Dimensions if applicable */}
            {'width' in single && 'height' in single && typeof single.width === 'number' && typeof single.height === 'number' && (
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800/80">
                <label className="block">
                  <span className="text-[10px] text-zinc-400">Width</span>
                  <input
                    type="number"
                    min={16}
                    value={Math.round(single.width)}
                    onChange={(e) =>
                      handleNumber(e.target.value, (width) =>
                        onUpdateObject({ ...single, width: Math.max(16, width) } as CanvasObject),
                      )
                    }
                    className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-zinc-400">Height</span>
                  <input
                    type="number"
                    min={16}
                    value={Math.round(single.height)}
                    onChange={(e) =>
                      handleNumber(e.target.value, (height) =>
                        onUpdateObject({ ...single, height: Math.max(16, height) } as CanvasObject),
                      )
                    }
                    className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
                  />
                </label>
              </div>
            )}

            {/* Type-specific properties */}
            {single.type === 'rect' && (
              <RectProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
            {single.type === 'shape' && (
              <ShapeProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
            {single.type === 'section' && (
              <SectionProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
            {(single.type === 'stroke' || single.type === 'arrow') && (
              <StrokeProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
            {single.type === 'text' && (
              <TextProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
            {single.type === 'sticky' && (
              <StickyProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
            {single.type === 'link' && (
              <LinkProperties
                obj={single}
                onChange={(next) => onUpdateObject(next)}
              />
            )}
          </>
        )}
      </div>
    </aside>
  );
};

const RectProperties: React.FC<{
  obj: RectCanvasObject;
  onChange: (next: RectCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[10px] text-zinc-400">Stroke</span>
        <input
          type="color"
          value={obj.stroke.startsWith('#') ? obj.stroke : '#ffffff'}
          onChange={(e) => onChange({ ...obj, stroke: e.target.value })}
          className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
        />
      </label>
      <label className="block">
        <span className="text-[10px] text-zinc-400">Fill</span>
        <input
          type="color"
          value={obj.fill.startsWith('#') ? obj.fill : '#6366f1'}
          onChange={(e) => onChange({ ...obj, fill: e.target.value })}
          className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
        />
      </label>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[10px] text-zinc-400">Stroke Width</span>
        <input
          type="number"
          min={0}
          max={40}
          value={obj.strokeWidth}
          onChange={(e) => onChange({ ...obj, strokeWidth: Math.max(0, Number(e.target.value) || 0) })}
          className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
        />
      </label>
      <label className="block">
        <span className="text-[10px] text-zinc-400">Radius</span>
        <input
          type="number"
          min={0}
          max={100}
          value={obj.cornerRadius ?? 0}
          onChange={(e) => onChange({ ...obj, cornerRadius: Math.max(0, Number(e.target.value) || 0) })}
          className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
        />
      </label>
    </div>
  </div>
);

const StrokeProperties: React.FC<{
  obj: StrokeCanvasObject | ArrowCanvasObject;
  onChange: (next: StrokeCanvasObject | ArrowCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800/80">
    <label className="block">
      <span className="text-[10px] text-zinc-400">Color</span>
      <input
        type="color"
        value={obj.stroke.startsWith('#') ? obj.stroke : '#ffffff'}
        onChange={(e) => onChange({ ...obj, stroke: e.target.value })}
        className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
      />
    </label>
    <label className="block">
      <span className="text-[10px] text-zinc-400">Width</span>
      <input
        type="number"
        min={1}
        max={40}
        value={obj.strokeWidth}
        onChange={(e) => onChange({ ...obj, strokeWidth: Math.max(1, Number(e.target.value) || 1) })}
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
      />
    </label>
  </div>
);

const TextProperties: React.FC<{
  obj: TextCanvasObject;
  onChange: (next: TextCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
    <label className="block">
      <span className="text-[10px] text-zinc-400">Text</span>
      <textarea
        rows={2}
        value={obj.text}
        onChange={(e) => onChange({ ...obj, text: e.target.value })}
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs"
      />
    </label>
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[10px] text-zinc-400">Font Size</span>
        <input
          type="number"
          min={8}
          max={160}
          value={obj.fontSize}
          onChange={(e) => onChange({ ...obj, fontSize: Math.max(8, Number(e.target.value) || 12) })}
          className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
        />
      </label>
      <label className="block">
        <span className="text-[10px] text-zinc-400">Color</span>
        <input
          type="color"
          value={obj.fill.startsWith('#') ? obj.fill : '#ffffff'}
          onChange={(e) => onChange({ ...obj, fill: e.target.value })}
          className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
        />
      </label>
    </div>
  </div>
);

const StickyProperties: React.FC<{
  obj: StickyNoteCanvasObject;
  onChange: (next: StickyNoteCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
    <label className="block">
      <span className="text-[10px] text-zinc-400">Note</span>
      <textarea
        rows={3}
        value={obj.text}
        onChange={(e) => onChange({ ...obj, text: e.target.value })}
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs"
      />
    </label>
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[10px] text-zinc-400">Background</span>
        <input
          type="color"
          value={obj.backgroundColor}
          onChange={(e) => onChange({ ...obj, backgroundColor: e.target.value })}
          className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
        />
      </label>
      <label className="block">
        <span className="text-[10px] text-zinc-400">Font Size</span>
        <input
          type="number"
          min={8}
          max={48}
          value={obj.fontSize}
          onChange={(e) => onChange({ ...obj, fontSize: Math.max(8, Number(e.target.value) || 12) })}
          className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
        />
      </label>
    </div>
  </div>
);

const LinkProperties: React.FC<{
  obj: LinkCanvasObject;
  onChange: (next: LinkCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
    <label className="block">
      <span className="text-[10px] text-zinc-400">Title</span>
      <input
        type="text"
        value={obj.title}
        onChange={(e) => onChange({ ...obj, title: e.target.value })}
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs"
      />
    </label>
    <label className="block">
      <span className="text-[10px] text-zinc-400">URL</span>
      <input
        type="text"
        value={obj.url}
        onChange={(e) => onChange({ ...obj, url: e.target.value })}
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
      />
    </label>
  </div>
);

const ShapeProperties: React.FC<{
  obj: ShapeCanvasObject;
  onChange: (next: ShapeCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[10px] text-zinc-400">Stroke</span>
        <input
          type="color"
          value={obj.stroke.startsWith('#') ? obj.stroke : '#ffffff'}
          onChange={(e) => onChange({ ...obj, stroke: e.target.value })}
          className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
        />
      </label>
      {obj.shapeKind !== 'line' && (
        <label className="block">
          <span className="text-[10px] text-zinc-400">Fill</span>
          <input
            type="color"
            value={obj.fill.startsWith('#') ? obj.fill : '#6366f1'}
            onChange={(e) => onChange({ ...obj, fill: e.target.value })}
            className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
          />
        </label>
      )}
    </div>
    <label className="block">
      <span className="text-[10px] text-zinc-400">Stroke Width</span>
      <input
        type="number"
        min={1}
        max={40}
        value={obj.strokeWidth}
        onChange={(e) =>
          onChange({ ...obj, strokeWidth: Math.max(1, Number(e.target.value) || 1) })
        }
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
      />
    </label>
  </div>
);

const SectionProperties: React.FC<{
  obj: SectionCanvasObject;
  onChange: (next: SectionCanvasObject) => void;
}> = ({ obj, onChange }) => (
  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
    <label className="block">
      <span className="text-[10px] text-zinc-400">Region Title</span>
      <input
        type="text"
        value={obj.title}
        onChange={(e) => onChange({ ...obj, title: e.target.value })}
        className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs"
      />
    </label>
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[10px] text-zinc-400">Border Color</span>
        <input
          type="color"
          value={obj.stroke.startsWith('#') ? obj.stroke : '#818cf8'}
          onChange={(e) => onChange({ ...obj, stroke: e.target.value })}
          className="mt-0.5 w-full h-7 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
        />
      </label>
      <label className="block">
        <span className="text-[10px] text-zinc-400">Border Width</span>
        <input
          type="number"
          min={1}
          max={16}
          value={obj.strokeWidth}
          onChange={(e) =>
            onChange({ ...obj, strokeWidth: Math.max(1, Number(e.target.value) || 1) })
          }
          className="mt-0.5 w-full bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs font-mono"
        />
      </label>
    </div>
  </div>
);
