import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRASH_RETENTION_MS,
  computeTrashStats,
  createTrashedMediaItem,
  formatTrashRemainingTime,
  isItemTrashed,
  partitionExpiredTrashItems,
} from './trashStorage';
import { MediaItem } from '../types/media';

const sampleVideo: MediaItem = {
  id: 'video-42',
  title: 'Demo Clip',
  artist: 'Unknown',
  album: 'Camera',
  folderName: 'Camera',
  folderPath: '/storage/emulated/0/DCIM/Camera',
  filePath: '/storage/emulated/0/DCIM/Camera/demo.mp4',
  durationMs: 95_000,
  sizeBytes: 210 * 1024 * 1024,
  dateAdded: 1700000000,
  uri: 'file:///storage/emulated/0/DCIM/Camera/demo.mp4',
  thumbnailUri: 'file:///cache/mada_thumbs/vid_42.jpg',
  mimeType: 'video/mp4',
  kind: 'video',
};

test('createTrashedMediaItem sets exact 24h expiration window and preserves metadata', () => {
  const now = 1_700_000_000_000;
  const entry = createTrashedMediaItem(
    sampleVideo,
    {
      moved: true,
      mode: 'staged',
      originalPath: sampleVideo.filePath,
      trashPath: '/Android/data/com.mirva.mada/files/mada_trash/video-42_demo.mp4',
      uri: 'file:///Android/data/com.mirva.mada/files/mada_trash/video-42_demo.mp4',
    },
    now
  );

  assert.equal(entry.id, 'video-42');
  assert.equal(entry.trashedAt, now);
  assert.equal(entry.expiresAt, now + TRASH_RETENTION_MS);
  assert.equal(entry.expiresAt - entry.trashedAt, 86_400_000);
  assert.equal(entry.size, sampleVideo.sizeBytes);
  assert.equal(entry.duration, sampleVideo.durationMs);
  assert.equal(entry.thumbnail, sampleVideo.thumbnailUri);
  assert.equal(entry.originalPath, sampleVideo.filePath);
});

test('partitionExpiredTrashItems separates expired 24h items from active items', () => {
  const base = 1_700_000_000_000;
  const oldEntry = createTrashedMediaItem(sampleVideo, undefined, base - TRASH_RETENTION_MS - 1000);
  const freshEntry = createTrashedMediaItem(
    { ...sampleVideo, id: 'video-43', filePath: '/DCIM/fresh.mp4' },
    undefined,
    base - 60_000
  );

  const { active, expired } = partitionExpiredTrashItems([oldEntry, freshEntry], base);
  assert.equal(active.length, 1);
  assert.equal(active[0].id, 'video-43');
  assert.equal(expired.length, 1);
  assert.equal(expired[0].id, 'video-42');
});

test('isItemTrashed matches by id or originalPath and computeTrashStats totals bytes', () => {
  const entry = createTrashedMediaItem(sampleVideo, undefined, 1000);
  assert.equal(isItemTrashed({ id: 'video-42' }, [entry]), true);
  assert.equal(
    isItemTrashed({ id: 'other-id', filePath: sampleVideo.filePath }, [entry]),
    true
  );
  assert.equal(isItemTrashed({ id: 'other-id', filePath: '/other.mp4' }, [entry]), false);

  const stats = computeTrashStats([entry, { ...entry, id: 'video-44' }]);
  assert.equal(stats.count, 2);
  assert.equal(stats.totalBytes, sampleVideo.sizeBytes * 2);
});

test('formatTrashRemainingTime renders clean Arabic and English countdowns', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    formatTrashRemainingTime(now + 23 * 3600 * 1000 - 10_000, 'ar', now),
    'متبقي 23 ساعة'
  );
  assert.equal(
    formatTrashRemainingTime(now + 23 * 3600 * 1000 - 10_000, 'en', now),
    '23h remaining'
  );
  assert.equal(
    formatTrashRemainingTime(now + 45 * 60 * 1000, 'en', now),
    '45m remaining'
  );
});
