import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Film,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Frame, Scene, Sequence } from '../core/models/domain';

interface StoryboardSidebarProps {
  sequences: Sequence[];
  activeSequenceId: string | null;
  scenes: Scene[];
  activeSceneId: string | null;
  frames: Frame[];
  activeFrameId: string | null;
  selectedFrameIds: string[];
  isCrossDragActive: boolean;
  onSelectSequence: (sequenceId: string) => void;
  onCreateSequence: () => void;
  onSelectScene: (sceneId: string) => void;
  onCreateScene: () => void;
  onUpdateScene: (scene: Scene, patch: Partial<Scene>) => void;
  onSelectFrame: (frameId: string, multi?: boolean) => void;
  onCreateFrame: () => void;
  onDuplicateFrame: (frame: Frame) => void;
  onDeleteFrame: (frameId: string) => void;
  onMoveFrame: (frameId: string, direction: -1 | 1) => void;
  onUpdateFrameDuration: (frame: Frame, durationMs: number) => void;
  onDropToFrame: (frameId: string) => void;
}

export const StoryboardSidebar: React.FC<StoryboardSidebarProps> = ({
  sequences,
  activeSequenceId,
  scenes,
  activeSceneId,
  frames,
  activeFrameId,
  selectedFrameIds,
  isCrossDragActive,
  onSelectSequence,
  onCreateSequence,
  onSelectScene,
  onCreateScene,
  onUpdateScene,
  onSelectFrame,
  onCreateFrame,
  onDuplicateFrame,
  onDeleteFrame,
  onMoveFrame,
  onUpdateFrameDuration,
  onDropToFrame,
}) => {
  const [dragOverFrameId, setDragOverFrameId] = useState<string | null>(null);
  const activeScene = scenes.find((s) => s.id === activeSceneId) ?? null;

  return (
    <aside className="w-60 shrink-0 border-r border-zinc-800 bg-[#12151c] flex flex-col min-h-0">
      {/* Sequences */}
      <div className="px-2.5 py-2 border-b border-zinc-800 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          <Layers className="w-3.5 h-3.5 text-sky-400" />
          Sequence
        </div>
        <button
          type="button"
          onClick={onCreateSequence}
          className="p-0.5 rounded hover:bg-zinc-800 text-zinc-300"
          title="New Sequence"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="px-2 py-1.5 border-b border-zinc-800 flex flex-wrap gap-1">
        {sequences.map((seq) => (
          <button
            key={seq.id}
            type="button"
            onClick={() => onSelectSequence(seq.id)}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition ${
              seq.id === activeSequenceId
                ? 'bg-sky-600 text-white'
                : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            {seq.name}
          </button>
        ))}
      </div>

      {/* Scenes */}
      <div className="px-2.5 py-2 border-b border-zinc-800 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          <Film className="w-3.5 h-3.5 text-indigo-400" />
          Scenes
        </div>
        <button
          type="button"
          onClick={onCreateScene}
          className="p-0.5 rounded hover:bg-zinc-800 text-zinc-300"
          title="New Scene"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-2 py-1.5 border-b border-zinc-800 flex flex-wrap gap-1">
        {scenes.map((scene) => (
          <button
            key={scene.id}
            type="button"
            onClick={() => onSelectScene(scene.id)}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition ${
              scene.id === activeSceneId
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            {scene.name}
          </button>
        ))}
      </div>

      {activeScene && (
        <div className="px-2.5 py-1.5 border-b border-zinc-800 bg-[#101319]">
          <input
            type="text"
            value={activeScene.description ?? ''}
            placeholder="Scene description..."
            onChange={(e) => onUpdateScene(activeScene, { description: e.target.value })}
            className="w-full bg-zinc-900/90 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
      )}

      {/* Frames List */}
      <div className="px-2.5 py-2 border-b border-zinc-800 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Shots ({frames.length})
        </span>
        <button
          type="button"
          onClick={onCreateFrame}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200"
        >
          <Plus className="w-3 h-3" />
          Shot
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {frames.map((frame, idx) => {
          const isActive = frame.id === activeFrameId;
          const isMulti = selectedFrameIds.includes(frame.id);
          const isDropHot = dragOverFrameId === frame.id;
          return (
            <div
              key={frame.id}
              onClick={(e) => onSelectFrame(frame.id, e.shiftKey || e.ctrlKey || e.metaKey)}
              onDragOver={(e) => {
                if (!isCrossDragActive) return;
                e.preventDefault();
                setDragOverFrameId(frame.id);
              }}
              onDragLeave={() => setDragOverFrameId(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverFrameId(null);
                onDropToFrame(frame.id);
              }}
              className={`rounded p-2 border cursor-pointer transition ${
                isDropHot
                  ? 'bg-emerald-500/20 border-emerald-400 ring-1 ring-emerald-400'
                  : isActive
                    ? 'bg-indigo-600/15 border-indigo-500'
                    : isMulti
                      ? 'bg-indigo-500/10 border-indigo-400/60'
                      : isCrossDragActive
                        ? 'bg-[#171b24] border-dashed border-emerald-500/50'
                        : 'bg-[#171b24] border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-zinc-100 truncate">
                  {idx + 1}. {frame.name}
                </span>
                <div
                  className="flex items-center gap-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onDuplicateFrame(frame)}
                    className="p-0.5 text-zinc-400 hover:text-zinc-200"
                    title="Duplicate Shot"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveFrame(frame.id, -1)}
                    className="p-0.5 text-zinc-400 hover:text-zinc-200 disabled:opacity-30"
                    title="Move Up"
                  >
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === frames.length - 1}
                    onClick={() => onMoveFrame(frame.id, 1)}
                    className="p-0.5 text-zinc-400 hover:text-zinc-200 disabled:opacity-30"
                    title="Move Down"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={frames.length <= 1}
                    onClick={() => onDeleteFrame(frame.id)}
                    className="p-0.5 text-zinc-400 hover:text-rose-400 disabled:opacity-30"
                    title="Delete Shot"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div
                className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400"
                onClick={(e) => e.stopPropagation()}
              >
                <span>Duration (s)</span>
                <input
                  type="number"
                  min={0.2}
                  max={60}
                  step={0.5}
                  value={Number((frame.durationMs / 1000).toFixed(1))}
                  onChange={(e) => {
                    const sec = Math.max(0.2, Number(e.target.value) || 0.5);
                    onUpdateFrameDuration(frame, Math.round(sec * 1000));
                  }}
                  className="w-14 px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200 text-right"
                />
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
