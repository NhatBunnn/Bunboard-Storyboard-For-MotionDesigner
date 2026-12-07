import React, { useEffect, useRef, useState } from 'react';

interface WaveformViewProps {
  audioUrl: string | null;
  color?: string;
  height?: number;
  offsetMs?: number;
  durationMs?: number;
}

// Cache decoded peak arrays per audioUrl so zooming/moving clips is instant
const peakCache = new Map<string, { peaks: Float32Array; totalDurationMs: number }>();

async function decodePeaks(
  audioUrl: string,
): Promise<{ peaks: Float32Array; totalDurationMs: number } | null> {
  const cached = peakCache.get(audioUrl);
  if (cached) return cached;

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) return null;

  try {
    const resp = await fetch(audioUrl);
    const buf = await resp.arrayBuffer();
    const ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
    const channel = audioBuffer.getChannelData(0);
    const totalSamples = channel.length;
    const bucketCount = 1200;
    const step = Math.max(1, Math.floor(totalSamples / bucketCount));
    const peaks = new Float32Array(bucketCount);

    let maxPeak = 0.001;
    for (let i = 0; i < bucketCount; i++) {
      const start = i * step;
      const end = Math.min(totalSamples, start + step);
      let peak = 0;
      for (let j = start; j < end; j++) {
        const abs = Math.abs(channel[j]);
        if (abs > peak) peak = abs;
      }
      peaks[i] = peak;
      if (peak > maxPeak) maxPeak = peak;
    }

    // Normalize peaks for clear AE-style visibility
    for (let i = 0; i < bucketCount; i++) {
      peaks[i] = peaks[i] / maxPeak;
    }

    const result = {
      peaks,
      totalDurationMs: Math.round(audioBuffer.duration * 1000),
    };
    peakCache.set(audioUrl, result);
    void ctx.close().catch(() => {});
    return result;
  } catch {
    return null;
  }
}

/**
 * After Effects-style wide symmetric audio waveform renderer on Canvas.
 */
export const WaveformView: React.FC<WaveformViewProps> = ({
  audioUrl,
  color = '#6366f1',
  height = 50,
  offsetMs = 0,
  durationMs,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peakData, setPeakData] = useState<{
    peaks: Float32Array;
    totalDurationMs: number;
  } | null>(null);

  useEffect(() => {
    if (!audioUrl) {
      setPeakData(null);
      return;
    }
    let active = true;
    void decodePeaks(audioUrl).then((data) => {
      if (active) setPeakData(data);
    });
    return () => {
      active = false;
    };
  }, [audioUrl]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const draw = () => {
      const width = Math.max(1, container.clientWidth);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;

      // Subtle AE-style center zero-crossing line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      if (!peakData || peakData.peaks.length === 0) return;

      const { peaks, totalDurationMs } = peakData;
      const startRatio =
        totalDurationMs > 0 ? Math.max(0, Math.min(1, offsetMs / totalDurationMs)) : 0;
      const spanMs = durationMs && totalDurationMs > 0 ? durationMs : totalDurationMs;
      const endRatio =
        totalDurationMs > 0
          ? Math.max(startRatio + 0.01, Math.min(1, (offsetMs + spanMs) / totalDurationMs))
          : 1;

      const startIdx = Math.floor(startRatio * peaks.length);
      const endIdx = Math.max(startIdx + 1, Math.floor(endRatio * peaks.length));
      const sliceLen = endIdx - startIdx;
      const maxAmp = (height / 2) * 0.92;

      // Fill symmetric waveform body
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      for (let x = 0; x < width; x++) {
        const idx = startIdx + Math.min(sliceLen - 1, Math.floor((x / width) * sliceLen));
        const amp = peaks[idx] * maxAmp;
        ctx.lineTo(x, midY - amp);
      }
      for (let x = width - 1; x >= 0; x--) {
        const idx = startIdx + Math.min(sliceLen - 1, Math.floor((x / width) * sliceLen));
        const amp = peaks[idx] * maxAmp;
        ctx.lineTo(x, midY + amp);
      }
      ctx.closePath();
      ctx.fill();

      // Brighter top/bottom edge stroke for crisp AE look
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    draw();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(draw) : null;
    if (observer) observer.observe(container);
    return () => {
      observer?.disconnect();
    };
  }, [peakData, color, height, offsetMs, durationMs]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden pointer-events-none select-none"
      style={{ height }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
