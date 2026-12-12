import { MediaItem, MusicSubTab, SortConfig } from '../types/media';

export interface MusicGroup {
  id: string;
  name: string;
  subtitle: string;
  tracks: MediaItem[];
  totalSizeBytes: number;
  totalDurationMs: number;
}

export function filterAudioTracks(
  tracks: MediaItem[],
  subTab: MusicSubTab,
  favoriteIds: Set<string>
): MediaItem[] {
  const audioOnly = tracks.filter((t) => t.kind === 'audio');
  if (subTab === 'favorites') {
    return audioOnly.filter((t) => favoriteIds.has(t.id));
  }
  return audioOnly;
}

export function sortAudioTracks(
  tracks: MediaItem[],
  config: SortConfig,
  locale: string = 'ar'
): MediaItem[] {
  const factor = config.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  return [...tracks].sort((a, b) => {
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

export function groupAudioTracks(
  tracks: MediaItem[],
  mode: 'folders' | 'artists',
  config: SortConfig,
  locale: string = 'ar'
): MusicGroup[] {
  const map = new Map<string, MediaItem[]>();

  for (const track of tracks) {
    const key =
      mode === 'folders'
        ? track.folderPath || '/Music'
        : track.artist || 'Unknown Artist';
    const list = map.get(key);
    if (list) {
      list.push(track);
    } else {
      map.set(key, [track]);
    }
  }

  const groups: MusicGroup[] = [];
  for (const [key, groupTracks] of map.entries()) {
    const sorted = sortAudioTracks(groupTracks, config, locale);
    const totalSizeBytes = sorted.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
    const totalDurationMs = sorted.reduce((acc, item) => acc + (item.durationMs || 0), 0);
    const name =
      mode === 'folders' ? sorted[0]?.folderName || 'Music' : key;

    groups.push({
      id: key,
      name,
      subtitle: mode === 'folders' ? key : sorted[0]?.album || '',
      tracks: sorted,
      totalSizeBytes,
      totalDurationMs,
    });
  }

  const factor = config.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return groups.sort((a, b) => {
    let cmp = 0;
    if (config.field === 'size') cmp = a.totalSizeBytes - b.totalSizeBytes;
    else if (config.field === 'duration') cmp = a.totalDurationMs - b.totalDurationMs;
    else cmp = collator.compare(a.name, b.name);
    return cmp * factor;
  });
}
