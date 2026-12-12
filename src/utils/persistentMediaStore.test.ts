import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPersistentPatchToRecord,
  buildPersistentMediaRecord,
  buildPlaylistIdsMap,
  hydrateLibrarySnapshot,
  MADA_MEDIA_DB_NAME,
  MADA_MEDIA_STORE_NAME,
  refreshSavedResumeUris,
} from './persistentMediaStore';
import { MediaItem, ResumePlaybackState, VideoPlaylist } from '../types/media';

const sampleVideo: MediaItem = {
  id: 'local-1001',
  title: 'Test Clip',
  artist: 'Local Device',
  album: 'Camera',
  folderName: 'Camera',
  folderPath: '/Camera',
  durationMs: 12500,
  sizeBytes: 204800,
  dateAdded: 1700000000,
  uri: 'blob:http://localhost:3000/old-dead-url',
  mimeType: 'video/mp4',
  kind: 'video',
};

test('persistentMediaStore constants and record serialization keep required metadata + blob', () => {
  assert.equal(MADA_MEDIA_DB_NAME, 'MadaLocalMediaDB');
  assert.equal(MADA_MEDIA_STORE_NAME, 'media_files');

  const fakeBlob = new Blob(['video-bytes'], { type: 'video/mp4' });
  const record = buildPersistentMediaRecord({
    item: sampleVideo,
    blob: fakeBlob,
    lastPosition: 4.5,
    pinnedColor: 'emerald',
    playlistIds: ['pl-1'],
  });

  assert.equal(record.id, 'local-1001');
  assert.equal(record.title, 'Test Clip');
  assert.equal(record.folderName, 'Camera');
  assert.equal(record.duration, 12500);
  assert.equal(record.size, 204800);
  assert.equal(record.type, 'video');
  assert.equal(record.lastPosition, 4.5);
  assert.equal(record.pinnedColor, 'emerald');
  assert.deepEqual(record.playlistIds, ['pl-1']);
  assert.equal(record.blob, fakeBlob);
});

test('hydrateLibrarySnapshot regenerates fresh blob URLs and restores progress & pins', () => {
  const fakeBlob = new Blob(['video-bytes'], { type: 'video/mp4' });
  const record = buildPersistentMediaRecord({
    item: sampleVideo,
    blob: fakeBlob,
    lastPosition: 6.2,
    pinnedColor: 'cyan',
    playlistIds: ['pl-a'],
  });

  const snapshot = hydrateLibrarySnapshot([record], () => 'blob:http://localhost:3000/fresh-url-1');
  assert.equal(snapshot.items.length, 1);
  assert.equal(snapshot.items[0].uri, 'blob:http://localhost:3000/fresh-url-1');
  assert.equal(snapshot.restoredPositions['local-1001'], 6.2);
  assert.equal(snapshot.restoredPins['/Camera'], 'cyan');
  assert.deepEqual(snapshot.restoredPlaylistLinks['pl-a'], ['local-1001']);
});

test('applyPersistentPatchToRecord and refreshSavedResumeUris update metadata and replace dead blob URIs', () => {
  const fakeBlob = new Blob(['video-bytes'], { type: 'video/mp4' });
  const base = buildPersistentMediaRecord({
    item: sampleVideo,
    blob: fakeBlob,
    lastPosition: 3,
  });

  const patched = applyPersistentPatchToRecord(base, {
    title: 'Renamed Clip',
    folderName: 'Favorites',
    folderPath: '/Favorites',
    lastPosition: 9.4,
  });

  assert.equal(patched.title, 'Renamed Clip');
  assert.equal(patched.folderName, 'Favorites');
  assert.equal(patched.lastPosition, 9.4);

  const hydrated = hydrateLibrarySnapshot([patched], () => 'blob:http://localhost:3000/rehydrated');
  const staleResume: ResumePlaybackState = {
    mediaId: 'local-1001',
    title: 'Renamed Clip',
    uri: 'blob:http://localhost:3000/dead-old-url',
    folderPath: '/Favorites',
    positionSec: 9.4,
    durationSec: 12.5,
    playbackRate: 1,
    subtitlesEnabled: false,
    updatedAt: 1700000100,
  };

  const refreshed = refreshSavedResumeUris(
    hydrated.items,
    staleResume,
    { 'local-1001': staleResume },
    hydrated.restoredPositions
  );

  assert.equal(refreshed.resumeState?.uri, 'blob:http://localhost:3000/rehydrated');
  assert.equal(refreshed.perFileResumeMap['local-1001'].uri, 'blob:http://localhost:3000/rehydrated');
});

test('buildPlaylistIdsMap maps video IDs to their playlists', () => {
  const playlists: VideoPlaylist[] = [
    { id: 'p1', name: 'A', videoIds: ['v1', 'v2'], createdAt: 1, updatedAt: 1 },
    { id: 'p2', name: 'B', videoIds: ['v2', 'v3'], createdAt: 1, updatedAt: 1 },
  ];
  const map = buildPlaylistIdsMap(playlists);
  assert.deepEqual(map.get('v1'), ['p1']);
  assert.deepEqual(map.get('v2'), ['p1', 'p2']);
  assert.deepEqual(map.get('v3'), ['p2']);
});
