import type { AudioClip, AudioTrack, Frame } from '../models/domain';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { createSyncMeta, nowIso } from './ProjectService';

export interface FrameTimeSpan {
  frame: Frame;
  startMs: number;
  endMs: number;
}

export class TimelineService {
  constructor(private readonly storage: StorageAdapter) {}

  listTracks(projectId: string): Promise<AudioTrack[]> {
    return this.storage.listAudioTracks(projectId);
  }

  async createTrack(projectId: string, name?: string): Promise<AudioTrack> {
    const existing = await this.storage.listAudioTracks(projectId);
    const timestamp = nowIso();
    const palette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];
    const track: AudioTrack = {
      id: crypto.randomUUID(),
      projectId,
      name: name?.trim() || `Audio ${existing.length + 1}`,
      order: existing.length,
      volume: 1,
      muted: false,
      solo: false,
      color: palette[existing.length % palette.length],
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };
    return this.storage.saveAudioTrack(track);
  }

  async updateTrack(track: AudioTrack, patch: Partial<AudioTrack>): Promise<AudioTrack> {
    return this.storage.saveAudioTrack({
      ...track,
      ...patch,
      updatedAt: nowIso(),
      sync: createSyncMeta(track.sync),
    });
  }

  deleteTrack(trackId: string): Promise<void> {
    return this.storage.deleteAudioTrack(trackId);
  }

  listClips(projectId: string, trackId?: string): Promise<AudioClip[]> {
    return this.storage.listAudioClips(projectId, trackId);
  }

  async createClip(params: {
    projectId: string;
    trackId: string;
    assetId: string;
    name: string;
    startTimeMs: number;
    durationMs: number;
    offsetMs?: number;
    volume?: number;
  }): Promise<AudioClip> {
    const timestamp = nowIso();
    const clip: AudioClip = {
      id: crypto.randomUUID(),
      projectId: params.projectId,
      trackId: params.trackId,
      assetId: params.assetId,
      name: params.name,
      startTimeMs: Math.max(0, params.startTimeMs),
      durationMs: Math.max(100, params.durationMs),
      offsetMs: Math.max(0, params.offsetMs ?? 0),
      volume: params.volume ?? 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      sync: createSyncMeta(),
    };
    return this.storage.saveAudioClip(clip);
  }

  async updateClip(clip: AudioClip, patch: Partial<AudioClip>): Promise<AudioClip> {
    return this.storage.saveAudioClip({
      ...clip,
      ...patch,
      updatedAt: nowIso(),
      sync: createSyncMeta(clip.sync),
    });
  }

  deleteClip(clipId: string): Promise<void> {
    return this.storage.deleteAudioClip(clipId);
  }

  computeFrameSpans(frames: Frame[]): FrameTimeSpan[] {
    const sorted = [...frames].sort((a, b) => a.order - b.order);
    let cursor = 0;
    return sorted.map((frame) => {
      const startMs = cursor;
      const endMs = cursor + frame.durationMs;
      cursor = endMs;
      return { frame, startMs, endMs };
    });
  }

  findFrameAtTime(spans: FrameTimeSpan[], timeMs: number): Frame | null {
    if (spans.length === 0) return null;
    for (const span of spans) {
      if (timeMs >= span.startMs && timeMs < span.endMs) {
        return span.frame;
      }
    }
    return spans[spans.length - 1].frame;
  }

  computeTotalDurationMs(frames: Frame[], clips: AudioClip[]): number {
    const framesEnd = frames.reduce((sum, f) => sum + f.durationMs, 0);
    const clipsEnd = clips.reduce((max, c) => Math.max(max, c.startTimeMs + c.durationMs), 0);
    return Math.max(framesEnd, clipsEnd, 1000);
  }
}
