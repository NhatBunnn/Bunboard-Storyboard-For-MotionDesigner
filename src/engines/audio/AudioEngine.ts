import type { AudioClip, AudioTrack } from '../../core/models/domain';

interface ActiveNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/**
 * Pure Web Audio API engine for multi-track audio playback and synchronization.
 * Zero Electron dependencies.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private activeNodes: ActiveNode[] = [];
  private isPlaying = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  async decodeAsset(assetId: string, blob: Blob): Promise<AudioBuffer> {
    const cached = this.bufferCache.get(assetId);
    if (cached) return cached;

    const ctx = this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    this.bufferCache.set(assetId, decoded);
    return decoded;
  }

  async measureDurationMs(assetId: string, blob: Blob): Promise<number> {
    const buffer = await this.decodeAsset(assetId, blob);
    return Math.round(buffer.duration * 1000);
  }

  async playFrom(
    startTimeMs: number,
    tracks: AudioTrack[],
    clips: AudioClip[],
    getBlob: (assetId: string) => Promise<Blob | null>,
  ): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    this.isPlaying = true;

    const hasSolo = tracks.some((t) => t.solo);
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const now = ctx.currentTime;

    for (const clip of clips) {
      if (!this.isPlaying) return;

      const track = trackMap.get(clip.trackId);
      if (!track) continue;
      if (track.muted) continue;
      if (hasSolo && !track.solo) continue;

      const clipEndMs = clip.startTimeMs + clip.durationMs;
      if (clipEndMs <= startTimeMs) continue;

      let buffer = this.bufferCache.get(clip.assetId);
      if (!buffer) {
        const blob = await getBlob(clip.assetId);
        if (!blob || !this.isPlaying) continue;
        try {
          buffer = await this.decodeAsset(clip.assetId, blob);
        } catch {
          // Skip silent videos or unsupported audio streams without breaking playback
          continue;
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, track.volume * clip.volume));

      source.connect(gain);
      gain.connect(ctx.destination);

      const delaySec = Math.max(0, (clip.startTimeMs - startTimeMs) / 1000);
      const passedIntoClipMs = Math.max(0, startTimeMs - clip.startTimeMs);
      const offsetSec = (clip.offsetMs + passedIntoClipMs) / 1000;
      const remainingSec = Math.max(0.01, (clip.durationMs - passedIntoClipMs) / 1000);

      if (offsetSec < buffer.duration) {
        source.start(now + delaySec, offsetSec, remainingSec);
        this.activeNodes.push({ source, gain });
      }
    }
  }

  stop(): void {
    this.isPlaying = false;
    for (const node of this.activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
  }

  clearCache(assetId?: string): void {
    if (assetId) {
      this.bufferCache.delete(assetId);
    } else {
      this.bufferCache.clear();
    }
  }

  dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.bufferCache.clear();
  }
}
