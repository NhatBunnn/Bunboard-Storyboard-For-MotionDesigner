import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BoxSelect,
  Circle,
  Diamond,
  File,
  Hand,
  ImagePlus,
  Link2,
  Minus,
  MousePointer2,
  Music,
  PenTool,
  Square,
  SquareDashedMousePointer,
  Star,
  StickyNote,
  Triangle,
  Type,
  type LucideIcon,
} from 'lucide-react';
import type { BoardTool } from '../engines/canvas/CanvasBoard';

interface ToolDef {
  id: BoardTool;
  label: string;
  shortcut?: string;
  icon: LucideIcon;
}

const LINE_TOOLS: ToolDef[] = [
  { id: 'line', label: 'Line', shortcut: 'L', icon: Minus },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: ArrowUpRight },
];

const SHAPE_TOOLS: ToolDef[] = [
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'circle', label: 'Ellipse / Circle', shortcut: 'C', icon: Circle },
  { id: 'triangle', label: 'Triangle', icon: Triangle },
  { id: 'diamond', label: 'Diamond', icon: Diamond },
  { id: 'star', label: 'Star', icon: Star },
];

export interface AdobeToolDockProps {
  accent: 'amber' | 'indigo';
  tool: BoardTool;
  strokeColor: string;
  strokeWidth: number;
  onToolChange: (tool: BoardTool) => void;
  onStrokeColorChange: (color: string) => void;
  onImportMediaClick: () => void;
  onAddLinkClick: () => void;
  onImportAudioClick?: () => void;
}

/**
 * Adobe-style vertical left tool dock with grouped tools, flyout sub-menus
 * for Line/Arrow and Shapes, media insertion actions, and a bottom color swatch.
 */
