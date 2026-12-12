import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHistorySyncPlan, resolveTopBackLayer } from './useBackGuard';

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

test('resolveTopBackLayer steps through exact hierarchy down to non-video-tab before null', () => {
  const layers = [
    { id: 'non-video-tab', active: true, onBack: () => {} },
    { id: 'folder-view', active: false, onBack: () => {} },
    { id: 'settings-sheet', active: true, onBack: () => {} },
  ];

  assert.equal(resolveTopBackLayer(layers)?.id, 'settings-sheet');
  layers[2].active = false;
  assert.equal(resolveTopBackLayer(layers)?.id, 'non-video-tab');
  layers[0].active = false;
  assert.equal(resolveTopBackLayer(layers), null);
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
