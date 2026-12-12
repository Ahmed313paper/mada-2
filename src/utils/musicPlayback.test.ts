import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMusicPlayQueue,
  cycleRepeatMode,
  isDspModified,
  resolveAudioRowTapAction,
  resolveNextTrackInQueue,
  resolvePrevTrackInQueue,
} from './musicPlayback';
import { DEFAULT_AUDIO_DSP_STATE } from './audioWavTrimmer';

test('resolveAudioRowTapAction implements 1st tap -> mini-player, 2nd tap -> Now Playing, and selection toggle', () => {
  assert.equal(resolveAudioRowTapAction(undefined, 'a1', false), 'play-in-mini');
  assert.equal(resolveAudioRowTapAction('a2', 'a1', false), 'play-in-mini');
  assert.equal(resolveAudioRowTapAction('a1', 'a1', false), 'open-now-playing');
  assert.equal(resolveAudioRowTapAction('a1', 'a1', true), 'toggle-select');
});

test('buildMusicPlayQueue preserves order or shuffles with startTrackId pinned first', () => {
  const tracks = [{ id: 't1' }, { id: 't2' }, { id: 't3' }, { id: 't4' }];
  assert.deepEqual(buildMusicPlayQueue(tracks, 't2', false), ['t1', 't2', 't3', 't4']);

  const shuffled = buildMusicPlayQueue(tracks, 't3', true, () => 0.1);
  assert.equal(shuffled[0], 't3');
  assert.equal(shuffled.length, 4);
  assert.deepEqual([...shuffled].sort(), ['t1', 't2', 't3', 't4']);
});

test('resolveNextTrackInQueue and resolvePrevTrackInQueue handle off/all/one repeat modes and 3s threshold', () => {
  const q = ['t1', 't2', 't3'];

  assert.deepEqual(resolveNextTrackInQueue(q, 't1', 'off'), {
    nextId: 't2',
    restartCurrent: false,
  });
  assert.deepEqual(resolveNextTrackInQueue(q, 't3', 'off'), {
    nextId: null,
    restartCurrent: false,
  });
  assert.deepEqual(resolveNextTrackInQueue(q, 't3', 'all'), {
    nextId: 't1',
    restartCurrent: false,
  });
  assert.deepEqual(resolveNextTrackInQueue(q, 't2', 'one'), {
    nextId: 't2',
    restartCurrent: true,
  });

  // Smart prev (>3s restarts, <=3s steps back)
  assert.deepEqual(resolvePrevTrackInQueue(q, 't2', 5.2, 'off'), {
    prevId: 't2',
    restartCurrent: true,
  });
  assert.deepEqual(resolvePrevTrackInQueue(q, 't2', 1.2, 'off'), {
    prevId: 't1',
    restartCurrent: false,
  });
  assert.deepEqual(resolvePrevTrackInQueue(q, 't1', 0.5, 'all'), {
    prevId: 't3',
    restartCurrent: false,
  });
});

test('cycleRepeatMode rotates off -> all -> one -> off', () => {
  assert.equal(cycleRepeatMode('off'), 'all');
  assert.equal(cycleRepeatMode('all'), 'one');
  assert.equal(cycleRepeatMode('one'), 'off');
});

test('isDspModified flags modified EQ, speed, or A-B loop accurately', () => {
  assert.equal(isDspModified(DEFAULT_AUDIO_DSP_STATE, 1, null, null), false);
  assert.equal(
    isDspModified({ ...DEFAULT_AUDIO_DSP_STATE, preset: 'deep_bass' }, 1, null, null),
    true
  );
  assert.equal(isDspModified(DEFAULT_AUDIO_DSP_STATE, 1.25, null, null), true);
  assert.equal(isDspModified(DEFAULT_AUDIO_DSP_STATE, 1, 2.5, null), true);
});
