import type { LinkProvider } from '../models/domain';

export function detectLinkProvider(url: string): LinkProvider {
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'facebook';
  if (lower.includes('tiktok.com')) return 'tiktok';
  return 'web';
}

export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
    if (host.endsWith('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
        return parts[1] || null;
      }
    }
  } catch {
    // Fallback regex for partial URLs
    const match = rawUrl.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{6,})/);
    if (match) return match[1];
  }
  return null;
}

export function extractTikTokId(rawUrl: string): string | null {
  const match = rawUrl.match(/\/video\/(\d+)/);
  if (match) return match[1];
  return null;
}

export function getVideoEmbedUrl(url: string, provider: LinkProvider): string | null {
  if (provider === 'youtube') {
    const id = extractYouTubeId(url);
    return id ? `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1` : null;
  }
  if (provider === 'facebook') {
    if (!url.startsWith('http')) return null;
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&t=0`;
  }
  if (provider === 'tiktok') {
    const id = extractTikTokId(url);
    return id ? `https://www.tiktok.com/embed/v2/${id}` : null;
  }
  return null;
}

export function isVideoLinkProvider(provider: LinkProvider): boolean {
  return provider === 'youtube' || provider === 'facebook' || provider === 'tiktok';
}

export function getDefaultLinkDimensions(provider: LinkProvider): { width: number; height: number } {
  if (provider === 'tiktok') return { width: 240, height: 420 };
  if (provider === 'youtube' || provider === 'facebook') return { width: 384, height: 244 };
  return { width: 260, height: 86 };
}