export const AdobeToolDock: React.FC<AdobeToolDockProps> = ({
  accent,
  tool,
  strokeColor,
  strokeWidth,
  onToolChange,
  onStrokeColorChange,
  onImportMediaClick,
  onAddLinkClick,
  onImportAudioClick,
}) => {
  const [lastLineTool, setLastLineTool] = useState<BoardTool>('line');
  const [lastShapeTool, setLastShapeTool] = useState<BoardTool>('rect');
  const [openFlyout, setOpenFlyout] = useState<'line' | 'shape' | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (LINE_TOOLS.some((t) => t.id === tool)) {
      setLastLineTool(tool);
    } else if (SHAPE_TOOLS.some((t) => t.id === tool)) {
      setLastShapeTool(tool);
    }
  }, [tool]);

  useEffect(() => {
    if (!openFlyout) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setOpenFlyout(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenFlyout(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openFlyout]);

  const activeClass =
    accent === 'amber'
      ? 'bg-amber-500 text-zinc-950 shadow-sm'
      : 'bg-indigo-600 text-white shadow-sm';

  const idleClass = 'text-zinc-300 hover:bg-zinc-800 hover:text-white';

  const currentLineDef = LINE_TOOLS.find((t) => t.id === lastLineTool) ?? LINE_TOOLS[0];
  const currentShapeDef = SHAPE_TOOLS.find((t) => t.id === lastShapeTool) ?? SHAPE_TOOLS[0];
  const isLineActive = LINE_TOOLS.some((t) => t.id === tool);
  const isShapeActive = SHAPE_TOOLS.some((t) => t.id === tool);

  const renderSingleTool = (def: ToolDef) => {
    const Icon = def.icon;
    const isActive = tool === def.id;
    return (
      <button
        key={def.id}
        type="button"
        onClick={() => {
          onToolChange(def.id);
          setOpenFlyout(null);
        }}
        title={def.shortcut ? `${def.label} (${def.shortcut})` : def.label}
        aria-label={def.label}
        className={`relative w-8 h-8 rounded flex items-center justify-center transition ${
          isActive ? activeClass : idleClass
        }`}
      >
        <Icon className="w-4 h-4" />
        {def.shortcut && (
          <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono leading-none opacity-65 pointer-events-none">
            {def.shortcut}
          </span>
        )}
      </button>
    );
  };

  const renderFlyoutGroup = (
    groupKey: 'line' | 'shape',
    currentDef: ToolDef,
    items: ToolDef[],
    isGroupActive: boolean,
  ) => {
    const CurrentIcon = currentDef.icon;
    const isOpen = openFlyout === groupKey;

    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            if (isGroupActive) {
              setOpenFlyout((prev) => (prev === groupKey ? null : groupKey));
            } else {
              onToolChange(currentDef.id);
              setOpenFlyout(null);
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpenFlyout((prev) => (prev === groupKey ? null : groupKey));
          }}
          title={`${currentDef.label}${currentDef.shortcut ? ` (${currentDef.shortcut})` : ''} — Click again or right-click for more`}
          aria-label={currentDef.label}
          className={`relative w-8 h-8 rounded flex items-center justify-center transition ${
            isGroupActive ? activeClass : idleClass
          }`}
        >
          <CurrentIcon className="w-4 h-4" />
          {/* Classic Adobe bottom-right flyout triangle */}
          <span
            onClick={(e) => {
              e.stopPropagation();
              setOpenFlyout((prev) => (prev === groupKey ? null : groupKey));
            }}
            className="absolute bottom-0.5 right-0.5 w-0 h-0 border-l-[4px] border-l-transparent border-b-[4px] border-b-current opacity-80"
          />
        </button>

        {isOpen && (
          <div className="absolute left-full top-0 ml-1.5 z-40 w-44 rounded-md border border-zinc-700 bg-[#181c26] shadow-2xl py-1">
            {items.map((item) => {
              const Icon = item.icon;
              const selected = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onToolChange(item.id);
                    setOpenFlyout(null);
                  }}
                  className={`w-full px-2.5 py-1.5 text-xs flex items-center justify-between transition ${
                    selected
                      ? accent === 'amber'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-indigo-600/30 text-indigo-200'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </span>
                  {item.shortcut && (
                    <span className="text-[10px] font-mono text-zinc-400">{item.shortcut}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      ref={dockRef}
      aria-label="Tools Panel"
      className="w-11 shrink-0 bg-[#131720] border-r border-zinc-800 flex flex-col items-center justify-between py-2 select-none z-20"
    >
      <div className="flex flex-col items-center gap-1">
        {/* Selection & Navigation */}
        {renderSingleTool({ id: 'select', label: 'Select / Move', shortcut: 'V', icon: MousePointer2 })}
        {renderSingleTool({ id: 'marquee', label: 'Marquee Region Select', shortcut: 'Q', icon: SquareDashedMousePointer })}
        {renderSingleTool({ id: 'pan', label: 'Hand / Pan', shortcut: 'H', icon: Hand })}

        <div className="w-6 h-px bg-zinc-800 my-0.5" />

        {/* Frame / Region & Sketch Paper */}
        {renderSingleTool({ id: 'section', label: 'Section Frame', shortcut: 'S', icon: BoxSelect })}
        {renderSingleTool({ id: 'paper', label: 'Sketch Paper (Khung giấy vẽ)', shortcut: 'W', icon: File })}

        <div className="w-6 h-px bg-zinc-800 my-0.5" />

        {/* Drawing & Vector Shapes */}
        {renderSingleTool({ id: 'pen', label: 'Brush / Pen', shortcut: 'P', icon: PenTool })}
        {renderFlyoutGroup('line', currentLineDef, LINE_TOOLS, isLineActive)}
        {renderFlyoutGroup('shape', currentShapeDef, SHAPE_TOOLS, isShapeActive)}

        <div className="w-6 h-px bg-zinc-800 my-0.5" />

        {/* Typography & Notes */}
        {renderSingleTool({ id: 'text', label: 'Type / Text', shortcut: 'T', icon: Type })}
        {renderSingleTool({ id: 'sticky', label: 'Sticky Note', shortcut: 'N', icon: StickyNote })}

        <div className="w-6 h-px bg-zinc-800 my-0.5" />

        {/* Insert Media */}
        <button
          type="button"
          onClick={onImportMediaClick}
          title="Import Image / Media"
          aria-label="Import Image / Media"
          className="w-8 h-8 rounded flex items-center justify-center text-emerald-400 hover:bg-zinc-800 transition"
        >
          <ImagePlus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onAddLinkClick}
          title="Add YouTube / Facebook / TikTok / Web Link"
          aria-label="Add Link"
          className="w-8 h-8 rounded flex items-center justify-center text-sky-400 hover:bg-zinc-800 transition"
        >
          <Link2 className="w-4 h-4" />
        </button>
        {onImportAudioClick && (
          <button
            type="button"
            onClick={onImportAudioClick}
            title="Import Audio Track"
            aria-label="Import Audio"
            className="w-8 h-8 rounded flex items-center justify-center text-amber-400 hover:bg-zinc-800 transition"
          >
            <Music className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Bottom Foreground Color Swatch (Adobe style) */}
      <div className="flex flex-col items-center gap-1 pt-2 border-t border-zinc-800/80 w-full">
        <button
          type="button"
          onClick={() => colorInputRef.current?.click()}
          title={`Stroke Color (${strokeColor})`}
          aria-label="Stroke Color"
          className="w-6 h-6 rounded border-2 border-zinc-500 shadow-inner hover:scale-105 transition"
          style={{ backgroundColor: strokeColor }}
        />
        <input
          ref={colorInputRef}
          type="color"
          value={strokeColor}
          onChange={(e) => onStrokeColorChange(e.target.value)}
          className="sr-only"
          aria-label="Color Picker"
        />
        <span className="text-[9px] font-mono text-zinc-400 leading-none">{strokeWidth}px</span>
      </div>
    </aside>
  );
};
