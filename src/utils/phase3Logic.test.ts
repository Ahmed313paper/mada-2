import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLocalLibraryStats,
  detectDevicePlatform,
  parseMadaBackup,
  serializeMadaBackup,
} from './settingsBackup';
import { MediaItem } from '../types/media';

test('detectDevicePlatform classifies Android, iOS, and Desktop user agents accurately', () => {
  assert.equal(
    detectDevicePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36'),
    'Android'
  );
  assert.equal(
    detectDevicePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)'),
    'iOS'
  );
  assert.equal(
    detectDevicePlatform('Mozilla/5.0 (X11; Linux x86_64) Chrome/125.0.0.0'),
    'Desktop'
  );
});

test('computeLocalLibraryStats counts local videos and audios while excluding external streams', () => {
  const items: MediaItem[] = [
    {
      id: 'v1',
      title: 'Local Video',
      artist: 'A',
      album: 'B',
      folderName: 'Movies',
      folderPath: '/Movies',
      durationMs: 5000,
      sizeBytes: 2_000_000,
      dateAdded: 1,
      uri: '/v1.webm',
      mimeType: 'video/webm',
      kind: 'video',
    },
    {
      id: 'a1',
      title: 'Local Audio',
      artist: 'A',
      album: 'B',
      folderName: 'Music',
      folderPath: '/Music',
      durationMs: 1200,
      sizeBytes: 500_000,
      dateAdded: 2,
      uri: '/a1.wav',
      mimeType: 'audio/wav',
      kind: 'audio',
    },
    {
      id: 's1',
      title: 'Web Stream',
      artist: 'Stream',
      album: 'Web',
      folderName: 'Streams',
      folderPath: '/Streams',
      durationMs: 90000,
      sizeBytes: 1_000_000,
      dateAdded: 3,
      uri: 'https://example.com/live.mp4',
      mimeType: 'video/mp4',
      kind: 'video',
      isStream: true,
    },
  ];
  const stats = computeLocalLibraryStats(items);
  assert.equal(stats.totalFiles, 2);
  assert.equal(stats.videoCount, 1);
  assert.equal(stats.audioCount, 1);
  assert.equal(stats.totalBytes, 2_500_000);
});

test('serializeMadaBackup and parseMadaBackup roundtrip pinned folders, EQ, favorites, and gestures', () => {
  const raw = serializeMadaBackup({
    theme: 'dark',
    language: 'ar',
    pinnedFolders: { '/Movies/MIRVA': 'emerald' },
    sortConfig: { field: 'duration', direction: 'asc' },
    gestureSettings: {
      leftDragLowersVolume: true,
      longPressSpeed: 2.5,
      doubleTapSeekSec: 15,
      autoResumeEnabled: false,
      headsetPauseOnDisconnect: true,
      showHiddenAndNomedia: false,
    },
    favoriteIds: ['sample-aud-1'],
    dspState: {
      preset: 'deep_bass',
      bands: [7, 4, 0, 1, 2],
      bassBoostDb: 8,
      stereoPan: -0.3,
      preampDb: -1,
    },
    resumeState: {
      mediaId: 'sample-vid-1',
      title: 'Demo',
      uri: '/samples/mirva-cinema-reel.webm',
      folderPath: '/MIRVA Cinema',
      positionSec: 7.4,
      durationSec: 16,
      playbackRate: 1.5,
      subtitlesEnabled: true,
      updatedAt: 1700000000,
    },
  });

  const parsed = parseMadaBackup(raw);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.data?.theme, 'dark');
  assert.equal(parsed.data?.pinnedFolders['/Movies/MIRVA'], 'emerald');
  assert.equal(parsed.data?.gestureSettings.longPressSpeed, 2.5);
  assert.equal(parsed.data?.gestureSettings.autoResumeEnabled, false);
  assert.equal(parsed.data?.dspState.bassBoostDb, 8);
  assert.deepEqual(parsed.data?.favoriteIds, ['sample-aud-1']);
  assert.equal(parsed.data?.resumeState?.positionSec, 7.4);

  assert.equal(parseMadaBackup('').error, 'empty');
  assert.equal(parseMadaBackup('{bad').error, 'invalid_json');
  assert.equal(parseMadaBackup('{"schema":"other"}').error, 'invalid_schema');
});
