import { describe, expect, it } from 'vitest';
import {
  detectLinkProvider,
  extractTikTokId,
  extractYouTubeId,
  getDefaultLinkDimensions,
  getVideoEmbedUrl,
} from '../core/utils/videoEmbed';
import { buildResetObject } from '../ui/PropertiesInspector';
import { isObjectInsideSection } from '../core/utils/canvasGeometry';
import type { RectCanvasObject, SectionCanvasObject, ShapeCanvasObject } from '../core/models/domain';

describe('videoEmbed helpers', () => {
  it('detects YouTube, Facebook, TikTok, and web providers', () => {
    expect(detectLinkProvider('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('youtube');
    expect(detectLinkProvider('https://youtu.be/dQw4w9WgXcQ')).toBe('youtube');
    expect(detectLinkProvider('https://www.facebook.com/watch/?v=123456')).toBe('facebook');
    expect(detectLinkProvider('https://fb.watch/abc123/')).toBe('facebook');
    expect(detectLinkProvider('https://www.tiktok.com/@user/video/7123456789012345678')).toBe('tiktok');
    expect(detectLinkProvider('https://example.com')).toBe('web');
  });

  it('extracts YouTube and TikTok IDs and generates embed URLs', () => {
    expect(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://youtu.be/abcDEF12345')).toBe('abcDEF12345');
    expect(extractYouTubeId('https://www.youtube.com/shorts/xyz987654')).toBe('xyz987654');
    expect(
      getVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'),
    ).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1');

    expect(extractTikTokId('https://www.tiktok.com/@creator/video/7123456789012345678')).toBe(
      '7123456789012345678',
    );
    expect(
      getVideoEmbedUrl('https://www.tiktok.com/@creator/video/7123456789012345678', 'tiktok'),
    ).toBe('https://www.tiktok.com/embed/v2/7123456789012345678');

    expect(getVideoEmbedUrl('https://www.facebook.com/watch/?v=123', 'facebook')).toContain(
      'https://www.facebook.com/plugins/video.php?href=',
    );
  });

  it('returns appropriate default dimensions per provider', () => {
    expect(getDefaultLinkDimensions('youtube')).toEqual({ width: 384, height: 244 });
    expect(getDefaultLinkDimensions('tiktok')).toEqual({ width: 240, height: 420 });
  });
});

describe('PropertiesInspector buildResetObject', () => {
  const sampleRect: RectCanvasObject = {
    id: 'r1',
    projectId: 'p1',
    frameId: 'f1',
    type: 'rect',
    x: 420,
    y: 310,
    width: 300,
    height: 220,
    fill: '#ff0000',
    stroke: '#00ff00',
    strokeWidth: 8,
    cornerRadius: 24,
    rotation: 45,
    scaleX: 1.8,
    scaleY: 0.6,
    opacity: 0.4,
    zIndex: 1,
    locked: true,
    visible: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('resets transform only when mode is transform', () => {
    const res = buildResetObject(sampleRect, 'transform') as RectCanvasObject;
    expect(res.rotation).toBe(0);
    expect(res.scaleX).toBe(1);
    expect(res.scaleY).toBe(1);
    expect(res.opacity).toBe(1);
    expect(res.x).toBe(420);
    expect(res.y).toBe(310);
    expect(res.width).toBe(300);
  });

  it('resets position, size, lock, visibility, and style when mode is all', () => {
    const res = buildResetObject(sampleRect, 'all') as RectCanvasObject;
    expect(res.x).toBe(100);
    expect(res.y).toBe(100);
    expect(res.rotation).toBe(0);
    expect(res.scaleX).toBe(1);
    expect(res.scaleY).toBe(1);
    expect(res.opacity).toBe(1);
    expect(res.locked).toBe(false);
    expect(res.visible).toBe(true);
    expect(res.width).toBe(160);
    expect(res.height).toBe(100);
    expect(res.cornerRadius).toBe(6);
  });

  it('detects objects inside a section region', () => {
    const section: SectionCanvasObject = {
      id: 'sec-1',
      projectId: 'p1',
      frameId: 'reference',
      type: 'section',
      title: 'Region 1',
      x: 100,
      y: 100,
      width: 400,
      height: 300,
      fill: 'rgba(99, 102, 241, 0.06)',
      stroke: '#818cf8',
      strokeWidth: 2,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      zIndex: 0,
      locked: false,
      visible: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const insideShape: ShapeCanvasObject = {
      id: 'sh-1',
      projectId: 'p1',
      frameId: 'reference',
      type: 'shape',
      shapeKind: 'star',
      x: 200,
      y: 180,
      width: 100,
      height: 100,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      zIndex: 1,
      locked: false,
      visible: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const outsideShape: ShapeCanvasObject = {
      ...insideShape,
      id: 'sh-2',
      x: 650,
      y: 500,
    };

    expect(isObjectInsideSection(insideShape, section)).toBe(true);
    expect(isObjectInsideSection(outsideShape, section)).toBe(false);
    expect(isObjectInsideSection(section, section)).toBe(false);
  });
});
