import assert from 'node:assert/strict';
import test from 'node:test';
import { MediaItem, PinnedFolderMap, ResumePlaybackState } from '../types/media';
import {
  buildCopyFolderTarget,
  computeSelectionDetails,
  copyMediaItemsToFolder,
  deleteMediaItemsById,
  moveMediaItemsToFolder,
  renameMediaFolder,
  renameMediaItem,
} from './fileManager';

const makeItem = (overrides: Partial<MediaItem> = {}): MediaItem => ({
  id: 'vid-1',
  title: 'Clip One',
  artist: 'Local',
  album: 'Camera',
  folderName: 'Camera',
  folderPath: '/DCIM/Camera',
  durationMs: 12000,
  sizeBytes: 4096000,
  dateAdded: 1700000100,
  uri: 'blob:http://localhost:3000/111',
  mimeType: 'video/webm',
  kind: 'video',
  ...overrides,
});

test('renameMediaFolder updates items, migrates pinnedMap color, and updates resumeState', () => {
  const items = [
    makeItem({ id: 'v1', folderName: 'Camera', folderPath: '/DCIM/Camera' }),
    makeItem({ id: 'v2', folderName: 'Movies', folderPath: '/Movies' }),
  ];
  const pinnedMap: PinnedFolderMap = { '/DCIM/Camera': 'emerald' };
  const resumeState: ResumePlaybackState = {
    mediaId: 'v1',
    title: 'Clip One',
    uri: 'blob:http://localhost:3000/111',
    folderPath: '/DCIM/Camera',
    positionSec: 4,
    durationSec: 12,
    playbackRate: 1,
    subtitlesEnabled: false,
    updatedAt: 1000,
  };

  const res = renameMediaFolder({
    items,
    pinnedMap,
    resumeState,
    oldFolderPath: '/DCIM/Camera',
    newName: 'Travel Reels',
  });

  assert.equal(res.nextFolderPath, '/DCIM/Travel Reels');
  assert.equal(res.items[0].folderName, 'Travel Reels');
  assert.equal(res.items[0].folderPath, '/DCIM/Travel Reels');
  assert.equal(res.items[1].folderPath, '/Movies');
  assert.equal(res.pinnedMap['/DCIM/Camera'], undefined);
  assert.equal(res.pinnedMap['/DCIM/Travel Reels'], 'emerald');
  assert.equal(res.resumeState?.folderPath, '/DCIM/Travel Reels');
});

test('renameMediaItem renames video title and matching resumeState title', () => {
  const items = [makeItem({ id: 'v1', title: 'Old Name' })];
  const resumeState: ResumePlaybackState = {
    mediaId: 'v1',
    title: 'Old Name',
    uri: 'blob:http://localhost:3000/111',
    folderPath: '/DCIM/Camera',
    positionSec: 2,
    durationSec: 12,
    playbackRate: 1,
    subtitlesEnabled: false,
    updatedAt: 1000,
  };

  const res = renameMediaItem({
    items,
    resumeState,
    itemId: 'v1',
    newTitle: 'Final Cut 4K',
  });

  assert.equal(res.items[0].title, 'Final Cut 4K');
  assert.equal(res.resumeState?.title, 'Final Cut 4K');
});

test('moveMediaItemsToFolder moves items to new folder and prunes emptied pinned folders', () => {
  const items = [
    makeItem({ id: 'v1', folderName: 'Inbox', folderPath: '/Inbox' }),
    makeItem({ id: 'v2', folderName: 'Other', folderPath: '/Other' }),
  ];
  const pinnedMap: PinnedFolderMap = { '/Inbox': 'cyan', '/Other': 'rose' };

  const res = moveMediaItemsToFolder({
    items,
    pinnedMap,
    resumeState: null,
    targetItemIds: new Set(['v1']),
    targetFolderName: 'Archive',
  });

  assert.equal(res.resolvedFolderPath, '/Archive');
  assert.equal(res.items[0].folderName, 'Archive');
  assert.equal(res.items[0].folderPath, '/Archive');
  assert.equal(res.pinnedMap['/Inbox'], undefined);
  assert.equal(res.pinnedMap['/Other'], 'rose');
});

test('copyMediaItemsToFolder creates unique copy IDs without mutating originals', () => {
  const original = makeItem({ id: 'v1', folderName: 'Camera', folderPath: '/Camera' });
  const target = buildCopyFolderTarget([original], new Set(['/Camera']), 'نسخة');
  assert.equal(target.folderName, 'Camera (نسخة)');
  assert.equal(target.folderPath, '/Camera (نسخة)');

  const res = copyMediaItemsToFolder({
    items: [original],
    sourceItems: [original],
    targetFolderName: target.folderName,
    targetFolderPath: target.folderPath,
    timestampMs: 1700000500000,
  });

  assert.equal(res.copiedCount, 1);
  assert.equal(res.items.length, 2);
  assert.notEqual(res.items[0].id, original.id);
  assert.ok(res.items[0].id.startsWith('copy-'));
  assert.equal(res.items[0].folderPath, '/Camera (نسخة)');
  assert.equal(res.items[1].folderPath, '/Camera');
});

test('deleteMediaItemsById deletes items, keeps shared blob URIs alive, and cleans pins/favorites/resume', () => {
  const v1 = makeItem({ id: 'v1', uri: 'blob:http://localhost/shared', folderPath: '/F1' });
  const v2 = makeItem({ id: 'copy-v1', uri: 'blob:http://localhost/shared', folderPath: '/F2' });
  const v3 = makeItem({ id: 'v3', uri: 'blob:http://localhost/unique', folderPath: '/F1' });

  const res = deleteMediaItemsById({
    items: [v1, v3, v2],
    pinnedMap: { '/F1': 'amber', '/F2': 'emerald' },
    favoriteIds: ['v1', 'copy-v1'],
    resumeState: {
      mediaId: 'v3',
      title: 'Clip One',
      uri: v3.uri,
      folderPath: '/F1',
      positionSec: 5,
      durationSec: 12,
      playbackRate: 1,
      subtitlesEnabled: false,
      updatedAt: 1000,
    },
    idsToDelete: new Set(['v1', 'v3']),
  });

  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].id, 'copy-v1');
  assert.deepEqual(res.orphanBlobUris, ['blob:http://localhost/unique']);
  assert.equal(res.pinnedMap['/F1'], undefined);
  assert.equal(res.pinnedMap['/F2'], 'emerald');
  assert.deepEqual(res.favoriteIds, ['copy-v1']);
  assert.equal(res.resumeState, null);
});

test('computeSelectionDetails aggregates count, total bytes, duration, and codecs', () => {
  const details = computeSelectionDetails(
    [
      makeItem({ id: 'a', sizeBytes: 1000, durationMs: 5000, mimeType: 'video/webm', folderPath: '/A' }),
      makeItem({ id: 'b', sizeBytes: 2500, durationMs: 7000, mimeType: 'video/mp4', folderPath: '/B' }),
    ],
    2
  );

  assert.equal(details.itemCount, 2);
  assert.equal(details.folderCount, 2);
  assert.equal(details.totalSizeBytes, 3500);
  assert.equal(details.totalDurationMs, 12000);
  assert.deepEqual(details.codecs, ['WEBM', 'MP4']);
  assert.deepEqual(details.folderPaths, ['/A', '/B']);
});
