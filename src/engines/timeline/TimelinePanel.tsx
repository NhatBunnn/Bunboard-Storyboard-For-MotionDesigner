import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Magnet,
  Music,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioClip,
  AudioTrack,
  Frame,
  TimelineMarker,
} from '../../core/models/domain';
import type { FrameTimeSpan } from '../../core/services/TimelineService';
import { PromptModal, type PromptModalConfig } from '../../ui/PromptModal';
import { WaveformView } from '../audio/WaveformView';

interface TimelinePanelProps {
  frames: Frame[];
  frameSpans: FrameTimeSpan[];
  activeFrameId: string | null;
  tracks: AudioTrack[];
  clips: AudioClip[];
  markers?: TimelineMarker[];
  playheadMs: number;
  totalDurationMs: number;
  isPlaying: boolean;
  timelineZoom?: number;
  onTimelineZoomChange?: (zoom: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (timeMs: number) => void;
  onSelectFrame: (frameId: string) => void;
  onReorderFrames?: (orderedFrameIds: string[]) => void;
  onUpdateFrameDuration?: (frame: Frame, durationMs: number) => void;
  onCreateTrack: () => void;
  onToggleTrackMute: (track: AudioTrack) => void;
  onToggleTrackSolo?: (track: AudioTrack) => void;
  onDeleteClip: (clipId: string) => void;
  onNudgeClip: (clip: AudioClip, deltaMs: number) => void;
  onUpdateClip?: (clip: AudioClip, patch: Partial<AudioClip>) => void;
  onAddMarker?: (timeMs: number, label?: string) => void;
  onUpdateMarker?: (marker: TimelineMarker, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker?: (markerId: string) => void;
  resolveAudioUrl: (assetId: string) => Promise<string | null>;
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${secs}`;
}

type ClipDragState = {
  clip: AudioClip;
  mode: 'move' | 'trim-left' | 'trim-right';
  startClientX: number;
  startClientY: number;
  origStartMs: number;
  origDurationMs: number;
  origOffsetMs: number;
  origTrackIndex: number;
  previewStartMs: number;
  previewDurationMs: number;
  previewOffsetMs: number;
  previewTrackId: string;
};

type FrameResizeState = {
  frame: Frame;
  startClientX: number;
  origDurationMs: number;
  previewDurationMs: number;
};

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  frames,
  frameSpans,
  activeFrameId,
  tracks,
  clips,
  markers = [],
  playheadMs,
  totalDurationMs,
  isPlaying,
  timelineZoom = 80,
  onTimelineZoomChange,
  onTogglePlay,
  onStop,
  onSeek,
  onSelectFrame,
  onReorderFrames,
  onUpdateFrameDuration,
  onCreateTrack,
  onToggleTrackMute,
  onToggleTrackSolo,
  onDeleteClip,
  onNudgeClip,
  onUpdateClip,
  onAddMarker,
  onUpdateMarker,
  onDeleteMarker,
  resolveAudioUrl,
}) => {
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [promptConfig, setPromptConfig] = useState<PromptModalConfig | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuideMs, setSnapGuideMs] = useState<number | null>(null);
  const [clipDrag, setClipDrag] = useState<ClipDragState | null>(null);
  const [frameResize, setFrameResize] = useState<FrameResizeState | null>(null);
  const [draggedFrameId, setDraggedFrameId] = useState<string | null>(null);
  const [dropTargetFrameId, setDropTargetFrameId] = useState<string | null>(null);

  const lanesContainerRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);

  useEffect(() => {
    let active = true;
    const loadUrls = async () => {
      const next: Record<string, string> = {};
      for (const clip of clips) {
        const url = await resolveAudioUrl(clip.assetId);
        if (url) next[clip.assetId] = url;
      }
      if (active) setAudioUrls(next);
    };
    void loadUrls();
    return () => {
      active = false;
    };
  }, [clips, resolveAudioUrl]);

  const pxPerSecond = Math.max(30, Math.min(260, timelineZoom));
  const maxClipEnd = clips.reduce((acc, c) => Math.max(acc, c.startTimeMs + c.durationMs), 0);
  const effectiveTimelineMs = Math.max(totalDurationMs, maxClipEnd);
  const timelineWidth = Math.max(
    760,
    Math.ceil((effectiveTimelineMs / 1000) * pxPerSecond) + 200,
  );
  const playheadLeft = Math.round((playheadMs / 1000) * pxPerSecond);

  const clientXToMs = (clientX: number): number => {
    const el = lanesContainerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    return Math.round((x / pxPerSecond) * 1000);
  };

  useEffect(() => {
    const computeSnap = (
      rawMs: number,
      excludeClipId?: string,
      includePlayhead = true,
    ): { ms: number; snappedTo: number | null } => {
      if (!snapEnabled) return { ms: Math.max(0, Math.round(rawMs)), snappedTo: null };
      const thresholdMs = (12 / pxPerSecond) * 1000;
      const targets: number[] = [
        0,
        ...(includePlayhead ? [playheadMs] : []),
        ...markers.map((m) => m.timeMs),
        ...frameSpans.map((s) => s.startMs),
        ...frameSpans.map((s) => s.endMs),
      ];
      for (const c of clips) {
        if (c.id === excludeClipId) continue;
        targets.push(c.startTimeMs, c.startTimeMs + c.durationMs);
      }

      let bestTarget: number | null = null;
      let bestDist = Infinity;
      for (const t of targets) {
        const dist = Math.abs(rawMs - t);
        if (dist <= thresholdMs && dist < bestDist) {
          bestDist = dist;
          bestTarget = Math.max(0, Math.round(t));
        }
      }
      if (bestTarget !== null) {
        return { ms: bestTarget, snappedTo: bestTarget };
      }
      return { ms: Math.max(0, Math.round(rawMs / 50) * 50), snappedTo: null };
    };

    const onMove = (e: MouseEvent) => {
      if (isScrubbingRef.current) {
        const raw = Math.min(effectiveTimelineMs, clientXToMs(e.clientX));
        const { ms, snappedTo } = computeSnap(raw, undefined, false);
        setSnapGuideMs(snappedTo);
        onSeek(Math.min(effectiveTimelineMs, ms));
        return;
      }

      if (clipDrag) {
        const deltaX = e.clientX - clipDrag.startClientX;
        const deltaMs = (deltaX / pxPerSecond) * 1000;

        if (clipDrag.mode === 'move') {
          const rawStart = clipDrag.origStartMs + deltaMs;
          const rawEnd = rawStart + clipDrag.origDurationMs;
          const snapStart = computeSnap(rawStart, clipDrag.clip.id);
          const snapEnd = computeSnap(rawEnd, clipDrag.clip.id);

          let nextStart = snapStart.ms;
          let guide = snapStart.snappedTo;
          if (guide === null && snapEnd.snappedTo !== null) {
            nextStart = Math.max(0, snapEnd.snappedTo - clipDrag.origDurationMs);
            guide = snapEnd.snappedTo;
          }
          setSnapGuideMs(guide);

          const deltaY = e.clientY - clipDrag.startClientY;
          const trackDelta = Math.round(deltaY / 80);
          const nextTrackIdx = Math.max(
            0,
            Math.min(tracks.length - 1, clipDrag.origTrackIndex + trackDelta),
          );
          const nextTrackId = tracks[nextTrackIdx]?.id ?? clipDrag.previewTrackId;
          setClipDrag((prev) =>
            prev
              ? { ...prev, previewStartMs: nextStart, previewTrackId: nextTrackId }
              : null,
          );
        } else if (clipDrag.mode === 'trim-right') {
          const snapEnd = computeSnap(
            clipDrag.origStartMs + clipDrag.origDurationMs + deltaMs,
            clipDrag.clip.id,
          );
          setSnapGuideMs(snapEnd.snappedTo);
          const nextDur = Math.max(200, snapEnd.ms - clipDrag.origStartMs);
          setClipDrag((prev) => (prev ? { ...prev, previewDurationMs: nextDur } : null));
        } else if (clipDrag.mode === 'trim-left') {
          const maxStart = clipDrag.origStartMs + clipDrag.origDurationMs - 200;
          const snapStart = computeSnap(clipDrag.origStartMs + deltaMs, clipDrag.clip.id);
          setSnapGuideMs(snapStart.snappedTo);
          const nextStart = Math.min(maxStart, snapStart.ms);
          const diff = nextStart - clipDrag.origStartMs;
          setClipDrag((prev) =>
            prev
              ? {
                  ...prev,
                  previewStartMs: nextStart,
                  previewDurationMs: Math.max(200, clipDrag.origDurationMs - diff),
                  previewOffsetMs: Math.max(0, clipDrag.origOffsetMs + diff),
                }
              : null,
          );
        }
        return;
      }

      if (frameResize) {
        const deltaX = e.clientX - frameResize.startClientX;
        const deltaMs = (deltaX / pxPerSecond) * 1000;
        const span = frameSpans.find((s) => s.frame.id === frameResize.frame.id);
        const startMs = span?.startMs ?? 0;
        const snapEnd = computeSnap(startMs + frameResize.origDurationMs + deltaMs);
        setSnapGuideMs(snapEnd.snappedTo);
        const nextDur = Math.max(300, snapEnd.ms - startMs);
        setFrameResize((prev) => (prev ? { ...prev, previewDurationMs: nextDur } : null));
      }
    };

    const onUp = () => {
      setSnapGuideMs(null);
      if (isScrubbingRef.current) {
        isScrubbingRef.current = false;
      }
      if (clipDrag) {
        const changed =
          clipDrag.previewStartMs !== clipDrag.origStartMs ||
          clipDrag.previewDurationMs !== clipDrag.origDurationMs ||
          clipDrag.previewOffsetMs !== clipDrag.origOffsetMs ||
          clipDrag.previewTrackId !== clipDrag.clip.trackId;
        if (changed) {
          if (onUpdateClip) {
            onUpdateClip(clipDrag.clip, {
              startTimeMs: clipDrag.previewStartMs,
              durationMs: clipDrag.previewDurationMs,
              offsetMs: clipDrag.previewOffsetMs,
              trackId: clipDrag.previewTrackId,
            });
          } else {
            onNudgeClip(clipDrag.clip, clipDrag.previewStartMs - clipDrag.origStartMs);
          }
        }
        setClipDrag(null);
      }
      if (frameResize) {
        if (
          frameResize.previewDurationMs !== frameResize.origDurationMs &&
          onUpdateFrameDuration
        ) {
          onUpdateFrameDuration(frameResize.frame, frameResize.previewDurationMs);
        }
        setFrameResize(null);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  });

  const tickStepSec = pxPerSecond >= 140 ? 1 : pxPerSecond >= 70 ? 2 : 5;
  const totalSecCeil = Math.ceil(timelineWidth / pxPerSecond);
  const ticks: number[] = [];
  for (let s = 0; s <= totalSecCeil; s += tickStepSec) {
    ticks.push(s);
  }

  return (
    <section className="h-[296px] border-t border-zinc-800 bg-[#101319] flex flex-col select-none">
      {/* Premiere Pro-style Transport & Sequence Bar */}
      <div className="h-10 px-3 border-b border-zinc-800 flex items-center justify-between bg-[#161a24] shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition"
            title="Play / Pause (K)"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
            <kbd className="ml-0.5 px-1 rounded bg-indigo-700/80 text-[9px] font-mono">
              K
            </kbd>
          </button>
          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs transition"
            title="Stop and reset to start"
          >
            <Square className="w-3 h-3" />
            Stop
          </button>

          {/* Pr-style LCD Timecode */}
          <div className="ml-1 px-2 py-0.5 rounded bg-[#0a0c10] border border-zinc-800 font-mono text-xs text-sky-400 tracking-wider">
            {formatTime(playheadMs)}
            <span className="text-zinc-600 mx-1">/</span>
            <span className="text-zinc-400">{formatTime(effectiveTimelineMs)}</span>
          </div>

          {onAddMarker && (
            <button
              type="button"
              onClick={() => onAddMarker(playheadMs)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-medium transition"
              title="Add Marker at Playhead (M or double-click ruler)"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Mark
              <kbd className="px-1 rounded bg-emerald-900/60 text-[9px] font-mono">M</kbd>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border transition ${
              snapEnabled
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300'
                : 'bg-zinc-800 border-zinc-700 text-zinc-400'
            }`}
            title="Magnetic Snap (Playhead, Markers, Shot Edges & Clip Edges)"
          >
            <Magnet className="w-3 h-3" />
            Snap
          </button>
          {onTimelineZoomChange && (
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              Zoom
              <input
                type="range"
                min={30}
                max={260}
                step={10}
                value={pxPerSecond}
                onChange={(e) => onTimelineZoomChange(Number(e.target.value))}
                className="w-20 accent-indigo-500"
              />
            </label>
          )}
          <button
            type="button"
            onClick={onCreateTrack}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Track
          </button>
        </div>
      </div>

      {/* Tracks Area */}
      <div
        className="flex-1 overflow-auto relative flex"
        onWheel={(e) => {
          if ((e.ctrlKey || e.metaKey) && onTimelineZoomChange) {
            e.preventDefault();
            const next = Math.max(30, Math.min(260, pxPerSecond + (e.deltaY < 0 ? 15 : -15)));
            onTimelineZoomChange(next);
          }
        }}
      >
        {/* Track Headers */}
        <div className="w-44 shrink-0 border-r border-zinc-800 bg-[#141822] z-20 sticky left-0">
          <div className="h-7 px-3 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 border-b border-zinc-800 bg-[#10131a]">
            <span>Timecode</span>
            {markers.length > 0 && (
              <span className="text-emerald-400">{markers.length}M</span>
            )}
          </div>
          <div className="h-12 px-3 flex items-center text-xs font-medium text-zinc-300 border-b border-zinc-800 bg-[#131720]">
            V1 • Storyboard
          </div>
          {tracks.map((track, idx) => (
            <div
              key={track.id}
              className="h-20 px-2.5 flex items-center justify-between border-b border-zinc-800/80 text-xs relative"
            >
              <span
                className="absolute left-0 top-0 bottom-0 w-1"
                style={{ backgroundColor: track.color }}
              />
              <div className="flex flex-col min-w-0 pl-1">
                <span className="text-[10px] font-mono text-zinc-500">A{idx + 1}</span>
                <span className="truncate text-zinc-200 font-medium">{track.name}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleTrackMute(track)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                    track.muted
                      ? 'bg-rose-500/25 border-rose-500/50 text-rose-300'
                      : 'bg-zinc-800/80 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                  }`}
                  title={track.muted ? 'Unmute track' : 'Mute track'}
                >
                  {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                {onToggleTrackSolo && (
                  <button
                    type="button"
                    onClick={() => onToggleTrackSolo(track)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                      track.solo
                        ? 'bg-amber-500/25 border-amber-500/50 text-amber-300'
                        : 'bg-zinc-800/80 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                    }`}
                    title={track.solo ? 'Unsolo track' : 'Solo track'}
                  >
                    S
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Scrollable Lane Canvas */}
        <div
          ref={lanesContainerRef}
          className="relative flex-1"
          style={{ minWidth: timelineWidth }}
        >
          {/* Interactive Premiere-style Time Ruler */}
          <div
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('[data-marker-pin]')) return;
              isScrubbingRef.current = true;
              onSeek(Math.min(effectiveTimelineMs, clientXToMs(e.clientX)));
            }}
            onDoubleClick={(e) => {
              if (!onAddMarker) return;
              if ((e.target as HTMLElement).closest('[data-marker-pin]')) return;
              const t = Math.min(effectiveTimelineMs, clientXToMs(e.clientX));
              onAddMarker(t);
            }}
            className="h-7 border-b border-zinc-800 bg-[#0d1016] relative cursor-ew-resize"
            title="Click/drag to scrub • Double-click to add Marker"
          >
            {ticks.map((sec) => {
              const leftPx = sec * pxPerSecond;
              const subStepPx = (tickStepSec * pxPerSecond) / 4;
              return (
                <React.Fragment key={sec}>
                  <div
                    style={{ left: leftPx }}
                    className="absolute top-0 bottom-0 border-l border-zinc-600/80 pl-1 text-[9px] font-mono text-zinc-400 pointer-events-none flex items-start pt-0.5"
                  >
                    {formatTime(sec * 1000)}
                  </div>
                  {[1, 2, 3].map((sub) => (
                    <div
                      key={`${sec}-${sub}`}
                      style={{ left: leftPx + sub * subStepPx }}
                      className="absolute bottom-0 h-1.5 border-l border-zinc-800 pointer-events-none"
                    />
                  ))}
                </React.Fragment>
              );
            })}

            {/* Timeline Markers */}
            {markers.map((marker) => {
              const markerLeft = Math.round((marker.timeMs / 1000) * pxPerSecond);
              return (
                <div
                  key={marker.id}
                  data-marker-pin="true"
                  style={{ left: markerLeft }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(marker.timeMs);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!onUpdateMarker) return;
                    setPromptConfig({
                      title: 'Rename Marker',
                      confirmLabel: 'Save',
                      fields: [
                        {
                          key: 'label',
                          label: 'Marker label',
                          defaultValue: marker.label,
                        },
                      ],
                      onConfirm: (values) => {
                        const nextLabel = values.label?.trim();
                        if (nextLabel) {
                          onUpdateMarker(marker, { label: nextLabel });
                        }
                      },
                    });
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onDeleteMarker?.(marker.id);
                  }}
                  className="group absolute top-0 bottom-0 z-20 -translate-x-1/2 cursor-pointer flex flex-col items-center"
                  title={`${marker.label} (${formatTime(marker.timeMs)}) — Click to jump • Double-click to rename • Right-click to delete`}
                >
                  <div
                    className="px-1.5 py-0.5 rounded-b text-[9px] font-semibold text-zinc-950 shadow flex items-center gap-1 whitespace-nowrap"
                    style={{ backgroundColor: marker.color }}
                  >
                    <span>{marker.label}</span>
                    {onDeleteMarker && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteMarker(marker.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 hover:text-rose-900 transition-opacity"
                        title="Delete marker"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Marker vertical dashed guide lines */}
          {markers.map((marker) => (
            <div
              key={`line-${marker.id}`}
              style={{
                left: Math.round((marker.timeMs / 1000) * pxPerSecond),
                borderColor: marker.color,
              }}
              className="absolute top-7 bottom-0 border-l border-dashed opacity-30 pointer-events-none z-10"
            />
          ))}

          {/* Magnetic Snap Guide Line */}
          {snapGuideMs !== null && (
            <div
              style={{ left: Math.round((snapGuideMs / 1000) * pxPerSecond) }}
              className="absolute top-0 bottom-0 w-px bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)] z-30 pointer-events-none"
            />
          )}

          {/* Playhead Handle & Line */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-30 pointer-events-none"
            style={{ left: playheadLeft }}
          >
            <div className="w-3 h-3 -ml-[5px] bg-rose-500 rotate-45" />
          </div>

          {/* Storyboard Lane */}
          <div className="h-12 border-b border-zinc-800 relative flex items-center bg-[#0f1218]">
            {frameSpans.map((span) => {
              const isResizing = frameResize?.frame.id === span.frame.id;
              const effectiveDur = isResizing
                ? frameResize.previewDurationMs
                : span.frame.durationMs;
              const width = Math.max(48, (effectiveDur / 1000) * pxPerSecond);
              const isActive = span.frame.id === activeFrameId;
              const isDropTarget = dropTargetFrameId === span.frame.id;

              return (
                <div
                  key={span.frame.id}
                  draggable={!frameResize}
                  onDragStart={() => setDraggedFrameId(span.frame.id)}
                  onDragOver={(e) => {
                    if (draggedFrameId && draggedFrameId !== span.frame.id) {
                      e.preventDefault();
                      setDropTargetFrameId(span.frame.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dropTargetFrameId === span.frame.id) setDropTargetFrameId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedFrameId && draggedFrameId !== span.frame.id && onReorderFrames) {
                      const ids = frames.map((f) => f.id);
                      const fromIdx = ids.indexOf(draggedFrameId);
                      const toIdx = ids.indexOf(span.frame.id);
                      if (fromIdx >= 0 && toIdx >= 0) {
                        const [moved] = ids.splice(fromIdx, 1);
                        ids.splice(toIdx, 0, moved);
                        onReorderFrames(ids);
                      }
                    }
                    setDraggedFrameId(null);
                    setDropTargetFrameId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedFrameId(null);
                    setDropTargetFrameId(null);
                  }}
                  onClick={() => {
                    onSelectFrame(span.frame.id);
                    onSeek(span.startMs);
                  }}
                  style={{ width }}
                  className={`relative h-9 mx-0.5 rounded px-2 flex items-center text-[11px] border transition shrink-0 cursor-grab active:cursor-grabbing ${
                    isDropTarget
                      ? 'border-emerald-400 bg-emerald-500/20'
                      : isActive
                        ? 'bg-indigo-600/30 border-indigo-400 text-indigo-100'
                        : 'bg-zinc-800/80 border-zinc-700 text-zinc-300 hover:bg-zinc-700/80'
                  }`}
                >
                  <span className="truncate pr-2 pointer-events-none">
                    {span.frame.name} ({(effectiveDur / 1000).toFixed(1)}s)
                  </span>
                  {onUpdateFrameDuration && (
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setFrameResize({
                          frame: span.frame,
                          startClientX: e.clientX,
                          origDurationMs: span.frame.durationMs,
                          previewDurationMs: span.frame.durationMs,
                        });
                      }}
                      className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-indigo-400/60 rounded-r"
                      title="Drag edge to resize shot duration"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Wide AE-style Audio Track Lanes */}
          {tracks.map((track, trackIdx) => {
            const trackClips = clips.filter((c) => {
              if (clipDrag && clipDrag.clip.id === c.id) {
                return clipDrag.previewTrackId === track.id;
              }
              return c.trackId === track.id;
            });

            return (
              <div
                key={track.id}
                className="h-20 border-b border-zinc-800/80 relative bg-[#0e1118]"
              >
                {trackClips.map((clip) => {
                  const isDragging = clipDrag?.clip.id === clip.id;
                  const effectiveStart = isDragging ? clipDrag.previewStartMs : clip.startTimeMs;
                  const effectiveDuration = isDragging
                    ? clipDrag.previewDurationMs
                    : clip.durationMs;
                  const effectiveOffset = isDragging ? clipDrag.previewOffsetMs : clip.offsetMs;
                  const left = Math.round((effectiveStart / 1000) * pxPerSecond);
                  const width = Math.max(48, Math.round((effectiveDuration / 1000) * pxPerSecond));

                  return (
                    <div
                      key={clip.id}
                      style={{ left, width, borderColor: track.color }}
                      onMouseDown={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        e.preventDefault();
                        setClipDrag({
                          clip,
                          mode: 'move',
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origStartMs: clip.startTimeMs,
                          origDurationMs: clip.durationMs,
                          origOffsetMs: clip.offsetMs,
                          origTrackIndex: trackIdx,
                          previewStartMs: clip.startTimeMs,
                          previewDurationMs: clip.durationMs,
                          previewOffsetMs: clip.offsetMs,
                          previewTrackId: clip.trackId,
                        });
                      }}
                      className={`group absolute top-1 bottom-1 rounded border bg-[#151a25] overflow-hidden flex flex-col cursor-grab active:cursor-grabbing ${
                        isDragging ? 'ring-2 ring-cyan-400 shadow-lg z-20 opacity-90' : ''
                      }`}
                    >
                      {/* Left Trim Handle */}
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setClipDrag({
                            clip,
                            mode: 'trim-left',
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origStartMs: clip.startTimeMs,
                            origDurationMs: clip.durationMs,
                            origOffsetMs: clip.offsetMs,
                            origTrackIndex: trackIdx,
                            previewStartMs: clip.startTimeMs,
                            previewDurationMs: clip.durationMs,
                            previewOffsetMs: clip.offsetMs,
                            previewTrackId: clip.trackId,
                          });
                        }}
                        className="absolute top-0 left-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-cyan-400/70 z-10"
                        title="Trim clip start"
                      />

                      {/* Clip Header Bar */}
                      <div
                        className="h-5 px-2 flex items-center justify-between gap-1 text-[10px] text-zinc-100 shrink-0"
                        style={{ backgroundColor: `${track.color}33` }}
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          <Music className="w-2.5 h-2.5 shrink-0 opacity-80" />
                          <span className="truncate font-medium">
                            {clip.name} ({(effectiveDuration / 1000).toFixed(1)}s)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteClip(clip.id)}
                          className="opacity-0 group-hover:opacity-100 text-zinc-300 hover:text-rose-400 shrink-0 transition-opacity"
                          title="Remove clip"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Wide AE-style Waveform Body */}
                      <div className="flex-1 flex items-center px-0.5 bg-[#0c0f16]">
                        <WaveformView
                          audioUrl={audioUrls[clip.assetId] ?? null}
                          color={track.color}
                          height={50}
                          offsetMs={effectiveOffset}
                          durationMs={effectiveDuration}
                        />
                      </div>

                      {/* Right Trim Handle */}
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setClipDrag({
                            clip,
                            mode: 'trim-right',
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origStartMs: clip.startTimeMs,
                            origDurationMs: clip.durationMs,
                            origOffsetMs: clip.offsetMs,
                            origTrackIndex: trackIdx,
                            previewStartMs: clip.startTimeMs,
                            previewDurationMs: clip.durationMs,
                            previewOffsetMs: clip.offsetMs,
                            previewTrackId: clip.trackId,
                          });
                        }}
                        className="absolute top-0 right-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-cyan-400/70 z-10"
                        title="Trim clip end"
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <PromptModal
        config={promptConfig}
        onClose={() => setPromptConfig(null)}
      />
    </section>
  );
};
