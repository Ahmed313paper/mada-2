import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GESTURE_AXIS_LOCK_PX,
  GESTURE_LONG_PRESS_CANCEL_PX,
  HUD_AUTO_HIDE_MS,
  PLAYBACK_SPEED_PILLS,
  SLEEP_TIMER_OPTIONS,
  createVideoBookmark,
  cycleAspectMode,
  getResetPlaybackValues,
  isTouchInSystemEdgeDeadZone,
  removeVideoBookmark,
  resolveGestureAxisLock,
  resolveOppositeEdgeForTouchHalf,
  resolveSmartPreviousAction,
  sortVideoBookmarks,
  stepPrecisionSync,
} from './playerControls';
import { detectSubtitleDirection, parseSrtOrVtt } from './subtitleParser';

test('resolveSmartPreviousAction restarts when currentTime > 3s and switches item when <= 3s', () => {
  assert.equal(resolveSmartPreviousAction(3.1, true), 'restart');
  assert.equal(resolveSmartPreviousAction(15, false), 'restart');
  assert.equal(resolveSmartPreviousAction(3.0, true), 'previous_item');
  assert.equal(resolveSmartPreviousAction(0.5, true), 'previous_item');
  assert.equal(resolveSmartPreviousAction(1.2, false), 'restart');
});

test('stepPrecisionSync maintains exact 0.1s precision without float drift or -0', () => {
  let val = 0;
  val = stepPrecisionSync(val, 0.1, -10, 10);
  val = stepPrecisionSync(val, 0.1, -10, 10);
  val = stepPrecisionSync(val, 0.1, -10, 10);
  assert.equal(val, 0.3);

  val = stepPrecisionSync(val, -0.3, -10, 10);
  assert.equal(val, 0);
  assert.equal(Object.is(val, -0), false);

  // Clamp bounds for Web Audio DelayNode (0.0s to 2.0s)
  assert.equal(stepPrecisionSync(0, -0.1, 0, 2), 0);
  assert.equal(stepPrecisionSync(1.95, 0.1, 0, 2), 2);
});

test('detectSubtitleDirection distinguishes Arabic RTL cues from English LTR cues', () => {
  assert.equal(detectSubtitleDirection('مرحباً بكم في مشغل مَدى'), 'rtl');
  assert.equal(detectSubtitleDirection('Welcome to MADA Studio'), 'ltr');
  assert.equal(detectSubtitleDirection('مَدى • MADA Sync'), 'rtl');

  const cues = parseSrtOrVtt(
    '1\n00:00:01,000 --> 00:00:03,000\nأهلاً وسهلاً\n\n2\n00:00:04,000 --> 00:00:06,000\nEnglish line'
  );
  assert.equal(cues.length, 2);
  assert.equal(detectSubtitleDirection(cues[0].text), 'rtl');
  assert.equal(detectSubtitleDirection(cues[1].text), 'ltr');
});

test('PLAYBACK_SPEED_PILLS covers 0.5x through 3.0x', () => {
  assert.deepEqual([...PLAYBACK_SPEED_PILLS], [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0]);
});

test('cycleAspectMode rotates Fit -> Fill -> Crop -> Stretch -> Fit cleanly and HUD auto-hide is 3000ms', () => {
  assert.equal(HUD_AUTO_HIDE_MS, 3000);
  assert.equal(cycleAspectMode('fit'), 'fill');
  assert.equal(cycleAspectMode('fill'), 'crop');
  assert.equal(cycleAspectMode('crop'), 'stretch');
  assert.equal(cycleAspectMode('stretch'), 'fit');
});

test('SLEEP_TIMER_OPTIONS includes 45m, bookmark helpers sort/remove, and reset restores defaults', () => {
  assert.deepEqual([...SLEEP_TIMER_OPTIONS], [0, 15, 30, 45, 60]);
  const b1 = createVideoBookmark('vid-1', 42.34, 'Scene 2');
  const b2 = createVideoBookmark('vid-1', 12.18, 'Intro');
  const bOther = createVideoBookmark('vid-2', 5, 'Other');
  const sorted = sortVideoBookmarks([b1, bOther, b2], 'vid-1');
  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].label, 'Intro');
  assert.equal(sorted[1].timeSec, 42.3);
  assert.equal(removeVideoBookmark(sorted, b1.id).length, 1);

  const reset = getResetPlaybackValues();
  assert.equal(reset.playbackRate, 1);
  assert.equal(reset.zoomScale, 1);
  assert.equal(reset.aspectMode, 'fit');
  assert.equal(reset.subtitleOffsetSec, 0);
  assert.equal(reset.audioDelaySec, 0);
});

test('isTouchInSystemEdgeDeadZone guards top 44px / safeAreaTop+24 and bottom 28px', () => {
  assert.equal(isTouchInSystemEdgeDeadZone(30, 800, 0), true);
  assert.equal(isTouchInSystemEdgeDeadZone(44, 800, 0), true);
  assert.equal(isTouchInSystemEdgeDeadZone(45, 800, 0), false);
  // Notch safe-area top of 36px -> 36 + 24 = 60px top guard
  assert.equal(isTouchInSystemEdgeDeadZone(58, 800, 36), true);
  assert.equal(isTouchInSystemEdgeDeadZone(61, 800, 36), false);
  // Bottom 28px guard
  assert.equal(isTouchInSystemEdgeDeadZone(772, 800, 0), true);
  assert.equal(isTouchInSystemEdgeDeadZone(771, 800, 0), false);
});

test('resolveGestureAxisLock locks cleanly at 12px and opposite-edge placement clears finger', () => {
  assert.equal(GESTURE_LONG_PRESS_CANCEL_PX, 10);
  assert.equal(GESTURE_AXIS_LOCK_PX, 12);
  assert.equal(resolveGestureAxisLock(8, 6), null); // 10px < 12px
  assert.equal(resolveGestureAxisLock(13, 4), 'horizontal');
  assert.equal(resolveGestureAxisLock(-14, 10), 'horizontal');
  assert.equal(resolveGestureAxisLock(5, -13), 'vertical');
  assert.equal(resolveGestureAxisLock(9, 9), 'vertical'); // hypot ~12.7 >= 12, |dy| >= |dx|

  assert.equal(resolveOppositeEdgeForTouchHalf('right'), 'left');
  assert.equal(resolveOppositeEdgeForTouchHalf('left'), 'right');
});
