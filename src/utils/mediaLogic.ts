import {
  AppLanguage,
  MediaFolder,
  MediaItem,
  PinnedFolderMap,
  SortConfig,
} from '../types/media';

export const MIN_MEDIA_DURATION_MS = 100; // 0.1 seconds minimum threshold

export function filterValidMediaDuration(items: MediaItem[]): MediaItem[] {
  return items.filter(
    (item) => Number.isFinite(item.durationMs) && item.durationMs >= MIN_MEDIA_DURATION_MS
  );
}

export function groupVideosIntoFolders(items: MediaItem[]): MediaFolder[] {
  const folderMap = new Map<string, MediaItem[]>();

  for (const item of items) {
    if (item.kind !== 'video') continue;
    const key = item.folderPath || '/Local';
    const existing = folderMap.get(key);
    if (existing) {
      existing.push(item);
    } else {
      folderMap.set(key, [item]);
    }
  }

  const folders: MediaFolder[] = [];
  for (const [folderPath, folderItems] of folderMap.entries()) {
    const first = folderItems[0];
    let totalSizeBytes = 0;
    let totalDurationMs = 0;
    let latestDateAdded = 0;

    for (const item of folderItems) {
      totalSizeBytes += item.sizeBytes || 0;
      totalDurationMs += item.durationMs || 0;
      if ((item.dateAdded || 0) > latestDateAdded) {
        latestDateAdded = item.dateAdded || 0;
      }
    }

    folders.push({
      id: folderPath,
      folderName: first?.folderName || 'Media',
      folderPath,
      items: folderItems,
      videoCount: folderItems.length,
      totalSizeBytes,
      totalDurationMs,
      latestDateAdded,
      previewUri: first?.uri,
      posterGradient: first?.posterGradient,
    });
  }

  return folders;
}

export function sortVideos(
  items: MediaItem[],
  config: SortConfig,
  locale: string = 'ar'
): MediaItem[] {
  const factor = config.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  return [...items].sort((a, b) => {
    let cmp = 0;
    switch (config.field) {
      case 'name':
        cmp = collator.compare(a.title, b.title);
        break;
      case 'size':
        cmp = (a.sizeBytes || 0) - (b.sizeBytes || 0);
        break;
      case 'duration':
        cmp = (a.durationMs || 0) - (b.durationMs || 0);
        break;
      case 'date':
        cmp = (a.dateAdded || 0) - (b.dateAdded || 0);
        break;
    }
    if (cmp === 0) {
      cmp = collator.compare(a.title, b.title);
    }
    return cmp * factor;
  });
}

export function sortFolders(
  folders: MediaFolder[],
  config: SortConfig,
  pinnedMap: PinnedFolderMap,
  locale: string = 'ar'
): MediaFolder[] {
  const factor = config.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  return [...folders].sort((a, b) => {
    const aPinned = Boolean(pinnedMap[a.folderPath]);
    const bPinned = Boolean(pinnedMap[b.folderPath]);
    if (aPinned !== bPinned) {
      return aPinned ? -1 : 1;
    }

    let cmp = 0;
    switch (config.field) {
      case 'name':
        cmp = collator.compare(a.folderName, b.folderName);
        break;
      case 'size':
        cmp = a.totalSizeBytes - b.totalSizeBytes;
        break;
      case 'duration':
        cmp = a.totalDurationMs - b.totalDurationMs;
        break;
      case 'date':
        cmp = a.latestDateAdded - b.latestDateAdded;
        break;
    }
    if (cmp === 0) {
      cmp = collator.compare(a.folderName, b.folderName);
    }
    return cmp * factor;
  });
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  if (ms < 1000) {
    const tenths = Math.max(1, Math.round(ms / 100)) / 10;
    return `00:00.${Math.round(tenths * 10)}`;
  }
  const totalSeconds = Math.floor(ms / 1000);
  return formatTimestampSec(totalSeconds);
}

export function formatTimestampSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;

  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes: number, lang: AppLanguage = 'ar'): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return lang === 'ar' ? '0 بايت' : '0 B';
  }
  const unitsAr = ['بايت', 'ك.ب', 'م.ب', 'ج.ب', 'ت.ب'];
  const unitsEn = ['B', 'KB', 'MB', 'GB', 'TB'];
  const units = lang === 'ar' ? unitsAr : unitsEn;
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  const formatted = idx === 0 ? Math.round(val).toString() : val.toFixed(val >= 100 ? 0 : 1);
  return `${formatted} ${units[idx]}`;
}

export function validateStreamUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl?: string;
  errorKey?: 'empty' | 'invalid_protocol' | 'malformed';
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, errorKey: 'empty' };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, errorKey: 'invalid_protocol' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      if (parsed.hostname !== 'localhost') {
        return { valid: false, errorKey: 'malformed' };
      }
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  } catch {
    return { valid: false, errorKey: 'malformed' };
  }
}

export function extractFolderFromRelativePath(
  webkitRelativePath: string,
  fallbackFolder = 'Imported Media'
): { folderName: string; folderPath: string } {
  if (!webkitRelativePath || !webkitRelativePath.includes('/')) {
    return {
      folderName: fallbackFolder,
      folderPath: `/${fallbackFolder}`,
    };
  }
  const parts = webkitRelativePath.split('/').filter(Boolean);
  if (parts.length <= 1) {
    return {
      folderName: fallbackFolder,
      folderPath: `/${fallbackFolder}`,
    };
  }
  const folderParts = parts.slice(0, -1);
  const folderName = folderParts[folderParts.length - 1] || fallbackFolder;
  return {
    folderName,
    folderPath: `/${folderParts.join('/')}`,
  };
}

export function resolveEmbedVideoUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathLower = parsed.pathname.toLowerCase();

    // Direct media extensions always play via native <video>
    if (/\.(mp4|webm|mkv|mov|avi|m4v|m3u8|ogv)(\?.*)?$/i.test(pathLower)) {
      return null;
    }

    // YouTube watch / shorts / youtu.be / embed
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (pathLower.startsWith('/embed/')) {
        return parsed.toString();
      }
      if (pathLower === '/watch') {
        const vid = parsed.searchParams.get('v');
        if (vid) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&playsinline=1`;
      }
      if (pathLower.startsWith('/shorts/')) {
        const vid = parsed.pathname.split('/')[2];
        if (vid) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&playsinline=1`;
      }
    }
    if (host === 'youtu.be') {
      const vid = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (vid) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&playsinline=1`;
    }

    // Vimeo
    if (host === 'vimeo.com') {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^\d+$/.test(id)) {
        return `https://player.vimeo.com/video/${id}?autoplay=1`;
      }
    }
    if (host === 'player.vimeo.com') {
      return parsed.toString();
    }

    // Dailymotion
    if (host === 'dailymotion.com' && pathLower.startsWith('/video/')) {
      const id = parsed.pathname.split('/')[2];
      if (id) return `https://www.dailymotion.com/embed/video/${encodeURIComponent(id)}?autoplay=1`;
    }

    // Generic /embed/ URL
    if (pathLower.includes('/embed/')) {
      return parsed.toString();
    }

    return null;
  } catch {
    return null;
  }
}
