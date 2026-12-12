import assert from 'node:assert/strict';
import test from 'node:test';
import { MediaItem } from '../types/media';
import {
  addVideosToPlaylist,
  createVideoPlaylist,
  filterVisibleMediaItems,
  isHiddenOrNomediaFolder,
  isMediaItemNew,
  listAllScannedFolders,
  removeVideoFromPlaylist,
  renameVideoPlaylist,
  reorderPlaylistVideo,
  resolvePlaylistVideos,
} from './libraryFilters';

const makeItem = (overrides: Partial<MediaItem> = {}): MediaItem => ({
  id: 'v1',
  title: 'Clip 1',
  artist: 'Local',
  album: 'Camera',
  folderName: 'Camera',
  folderPath: '/DCIM/Camera',
  durationMs: 15000,
  sizeBytes: 2048000,
  dateAdded: 1700000000,
  uri: 'blob:http://localhost/1',
  mimeType: 'video/webm',
  kind: 'video',
  ...overrides,
});

test('isMediaItemNew marks items within 72 hours as new and older ones as false', () => {
  const nowMs = 1_700_000_000_000;
  const nowSec = Math.floor(nowMs / 1000);
  assert.equal(isMediaItemNew(nowSec - 3600, nowMs), true);
  assert.equal(isMediaItemNew(nowSec - 71 * 3600, nowMs), true);
  assert.equal(isMediaItemNew(nowSec - 73 * 3600, nowMs), false);
});

test('filterVisibleMediaItems respects user-hidden folders and .nomedia toggle', () => {
  const normal = makeItem({ id: 'v1', folderName: 'Movies', folderPath: '/Movies' });
  const hiddenByUser = makeItem({ id: 'v2', folderName: 'Temp', folderPath: '/Temp' });
  const dotFolder = makeItem({ id: 'v3', folderName: '.Private', folderPath: '/Movies/.Private' });
  const nomediaFlag = makeItem({ id: 'v4', folderName: 'Cache', folderPath: '/Cache', hasNomedia: true });

  assert.equal(isHiddenOrNomediaFolder(dotFolder), true);
  assert.equal(isHiddenOrNomediaFolder(nomediaFlag), true);

  const defaultVisible = filterVisibleMediaItems([normal, hiddenByUser, dotFolder, nomediaFlag], ['/Temp'], false);
  assert.deepEqual(defaultVisible.map((i) => i.id), ['v1']);

  const withNomediaShown = filterVisibleMediaItems([normal, hiddenByUser, dotFolder, nomediaFlag], ['/Temp'], true);
  assert.deepEqual(withNomediaShown.map((i) => i.id), ['v1', 'v3', 'v4']);

  const folderSummaries = listAllScannedFolders([normal, hiddenByUser, dotFolder], ['/Temp']);
  assert.equal(folderSummaries.length, 3);
  assert.equal(folderSummaries.find((f) => f.folderPath === '/Temp')?.isHiddenByUser, true);
  assert.equal(folderSummaries.find((f) => f.folderPath === '/Movies/.Private')?.isNomediaOrDot, true);
});

test('VideoPlaylist CRUD: create, add unique videos, reorder, rename, remove, and resolve items', () => {
  const v1 = makeItem({ id: 'v1', title: 'Part 1' });
  const v2 = makeItem({ id: 'v2', title: 'Part 2' });
  const v3 = makeItem({ id: 'v3', title: 'Part 3' });

  const pl = createVideoPlaylist('Series', ['v1'], 1000);
  let list = [pl];

  list = addVideosToPlaylist(list, pl.id, ['v1', 'v2', 'v3'], 2000);
  assert.deepEqual(list[0].videoIds, ['v1', 'v2', 'v3']);

  list = reorderPlaylistVideo(list, pl.id, 0, 2, 3000);
  assert.deepEqual(list[0].videoIds, ['v2', 'v3', 'v1']);

  list = renameVideoPlaylist(list, pl.id, 'My Watchlist', 4000);
  assert.equal(list[0].name, 'My Watchlist');

  const resolved = resolvePlaylistVideos(list[0], [v1, v2, v3]);
  assert.deepEqual(resolved.map((v) => v.title), ['Part 2', 'Part 3', 'Part 1']);

  list = removeVideoFromPlaylist(list, pl.id, 'v3', 5000);
  assert.deepEqual(list[0].videoIds, ['v2', 'v1']);
});
