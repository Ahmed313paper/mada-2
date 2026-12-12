import { MediaItem, VideoPlaylist } from '../types/media';

export const NEW_MEDIA_WINDOW_SEC = 72 * 3600; // 72 hours

export function isMediaItemNew(dateAdded: number, nowMs: number = Date.now()): boolean {
  if (!Number.isFinite(dateAdded) || dateAdded <= 0) return false;
  const addedSec = dateAdded > 1e12 ? Math.floor(dateAdded / 1000) : dateAdded;
  const nowSec = Math.floor(nowMs / 1000);
  const ageSec = nowSec - addedSec;
  return ageSec >= -60 && ageSec <= NEW_MEDIA_WINDOW_SEC;
}

export function isHiddenOrNomediaFolder(item: Pick<MediaItem, 'folderName' | 'folderPath' | 'hasNomedia'>): boolean {
  if (item.hasNomedia) return true;
  if (item.folderName?.startsWith('.')) return true;
  const segments = (item.folderPath || '').split('/').filter(Boolean);
  return segments.some((seg) => seg.startsWith('.'));
}

export function filterVisibleMediaItems(
  items: MediaItem[],
  hiddenFolderPaths: string[],
  showHiddenAndNomedia: boolean
): MediaItem[] {
  const hiddenSet = new Set(hiddenFolderPaths);
  return items.filter((item) => {
    if (hiddenSet.has(item.folderPath)) return false;
    if (!showHiddenAndNomedia && isHiddenOrNomediaFolder(item)) return false;
    return true;
  });
}

export interface ScannedFolderSummary {
  folderPath: string;
  folderName: string;
  itemCount: number;
  isNomediaOrDot: boolean;
  isHiddenByUser: boolean;
}

export function listAllScannedFolders(
  items: MediaItem[],
  hiddenFolderPaths: string[]
): ScannedFolderSummary[] {
  const hiddenSet = new Set(hiddenFolderPaths);
  const map = new Map<string, ScannedFolderSummary>();

  for (const item of items) {
    const existing = map.get(item.folderPath);
    const nomedia = isHiddenOrNomediaFolder(item);
    if (existing) {
      existing.itemCount += 1;
      existing.isNomediaOrDot = existing.isNomediaOrDot || nomedia;
    } else {
      map.set(item.folderPath, {
        folderPath: item.folderPath,
        folderName: item.folderName,
        itemCount: 1,
        isNomediaOrDot: nomedia,
        isHiddenByUser: hiddenSet.has(item.folderPath),
      });
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.folderName.localeCompare(b.folderName, undefined, { numeric: true, sensitivity: 'base' })
  );
}

export function createVideoPlaylist(
  name: string,
  videoIds: string[] = [],
  nowMs: number = Date.now()
): VideoPlaylist {
  const cleanName = name.trim() || 'Playlist';
  const uniqueIds = Array.from(new Set(videoIds));
  return {
    id: `pl-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    videoIds: uniqueIds,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export function addVideosToPlaylist(
  playlists: VideoPlaylist[],
  playlistId: string,
  videoIdsToAdd: string[],
  nowMs: number = Date.now()
): VideoPlaylist[] {
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const merged = Array.from(new Set([...pl.videoIds, ...videoIdsToAdd]));
    return { ...pl, videoIds: merged, updatedAt: nowMs };
  });
}

export function reorderPlaylistVideo(
  playlists: VideoPlaylist[],
  playlistId: string,
  fromIndex: number,
  toIndex: number,
  nowMs: number = Date.now()
): VideoPlaylist[] {
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= pl.videoIds.length ||
      toIndex >= pl.videoIds.length ||
      fromIndex === toIndex
    ) {
      return pl;
    }
    const nextIds = [...pl.videoIds];
    const [moved] = nextIds.splice(fromIndex, 1);
    nextIds.splice(toIndex, 0, moved);
    return { ...pl, videoIds: nextIds, updatedAt: nowMs };
  });
}

export function renameVideoPlaylist(
  playlists: VideoPlaylist[],
  playlistId: string,
  newName: string,
  nowMs: number = Date.now()
): VideoPlaylist[] {
  const cleaned = newName.trim();
  if (!cleaned) return playlists;
  return playlists.map((pl) =>
    pl.id === playlistId ? { ...pl, name: cleaned, updatedAt: nowMs } : pl
  );
}

export function removeVideoFromPlaylist(
  playlists: VideoPlaylist[],
  playlistId: string,
  videoId: string,
  nowMs: number = Date.now()
): VideoPlaylist[] {
  return playlists.map((pl) =>
    pl.id === playlistId
      ? { ...pl, videoIds: pl.videoIds.filter((id) => id !== videoId), updatedAt: nowMs }
      : pl
  );
}

export function resolvePlaylistVideos(
  playlist: VideoPlaylist,
  allMediaItems: MediaItem[]
): MediaItem[] {
  const itemMap = new Map(allMediaItems.map((m) => [m.id, m]));
  const resolved: MediaItem[] = [];
  for (const id of playlist.videoIds) {
    const found = itemMap.get(id);
    if (found && found.kind === 'video') {
      resolved.push(found);
    }
  }
  return resolved;
}

export function resolvePlaylistAudio(
  playlist: VideoPlaylist,
  allMediaItems: MediaItem[]
): MediaItem[] {
  const itemMap = new Map(allMediaItems.map((m) => [m.id, m]));
  const resolved: MediaItem[] = [];
  for (const id of playlist.videoIds) {
    const found = itemMap.get(id);
    if (found && found.kind === 'audio') {
      resolved.push(found);
    }
  }
  return resolved;
}
