import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOUBLE_BACK_EXIT_WINDOW_MS,
  computeHistorySyncPlan,
  resolveRootBackExit,
  resolveTopBackLayer,
} from './useBackGuard';

test('resolveTopBackLayer returns highest-priority active layer before exiting', () => {
  const closed: string[] = [];
  const layers = [
    { id: 'non-video-tab', active: false, onBack: () => closed.push('non-video-tab') },
    { id: 'folder-view', active: true, onBack: () => closed.push('folder-view') },
    { id: 'video-selection', active: false, onBack: () => closed.push('video-selection') },
    { id: 'video-player', active: true, onBack: () => closed.push('video-player') },
    { id: 'video-player-popover', active: true, onBack: () => closed.push('video-player-popover') },
    { id: 'video-player-submodal', active: false, onBack: () => closed.push('video-player-submodal') },
  ];

  const top = resolveTopBackLayer(layers);
  assert.equal(top?.id, 'video-player-popover');
  top?.onBack();
  assert.deepEqual(closed, ['video-player-popover']);
});

test('resolveTopBackLayer steps cleanly through Settings modal -> Settings sub-page -> Settings root -> Video root -> null', () => {
  const steps: string[] = [];
  const layers = [
    { id: 'non-video-tab', active: true, onBack: () => steps.push('non-video-tab') },
    { id: 'settings-subpage', active: true, onBack: () => steps.push('settings-subpage') },
    { id: 'settings-sheet', active: true, onBack: () => steps.push('settings-sheet') },
  ];

  // 1. Active overlay inside Settings sub-page closes first
  const first = resolveTopBackLayer(layers);
  assert.equal(first?.id, 'settings-sheet');
  first?.onBack();
  layers[2].active = false;

  // 2. Settings sub-page returns to Settings root
  const second = resolveTopBackLayer(layers);
  assert.equal(second?.id, 'settings-subpage');
  second?.onBack();
  layers[1].active = false;

  // 3. Settings root switches back to primary Video root tab
  const third = resolveTopBackLayer(layers);
  assert.equal(third?.id, 'non-video-tab');
  third?.onBack();
  layers[0].active = false;

  // 4. Root Video tab returns null -> triggers double-back exit flow
  assert.equal(resolveTopBackLayer(layers), null);
  assert.deepEqual(steps, ['settings-sheet', 'settings-subpage', 'non-video-tab']);
});

test('resolveRootBackExit arms 2000ms timer on first back and exits on second back within window', () => {
  assert.equal(DOUBLE_BACK_EXIT_WINDOW_MS, 2000);

  // First back gesture at root Video tab -> show exit prompt toast, do not exit yet
  const first = resolveRootBackExit(0, 10_000);
  assert.equal(first.shouldExit, false);
  assert.equal(first.nextLastRootBackAt, 10_000);

  // Second back gesture 1200ms later (<= 2000ms) -> cleanly exit app
  const second = resolveRootBackExit(first.nextLastRootBackAt, 11_200);
  assert.equal(second.shouldExit, true);
  assert.equal(second.nextLastRootBackAt, 0);

  // Second back gesture after 2000ms window expired -> re-arms toast instead of exiting
  const expired = resolveRootBackExit(first.nextLastRootBackAt, 12_500);
  assert.equal(expired.shouldExit, false);
  assert.equal(expired.nextLastRootBackAt, 12_500);
});

test('computeHistorySyncPlan maintains 1:1 depth without re-pushing during popstate or pending pops', () => {
  // Opening 2 layers pushes 2 entries
  assert.deepEqual(computeHistorySyncPlan(2, 0, 0), { action: 'push', count: 2 });

  // After browser popstate decrements pushedDepth 2 -> 1 and layer closes 2 -> 1, no push/pop occurs
  assert.deepEqual(computeHistorySyncPlan(1, 1, 0), { action: 'none', count: 0 });

  // Closing via UI button (target 0, pushed 1) pops 1 stale entry cleanly
  assert.deepEqual(computeHistorySyncPlan(0, 1, 0), { action: 'pop', count: 1 });

  // While synthetic pop is in-flight, wait for popstate before pushing
  assert.deepEqual(computeHistorySyncPlan(1, 0, 1), { action: 'none', count: 0 });
});
