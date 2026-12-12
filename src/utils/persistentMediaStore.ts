import {
  MediaItem,
  MediaKind,
  PinAccentColor,
  PinnedFolderMap,
  ResumePlaybackState,
  VideoPlaylist,
} from '../types/media';

export const MADA_MEDIA_DB_NAME = 'MadaLocalMediaDB';
export const MADA_MEDIA_DB_VERSION = 1;
export const MADA_MEDIA_STORE_NAME = 'media_files';

export interface PersistentMediaRecord {
  id: string;
  title: string;
  artist: string;
  album: string;
  folderName: string;
  folderPath: string;
  duration: number;
  durationMs: number;
  size: number;
  type: MediaKind;
  mimeType: string;
  dateAdded: number;
  lastPosition: number;
  pinnedColor: PinAccentColor | null;
  playlistIds: string[];
  posterGradient?: string;
  thumbnailUri?: string;
  artworkUri?: string;
  defaultLrc?: string;
  defaultSrt?: string;
  blob: Blob;
}

export type PersistentMediaPatch = Partial<
  Pick<
    PersistentMediaRecord,
    | 'title'
    | 'artist'
    | 'album'
    | 'folderName'
    | 'folderPath'
    | 'lastPosition'
    | 'pinnedColor'
    | 'playlistIds'
  >
>;

export interface SaveMediaEntry {
  item: MediaItem;
  blob: Blob;
  lastPosition?: number;
  pinnedColor?: PinAccentColor | null;
  playlistIds?: string[];
}

export function buildPersistentMediaRecord(entry: SaveMediaEntry): PersistentMediaRecord {
  const { item } = entry;
  return {
    id: item.id,
    title: item.title,
    artist: item.artist || 'Local Device',
    album: item.album || item.folderName,
    folderName: item.folderName,
    folderPath: item.folderPath,
    duration: item.durationMs,
    durationMs: item.durationMs,
    size: item.sizeBytes,
    type: item.kind,
    mimeType: item.mimeType,
    dateAdded: item.dateAdded,
    lastPosition: Math.max(0, entry.lastPosition ?? 0),
    pinnedColor: entry.pinnedColor ?? null,
    playlistIds: Array.isArray(entry.playlistIds) ? [...entry.playlistIds] : [],
    posterGradient: item.posterGradient,
    thumbnailUri: item.thumbnailUri,
    artworkUri: item.artworkUri,
    defaultLrc: item.defaultLrc,
    defaultSrt: item.defaultSrt,
    blob: entry.blob,
  };
}

export function hydrateMediaItemFromRecord(
  record: PersistentMediaRecord,
  runtimeUri: string
): MediaItem {
  const durationMs = Number(record.durationMs ?? record.duration) || 0;
  return {
    id: record.id,
    title: record.title,
    artist: record.artist || 'Local Device',
    album: record.album || record.folderName,
    folderName: record.folderName,
    folderPath: record.folderPath,
    durationMs,
    sizeBytes: Number(record.size) || 0,
    dateAdded: Number(record.dateAdded) || Math.floor(Date.now() / 1000),
    uri: runtimeUri,
    mimeType: record.mimeType || (record.type === 'audio' ? 'audio/mpeg' : 'video/mp4'),
    kind: record.type,
    isStream: false,
    isSample: false,
    posterGradient: record.posterGradient || 'from-emerald-950 via-zinc-900 to-zinc-950',
    thumbnailUri: record.thumbnailUri,
    artworkUri: record.artworkUri,
    defaultLrc: record.defaultLrc,
    defaultSrt: record.defaultSrt,
  };
}

export function applyPersistentPatchToRecord(
  record: PersistentMediaRecord,
  patch: PersistentMediaPatch
): PersistentMediaRecord {
  return {
    ...record,
    ...patch,
    lastPosition:
      patch.lastPosition !== undefined
        ? Math.max(0, patch.lastPosition)
        : record.lastPosition,
    playlistIds:
      patch.playlistIds !== undefined ? [...patch.playlistIds] : record.playlistIds,
  };
}

export interface HydratedLibrarySnapshot {
  items: MediaItem[];
  restoredPositions: Record<string, number>;
  restoredPins: PinnedFolderMap;
  restoredPlaylistLinks: Record<string, string[]>;
}

export function hydrateLibrarySnapshot(
  records: PersistentMediaRecord[],
  createUrl: (blob: Blob) => string
): HydratedLibrarySnapshot {
  const items: MediaItem[] = [];
  const restoredPositions: Record<string, number> = {};
  const restoredPins: PinnedFolderMap = {};
  const restoredPlaylistLinks: Record<string, string[]> = {};

  for (const record of records) {
    if (!record || !record.id || !record.blob) continue;
    const runtimeUri = createUrl(record.blob);
    const item = hydrateMediaItemFromRecord(record, runtimeUri);
    items.push(item);

    if (Number.isFinite(record.lastPosition) && record.lastPosition > 0) {
      restoredPositions[record.id] = record.lastPosition;
    }
    if (record.pinnedColor && record.folderPath) {
      restoredPins[record.folderPath] = record.pinnedColor;
    }
    if (Array.isArray(record.playlistIds) && record.playlistIds.length > 0) {
      for (const plId of record.playlistIds) {
        if (!restoredPlaylistLinks[plId]) restoredPlaylistLinks[plId] = [];
        if (!restoredPlaylistLinks[plId].includes(record.id)) {
          restoredPlaylistLinks[plId].push(record.id);
        }
      }
    }
  }

  return {
    items,
    restoredPositions,
    restoredPins,
    restoredPlaylistLinks,
  };
}

