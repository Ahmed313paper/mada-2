import { AppLanguage, MediaItem } from '../types/media';

export const TRASH_RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours (86,400,000 ms)
export const TRASH_STORAGE_KEY = 'mada_recycle_bin_v1';

export interface TrashedMediaItem {
  id: string;
  title: string;
  originalPath: string;
  contentUri?: string;
  trashPath: string;
  uri: string;
  size: number;
  duration: number;
  thumbnail?: string;
  trashedAt: number;
  expiresAt: number;
  originalItem: MediaItem;
}

export interface NativeTrashMoveResult {
  moved?: boolean;
  cancelled?: boolean;
  mode?: 'staged' | 'metadata-hide';
  originalPath?: string;
  contentUri?: string;
  trashPath?: string;
  uri?: string;
}

export function createTrashedMediaItem(
  item: MediaItem,
  nativeResult?: NativeTrashMoveResult,
  now: number = Date.now()
): TrashedMediaItem {
  const trashedAt = now;
  const expiresAt = trashedAt + TRASH_RETENTION_MS;
  const originalPath = nativeResult?.originalPath || item.filePath || '';
  const contentUri = nativeResult?.contentUri || item.contentUri;
  const trashPath = nativeResult?.trashPath || '';
  const uri = nativeResult?.uri || item.uri;

  return {
    id: item.id,
    title: item.title,
    originalPath,
    contentUri,
    trashPath,
    uri,
    size: Number(item.sizeBytes) || 0,
    duration: Number(item.durationMs) || 0,
    thumbnail: item.thumbnailUri || item.artworkUri,
    trashedAt,
    expiresAt,
    originalItem: {
      ...item,
      filePath: originalPath || item.filePath,
      contentUri: contentUri || item.contentUri,
    },
  };
}

export function loadTrashedItems(): TrashedMediaItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(TRASH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is TrashedMediaItem =>
        Boolean(entry) &&
        typeof entry.id === 'string' &&
        typeof entry.title === 'string' &&
        typeof entry.trashedAt === 'number' &&
        typeof entry.expiresAt === 'number' &&
        Boolean(entry.originalItem)
    );
  } catch {
    return [];
  }
}

export function saveTrashedItems(items: TrashedMediaItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TRASH_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function partitionExpiredTrashItems(
  items: TrashedMediaItem[],
  now: number = Date.now()
): {
  active: TrashedMediaItem[];
  expired: TrashedMediaItem[];
} {
  const active: TrashedMediaItem[] = [];
  const expired: TrashedMediaItem[] = [];

  for (const item of items) {
    if (now >= item.expiresAt) {
      expired.push(item);
    } else {
      active.push(item);
    }
  }

  return { active, expired };
}

export function computeTrashStats(items: TrashedMediaItem[]): {
  count: number;
  totalBytes: number;
} {
  let totalBytes = 0;
  for (const item of items) {
    totalBytes += Number(item.size) || 0;
  }
  return {
    count: items.length,
    totalBytes,
  };
}

export function isItemTrashed(
  item: Pick<MediaItem, 'id' | 'filePath'>,
  trashItems: TrashedMediaItem[]
): boolean {
  if (trashItems.length === 0) return false;
  for (const trashed of trashItems) {
    if (trashed.id === item.id) return true;
    if (
      item.filePath &&
      trashed.originalPath &&
      trashed.originalPath === item.filePath
    ) {
      return true;
    }
  }
  return false;
}

export function formatTrashRemainingTime(
  expiresAt: number,
  language: AppLanguage,
  now: number = Date.now()
): string {
  const remainingMs = Math.max(0, expiresAt - now);
  const totalMinutes = Math.ceil(remainingMs / (60 * 1000));

  if (totalMinutes <= 1) {
    return language === 'ar' ? 'أقل من دقيقة' : '< 1m remaining';
  }

  if (totalMinutes < 60) {
    if (language === 'ar') {
      if (totalMinutes === 2) return 'متبقي دقيقتان';
      if (totalMinutes <= 10) return `متبقي ${totalMinutes} دقائق`;
      return `متبقي ${totalMinutes} دقيقة`;
    }
    return `${totalMinutes}m remaining`;
  }

  const hours = Math.min(24, Math.ceil(remainingMs / (60 * 60 * 1000)));
  if (language === 'ar') {
    if (hours === 1) return 'متبقي ساعة واحدة';
    if (hours === 2) return 'متبقي ساعتان';
    if (hours <= 10) return `متبقي ${hours} ساعات`;
    return `متبقي ${hours} ساعة`;
  }
  return `${hours}h remaining`;
}
