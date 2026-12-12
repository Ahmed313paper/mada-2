import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterValidMediaDuration,
  formatBytes,
  formatDuration,
  formatTimestampSec,
  groupVideosIntoFolders,
  resolveEmbedVideoUrl,
  sortFolders,
  sortVideos,
  validateStreamUrl,
  extractFolderFromRelativePath,
} from './mediaLogic';
import { MediaItem, PinnedFolderMap } from '../types/media';

const sampleItems: MediaItem[] = [
  {
    id: 'v1',
    title: 'Clip Alpha',
    artist: 'Unknown',
    album: 'Studio',
    folderName: 'Studio',
    folderPath: '/Movies/Studio',
    durationMs: 150, // 0.15s valid
    sizeBytes: 120000,
    dateAdded: 1700000100,
    uri: 'blob:v1',
    mimeType: 'video/mp4',
    kind: 'video',
  },
  {
    id: 'v2',
    title: 'Documentary Long',
    artist: 'MIRVA',
    album: 'Docs',
    folderName: 'Docs',
    folderPath: '/Movies/Docs',
    durationMs: 5422000, // 1h 30m 22s
    sizeBytes: 1500000000,
    dateAdded: 1700000500,
    uri: 'blob:v2',
    mimeType: 'video/mp4',
    kind: 'video',
  },
  {
    id: 'v3',
    title: 'Too Short Frame',
    artist: 'Unknown',
    album: 'Studio',
    folderName: 'Studio',
    folderPath: '/Movies/Studio',
    durationMs: 50, // < 100ms, should be filtered
    sizeBytes: 1000,
    dateAdded: 1700000900,
    uri: 'blob:v3',
    mimeType: 'video/mp4',
    kind: 'video',
  },
  {
    id: 'a1',
    title: 'Sound Cue',
    artist: 'MIRVA Audio',
    album: 'FX',
    folderName: 'FX',
    folderPath: '/Music/FX',
    durationMs: 3200,
    sizeBytes: 45000,
    dateAdded: 1700000300,
    uri: 'blob:a1',
    mimeType: 'audio/mpeg',
    kind: 'audio',
  },
];

test('filterValidMediaDuration captures 0.1s+ and excludes < 100ms', () => {
  const valid = filterValidMediaDuration(sampleItems);
  assert.equal(valid.length, 3);
  assert.ok(valid.some((v) => v.id === 'v1'));
  assert.ok(!valid.some((v) => v.id === 'v3'));
});

test('groupVideosIntoFolders groups only video items and aggregates size/duration/count', () => {
  const valid = filterValidMediaDuration(sampleItems);
  const folders = groupVideosIntoFolders(valid);
  assert.equal(folders.length, 2);
  const docs = folders.find((f) => f.folderName === 'Docs');
  assert.ok(docs);
  assert.equal(docs.videoCount, 1);
  assert.equal(docs.totalSizeBytes, 1500000000);
});

test('sortFolders prioritizes pinned folders regardless of sort direction', () => {
  const valid = filterValidMediaDuration(sampleItems);
  const folders = groupVideosIntoFolders(valid);
  const pinned: PinnedFolderMap = { '/Movies/Studio': 'amber' };

  const sortedDesc = sortFolders(folders, { field: 'size', direction: 'desc' }, pinned, 'en');
  assert.equal(sortedDesc[0].folderPath, '/Movies/Studio');
  assert.equal(sortedDesc[1].folderPath, '/Movies/Docs');

  const sortedAsc = sortFolders(folders, { field: 'size', direction: 'asc' }, pinned, 'en');
  assert.equal(sortedAsc[0].folderPath, '/Movies/Studio');
});

test('sortVideos sorts cleanly in both asc and desc directions', () => {
  const videos = sampleItems.filter((i) => i.kind === 'video');
  const byDurDesc = sortVideos(videos, { field: 'duration', direction: 'desc' }, 'en');
  assert.equal(byDurDesc[0].id, 'v2');
  const byDurAsc = sortVideos(videos, { field: 'duration', direction: 'asc' }, 'en');
  assert.equal(byDurAsc[0].id, 'v3');
});

test('duration and byte formatters handle sub-second and multi-hour values', () => {
  assert.equal(formatDuration(150), '00:00.2');
  assert.equal(formatDuration(5422000), '1:30:22');
  assert.equal(formatTimestampSec(862), '14:22');
  assert.equal(formatBytes(1024 * 1024 * 5, 'en'), '5.0 MB');
});

test('validateStreamUrl validates http/https and rejects malformed URLs', () => {
  assert.equal(validateStreamUrl('').valid, false);
  assert.equal(validateStreamUrl('ftp://example.com/a.mp4').valid, false);
  const ok = validateStreamUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4');
  assert.equal(ok.valid, true);
});

test('extractFolderFromRelativePath resolves parent folder cleanly', () => {
  const res = extractFolderFromRelativePath('Cinema/Trailers/teaser.mp4');
  assert.equal(res.folderName, 'Trailers');
  assert.equal(res.folderPath, '/Cinema/Trailers');
});

test('resolveEmbedVideoUrl converts web video URLs to embed iframes and leaves direct files as null', () => {
  assert.equal(resolveEmbedVideoUrl('https://cdn.example.com/movie.mp4'), null);
  assert.equal(resolveEmbedVideoUrl('https://cdn.example.com/live/stream.m3u8'), null);
  assert.equal(
    resolveEmbedVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1'
  );
  assert.equal(
    resolveEmbedVideoUrl('https://youtu.be/abc123XYZ'),
    'https://www.youtube-nocookie.com/embed/abc123XYZ?autoplay=1&playsinline=1'
  );
  assert.equal(
    resolveEmbedVideoUrl('https://vimeo.com/12345678'),
    'https://player.vimeo.com/video/12345678?autoplay=1'
  );
});