export function refreshSavedResumeUris(
  items: MediaItem[],
  resumeState: ResumePlaybackState | null,
  perFileResumeMap: Record<string, ResumePlaybackState>,
  restoredPositions: Record<string, number>
): {
  resumeState: ResumePlaybackState | null;
  perFileResumeMap: Record<string, ResumePlaybackState>;
} {
  const itemById = new Map(items.map((m) => [m.id, m]));
  let nextResume = resumeState;

  if (nextResume && itemById.has(nextResume.mediaId)) {
    const fresh = itemById.get(nextResume.mediaId)!;
    if (nextResume.uri !== fresh.uri) {
      nextResume = { ...nextResume, uri: fresh.uri };
    }
  }

  const nextPerFile: Record<string, ResumePlaybackState> = { ...perFileResumeMap };
  for (const [id, entry] of Object.entries(nextPerFile)) {
    const fresh = itemById.get(id);
    if (fresh && entry.uri !== fresh.uri) {
      nextPerFile[id] = { ...entry, uri: fresh.uri };
    }
  }

  for (const [id, posSec] of Object.entries(restoredPositions)) {
    const fresh = itemById.get(id);
    if (!fresh) continue;
    if (!nextPerFile[id]) {
      nextPerFile[id] = {
        mediaId: fresh.id,
        title: fresh.title,
        uri: fresh.uri,
        folderPath: fresh.folderPath,
        positionSec: posSec,
        durationSec: Math.max(1, fresh.durationMs / 1000),
        playbackRate: 1,
        subtitlesEnabled: false,
        updatedAt: Date.now(),
        isStream: false,
        mimeType: fresh.mimeType,
      };
    }
  }

  return {
    resumeState: nextResume,
    perFileResumeMap: nextPerFile,
  };
}

function getIndexedDbFactory(): IDBFactory | null {
  if (typeof globalThis === 'undefined') return null;
  const idb = (globalThis as unknown as { indexedDB?: IDBFactory }).indexedDB;
  return idb ?? null;
}

export function openMadaMediaDb(): Promise<IDBDatabase | null> {
  const factory = getIndexedDbFactory();
  if (!factory) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const request = factory.open(MADA_MEDIA_DB_NAME, MADA_MEDIA_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MADA_MEDIA_STORE_NAME)) {
          db.createObjectStore(MADA_MEDIA_STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function ensureMaterializedBlob(blob: Blob): Promise<Blob> {
  try {
    const buffer = await blob.arrayBuffer();
    return new Blob([buffer], { type: blob.type || 'application/octet-stream' });
  } catch {
    return blob;
  }
}

export async function saveMediaFilesToStore(entries: SaveMediaEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const db = await openMadaMediaDb();
  if (!db) return;

  const records = entries.map(buildPersistentMediaRecord);

  const writeBatch = (batch: PersistentMediaRecord[]) =>
    new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(MADA_MEDIA_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MADA_MEDIA_STORE_NAME);
        for (const rec of batch) {
          store.put(rec);
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });

  const ok = await writeBatch(records);
  if (!ok) {
    // Fallback for WebViews where File handles from pickers cannot be structured-cloned directly
    const clonedRecords = await Promise.all(
      records.map(async (rec) => ({
        ...rec,
        blob: await ensureMaterializedBlob(rec.blob),
      }))
    );
    await writeBatch(clonedRecords);
  }
  db.close();
}

export async function loadAllMediaFromStore(): Promise<HydratedLibrarySnapshot> {
  const db = await openMadaMediaDb();
  if (!db) {
    return {
      items: [],
      restoredPositions: {},
      restoredPins: {},
      restoredPlaylistLinks: {},
    };
  }

  const records = await new Promise<PersistentMediaRecord[]>((resolve) => {
    try {
      const tx = db.transaction(MADA_MEDIA_STORE_NAME, 'readonly');
      const store = tx.objectStore(MADA_MEDIA_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as PersistentMediaRecord[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });

  db.close();
  return hydrateLibrarySnapshot(records, (blob) => URL.createObjectURL(blob));
}

export async function deleteMediaFromStore(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openMadaMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MADA_MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MADA_MEDIA_STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  db.close();
}

export async function updateMediaRecordsInStore(
  updates: Array<{ id: string; patch: PersistentMediaPatch }>
): Promise<void> {
  if (updates.length === 0) return;
  const db = await openMadaMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MADA_MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MADA_MEDIA_STORE_NAME);

      for (const { id, patch } of updates) {
        const getReq = store.get(id);
        getReq.onsuccess = () => {
          const existing = getReq.result as PersistentMediaRecord | undefined;
          if (!existing) return;
          store.put(applyPersistentPatchToRecord(existing, patch));
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  db.close();
}

export async function duplicateMediaInStore(
  copies: Array<{ sourceId: string; newItem: MediaItem }>
): Promise<void> {
  if (copies.length === 0) return;
  const db = await openMadaMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MADA_MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MADA_MEDIA_STORE_NAME);

      for (const { sourceId, newItem } of copies) {
        const getReq = store.get(sourceId);
        getReq.onsuccess = () => {
          const existing = getReq.result as PersistentMediaRecord | undefined;
          if (!existing) return;
          store.put(
            buildPersistentMediaRecord({
              item: newItem,
              blob: existing.blob,
              lastPosition: 0,
              pinnedColor: null,
              playlistIds: [],
            })
          );
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  db.close();
}

export function buildPlaylistIdsMap(playlists: VideoPlaylist[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const pl of playlists) {
    for (const vidId of pl.videoIds) {
      const list = map.get(vidId);
      if (list) {
        if (!list.includes(pl.id)) list.push(pl.id);
      } else {
        map.set(vidId, [pl.id]);
      }
    }
  }
  return map;
}
