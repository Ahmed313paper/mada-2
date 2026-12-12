import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LONG_PRESS_MS,
  LONG_PRESS_POST_RELEASE_GAP_MS,
  LONG_PRESS_POST_TRIGGER_GRACE_MS,
  addItemToSelection,
  applyLongPressRelease,
  applyLongPressTrigger,
  createInitialLongPressGuard,
  isWithinPostTriggerGracePeriod,
  shouldCancelLongPressOnMove,
  shouldIgnoreCardTap,
  shouldIgnoreContextMenu,
  shouldSwallowPointerRelease,
} from './longPressSelection';

test('LONG_PRESS_MS is strictly 850ms and movement >10px cancels hold', () => {
  assert.equal(LONG_PRESS_MS, 850);
  assert.equal(LONG_PRESS_POST_TRIGGER_GRACE_MS, 450);
  assert.equal(LONG_PRESS_POST_RELEASE_GAP_MS, 150);

  assert.equal(shouldCancelLongPressOnMove(100, 100, 106, 106), false); // ~8.48px
  assert.equal(shouldCancelLongPressOnMove(100, 100, 111, 100), true); // 11px
});

test('holding 850ms+ through 2500ms locks release and swallows touchend/pointerup + synthetic click', () => {
  const initial = createInitialLongPressGuard();
  assert.equal(shouldIgnoreCardTap(initial, 500), false);

  // Triggered at t=850
  const locked = applyLongPressTrigger(850);
  assert.equal(locked.isLongPressLocked, true);
  assert.equal(locked.longPressTriggered, true);
  assert.equal(locked.triggeredAt, 850);

  // Native contextmenu arriving while held at 950ms must be ignored
  assert.equal(shouldIgnoreContextMenu(locked, 950), true);

  // Still holding at 2500ms, then finger lifts (touchend at 2500, pointerup at 2501)
  assert.equal(shouldSwallowPointerRelease(locked, 2500), true);
  const releasedAtTouchEnd = applyLongPressRelease(locked, 2500);
  // 1ms later pointerup also sees swallow=true within 150ms release window
  assert.equal(shouldSwallowPointerRelease(releasedAtTouchEnd, 2501), true);
  const releasedAtPointerUp = applyLongPressRelease(releasedAtTouchEnd, 2501);
  assert.equal(releasedAtPointerUp.releasedAt, 2500);

  // Synthetic click at 2530ms MUST be ignored
  assert.equal(shouldIgnoreCardTap(releasedAtPointerUp, 2530), true);

  // Rapid tap 100ms after release MUST be ignored (requires >=150ms gap)
  const clearedClickFlag = { ...releasedAtPointerUp, suppressNextClick: false };
  assert.equal(shouldIgnoreCardTap(clearedClickFlag, 2600), true);

  // Deliberate tap 200ms after release on another card IS allowed
  assert.equal(shouldIgnoreCardTap(clearedClickFlag, 2700), false);
});

test('450ms post-trigger grace period blocks premature backdrop/dismiss events', () => {
  const triggered = applyLongPressTrigger(1000);
  // Even if released quickly at 1050ms, dismiss within 450ms of 1000ms trigger is blocked
  const released = applyLongPressRelease(triggered, 1050);
  assert.equal(isWithinPostTriggerGracePeriod(released, 1200), true);
  assert.equal(isWithinPostTriggerGracePeriod(released, 1449), true);
  assert.equal(isWithinPostTriggerGracePeriod(released, 1450), false);
});

test('addItemToSelection never toggles off an already selected item on long press', () => {
  const step1 = addItemToSelection(null, [], 'folder-a', 'folder');
  assert.deepEqual(step1, { mode: 'folder', keys: ['folder-a'] });

  const step2 = addItemToSelection(step1.mode, step1.keys, 'folder-a', 'folder');
  assert.deepEqual(step2, { mode: 'folder', keys: ['folder-a'] });

  const step3 = addItemToSelection(step2.mode, step2.keys, 'folder-b', 'folder');
  assert.deepEqual(step3, { mode: 'folder', keys: ['folder-a', 'folder-b'] });
});
