import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACK_DEBOUNCE_MS,
  DOUBLE_BACK_EXIT_WINDOW_MS,
  NATIVE_BACK_EVENT,
  computeHistorySyncPlan,
  resolveRootBackExit,
  resolveTopBackLayer,
  shouldDebounceBackEvent,
} from './useBackGuard';

test('deterministic 8-level back priority stack unwinds from modals down to root exit', () => {
  assert.equal(NATIVE_BACK_EVENT, 'mada:nativeBack');

  const log: string[] = [];
  const state = {
    activeModal: true,
    videoPlayerOpen: true,
    audioPlayerOpen: true,
    multiSelectActive: true,
    settingsSubPageOpen: true,
    folderOpen: true,
    nonPrimaryTab: true,
  };

  const buildLayers = () => [
    // Level 7: Non-primary root tab
    {
      id: 'non-video-tab',
      active: state.nonPrimaryTab,
      onBack: () => {
        state.nonPrimaryTab = false;
        log.push('non-video-tab');
      },
    },
    // Level 6: Opened folder / playlist / artist
    {
      id: 'folder-view',
      active: state.folderOpen,
      onBack: () => {
        state.folderOpen = false;
        log.push('folder-view');
      },
    },
    // Level 5: Settings sub-page
    {
      id: 'settings-subpage',
      active: state.settingsSubPageOpen,
      onBack: () => {
        state.settingsSubPageOpen = false;
        log.push('settings-subpage');
      },
    },
    // Level 4: Multi-select mode
    {
      id: 'multi-select',
      active: state.multiSelectActive,
      onBack: () => {
        state.multiSelectActive = false;
        log.push('multi-select');
      },
    },
    // Level 3: Full-screen Audio Player / Music Studio
    {
      id: 'music-studio',
      active: state.audioPlayerOpen,
      onBack: () => {
        state.audioPlayerOpen = false;
        log.push('music-studio');
      },
    },
    // Level 2: Full-screen Video Player
    {
      id: 'video-player',
      active: state.videoPlayerOpen,
      onBack: () => {
        state.videoPlayerOpen = false;
        log.push('video-player');
      },
    },
    // Level 1: Active Modals / Drawers (highest priority)
    {
      id: 'active-modal',
      active: state.activeModal,
      onBack: () => {
        state.activeModal = false;
        log.push('active-modal');
      },
    },
  ];

  // Step through levels 1 -> 7
  for (let i = 0; i < 7; i++) {
    const top = resolveTopBackLayer(buildLayers());
    assert.ok(top, `expected active layer at step ${i + 1}`);
    top.onBack();
  }

  assert.deepEqual(log, [
    'active-modal',
    'video-player',
    'music-studio',
    'multi-select',
    'settings-subpage',
    'folder-view',
    'non-video-tab',
  ]);

  // Level 8: Root Video screen -> resolveTopBackLayer returns null -> double-swipe exit
  assert.equal(resolveTopBackLayer(buildLayers()), null);
  const firstSwipe = resolveRootBackExit(0, 50_000);
  assert.equal(firstSwipe.shouldExit, false);
  const secondSwipe = resolveRootBackExit(firstSwipe.nextLastRootBackAt, 51_100);
  assert.equal(secondSwipe.shouldExit, true);
});

test('shouldDebounceBackEvent deduplicates overlapping nativeBack + popstate within 150ms', () => {
  assert.equal(BACK_DEBOUNCE_MS, 150);
  assert.equal(shouldDebounceBackEvent(0, 1000), false);
  assert.equal(shouldDebounceBackEvent(1000, 1050), true);
  assert.equal(shouldDebounceBackEvent(1000, 1149), true);
  assert.equal(shouldDebounceBackEvent(1000, 1150), false);
  assert.equal(shouldDebounceBackEvent(1000, 1300), false);
});

test('resolveRootBackExit arms 2000ms timer on first back and exits on second back within window', () => {
  assert.equal(DOUBLE_BACK_EXIT_WINDOW_MS, 2000);

  const first = resolveRootBackExit(0, 10_000);
  assert.equal(first.shouldExit, false);
  assert.equal(first.nextLastRootBackAt, 10_000);

  const second = resolveRootBackExit(first.nextLastRootBackAt, 11_200);
  assert.equal(second.shouldExit, true);
  assert.equal(second.nextLastRootBackAt, 0);

  const expired = resolveRootBackExit(first.nextLastRootBackAt, 12_500);
  assert.equal(expired.shouldExit, false);
  assert.equal(expired.nextLastRootBackAt, 12_500);
});

test('computeHistorySyncPlan maintains 1:1 depth without re-pushing during popstate or pending pops', () => {
  assert.deepEqual(computeHistorySyncPlan(2, 0, 0), { action: 'push', count: 2 });
  assert.deepEqual(computeHistorySyncPlan(1, 1, 0), { action: 'none', count: 0 });
  assert.deepEqual(computeHistorySyncPlan(0, 1, 0), { action: 'pop', count: 1 });
  assert.deepEqual(computeHistorySyncPlan(1, 0, 1), { action: 'none', count: 0 });
});
