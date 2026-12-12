import {
  MediaItem,
  PinnedFolderMap,
  ResumePlaybackState,
} from '../types/media';

export function sanitizeFolderName(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function sanitizeItemTitle(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : null;
}

export function buildRenamedFolderPath(oldFolderPath: string, newFolderName: string): string {
  const segments = oldFolderPath.split('/').filter(Boolean);
  if (segments.length <= 1) {
    return `/${newFolderName}`;
  }
  segments[segments.length - 1] = newFolderName;
  return `/${segments.join('/')}`;
}

export function pruneEmptyPinnedFolders(
  items: MediaItem[],
  pinnedMap: PinnedFolderMap
): PinnedFolderMap {
  const activeVideoPaths = new Set(
    items.filter((m) => m.kind === 'video').map((m) => m.folderPath)
  );
  const next: PinnedFolderMap = {};
  for (const [folderPath, color] of Object.entries(pinnedMap)) {
    if (activeVideoPaths.has(folderPath)) {
      next[folderPath] = color;
    }
  }
  return next;
}

export function renameMediaFolder(params: {
  items: MediaItem[];
  pinnedMap: PinnedFolderMap;
  resumeState: ResumePlaybackState | null;
  oldFolderPath: string;
  newName: string;
}): {
  items: MediaItem[];
  pinnedMap: PinnedFolderMap;
  resumeState: ResumePlaybackState | null;
  nextFolderPath: string;
} {
  const cleanName = sanitizeFolderName(params.newName);
  if (!cleanName) {
    return {
      items: params.items,
      pinnedMap: params.pinnedMap,
      resumeState: params.resumeState,
      nextFolderPath: params.oldFolderPath,
    };
  }

  const nextFolderPath = buildRenamedFolderPath(params.oldFolderPath, cleanName);

  const nextItems = params.items.map((item) => {
    if (item.kind === 'video' && item.folderPath === params.oldFolderPath) {
      return {
        ...item,
        folderName: cleanName,
        folderPath: nextFolderPath,
        album: cleanName,
      };
    }
    return item;
  });

  const nextPinned = { ...params.pinnedMap };
  if (nextPinned[params.oldFolderPath] && nextFolderPath !== params.oldFolderPath) {
    const color = nextPinned[params.oldFolderPath];
    delete nextPinned[params.oldFolderPath];
    nextPinned[nextFolderPath] = color;
  }

  const nextResume =
    params.resumeState && params.resumeState.folderPath === params.oldFolderPath
      ? { ...params.resumeState, folderPath: nextFolderPath }
      : params.resumeState;

  return {
    items: nextItems,
    pinnedMap: nextPinned,
    resumeState: nextResume,
    nextFolderPath,
  };
}

export function renameMediaItem(params: {
  items: MediaItem[];
  resumeState: ResumePlaybackState | null;
  itemId: string;
  newTitle: string;
}): {
  items: MediaItem[];
  resumeState: ResumePlaybackState | null;
} {
  const cleanTitle = sanitizeItemTitle(params.newTitle);
  if (!cleanTitle) {
    return { items: params.items, resumeState: params.resumeState };
  }

  const nextItems = params.items.map((item) =>
    item.id === params.itemId ? { ...item, title: cleanTitle } : item
  );

  const nextResume =
    params.resumeState && params.resumeState.mediaId === params.itemId
      ? { ...params.resumeState, title: cleanTitle }
      : params.resumeState;

  return { items: nextItems, resumeState: nextResume };
}

export function moveMediaItemsToFolder(params: {
  items: MediaItem[];
  pinnedMap: PinnedFolderMap;
  resumeState: ResumePlaybackState | null;
  targetItemIds: Set<string>;
  targetFolderName: string;
  targetFolderPath?: string;
}): {
  items: MediaItem[];
  pinnedMap: PinnedFolderMap;
  resumeState: ResumePlaybackState | null;
  resolvedFolderPath: string;
} {
  const cleanName = sanitizeFolderName(params.targetFolderName);
  if (!cleanName) {
    return {
      items: params.items,
      pinnedMap: params.pinnedMap,
      resumeState: params.resumeState,
      resolvedFolderPath: params.targetFolderPath || '/Media',
    };
  }

  const resolvedPath = params.targetFolderPath || `/${cleanName}`;

  const nextItems = params.items.map((item) => {
    if (!params.targetItemIds.has(item.id)) return item;
    return {
      ...item,
      folderName: cleanName,
      folderPath: resolvedPath,
      album: cleanName,
    };
  });

  const nextPinned = pruneEmptyPinnedFolders(nextItems, params.pinnedMap);
  const nextResume =
    params.resumeState && params.targetItemIds.has(params.resumeState.mediaId)
      ? { ...params.resumeState, folderPath: resolvedPath }
      : params.resumeState;

  return {
    items: nextItems,
    pinnedMap: nextPinned,
    resumeState: nextResume,
    resolvedFolderPath: resolvedPath,
  };
}

export function buildCopyFolderTarget(
  sourceItems: MediaItem[],
  existingFolderPaths: Set<string>,
  suffixLabel: string
): { folderName: string; folderPath: string } {
  const baseName = sourceItems[0]?.folderName || 'Copied Videos';
  let candidateName = `${baseName} (${suffixLabel})`;
  let candidatePath = `/${candidateName}`;
  let counter = 2;
  while (existingFolderPaths.has(candidatePath)) {
    candidateName = `${baseName} (${suffixLabel} ${counter})`;
    candidatePath = `/${candidateName}`;
    counter += 1;
  }
  return { folderName: candidateName, folderPath: candidatePath };
}

export function copyMediaItemsToFolder(params: {
  items: MediaItem[];
  sourceItems: MediaItem[];
  targetFolderName: string;
  targetFolderPath: string;
  timestampMs?: number;
}): {
  items: MediaItem[];
  copiedCount: number;
} {
  if (params.sourceItems.length === 0) {
    return { items: params.items, copiedCount: 0 };
  }

  const cleanName = sanitizeFolderName(params.targetFolderName) || 'Copied';
  const nowMs = params.timestampMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  const clones: MediaItem[] = params.sourceItems.map((src, idx) => ({
    ...src,
    id: `copy-${nowMs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    folderName: cleanName,
    folderPath: params.targetFolderPath,
    album: cleanName,
    dateAdded: nowSec,
    isSample: false,
  }));

  return {
    items: [...clones, ...params.items],
    copiedCount: clones.length,
  };
}

export function deleteMediaItemsById(params: {
  items: MediaItem[];
  pinnedMap: PinnedFolderMap;
  favoriteIds: string[];
  resumeState: ResumePlaybackState | null;
  idsToDelete: Set<string>;
}): {
  items: MediaItem[];
  pinnedMap: PinnedFolderMap;
  favoriteIds: string[];
  resumeState: ResumePlaybackState | null;
  orphanBlobUris: string[];
  deletedUris: string[];
} {
  const remaining: MediaItem[] = [];
  const deletedItems: MediaItem[] = [];

  for (const item of params.items) {
    if (params.idsToDelete.has(item.id)) {
      deletedItems.push(item);
    } else {
      remaining.push(item);
    }
  }

  const stillReferencedUris = new Set(remaining.map((m) => m.uri));
  const orphanBlobUris: string[] = [];
  const deletedUris: string[] = [];

  for (const del of deletedItems) {
    deletedUris.push(del.uri);
    if (del.uri.startsWith('blob:') && !stillReferencedUris.has(del.uri)) {
      orphanBlobUris.push(del.uri);
    }
  }

  const nextPinned = pruneEmptyPinnedFolders(remaining, params.pinnedMap);
  const nextFavs = params.favoriteIds.filter((id) => !params.idsToDelete.has(id));
  const nextResume =
    params.resumeState && params.idsToDelete.has(params.resumeState.mediaId)
      ? null
      : params.resumeState;

  return {
    items: remaining,
    pinnedMap: nextPinned,
    favoriteIds: nextFavs,
    resumeState: nextResume,
    orphanBlobUris,
    deletedUris,
  };
}

export interface SelectionDetailsSummary {
  itemCount: number;
  folderCount: number;
  totalSizeBytes: number;
  totalDurationMs: number;
  title: string;
  folderPaths: string[];
  codecs: string[];
  latestDateAdded: number;
  singleUri?: string;
}

export function computeSelectionDetails(
  items: MediaItem[],
  folderCount = 1
): SelectionDetailsSummary {
  let totalSizeBytes = 0;
  let totalDurationMs = 0;
  let latestDateAdded = 0;
  const pathSet = new Set<string>();
  const codecSet = new Set<string>();

  for (const item of items) {
    totalSizeBytes += Math.max(0, item.sizeBytes || 0);
    totalDurationMs += Math.max(0, item.durationMs || 0);
    if ((item.dateAdded || 0) > latestDateAdded) {
      latestDateAdded = item.dateAdded || 0;
    }
    if (item.folderPath) pathSet.add(item.folderPath);
    if (item.mimeType) {
      const ext = item.mimeType.split('/')[1]?.toUpperCase() || item.mimeType;
      codecSet.add(ext);
    }
  }

  const title =
    items.length === 1
      ? items[0].title
      : folderCount === 1 && items[0]
        ? items[0].folderName
        : `${items.length}`;

  return {
    itemCount: items.length,
    folderCount,
    totalSizeBytes,
    totalDurationMs,
    title,
    folderPaths: Array.from(pathSet),
    codecs: Array.from(codecSet),
    latestDateAdded,
    singleUri: items.length === 1 ? items[0].uri : undefined,
  };
}
