import { AspectRatioMode } from '../types/media';

export const PLAYBACK_SPEED_PILLS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0] as const;

export const AUDIO_FADE_DURATION_SEC = 0.12;
export const SMART_PREV_RESTART_THRESHOLD_SEC = 3;
export const HUD_AUTO_HIDE_MS = 3000;
export const ASPECT_CYCLE_ORDER: readonly AspectRatioMode[] = ['fit', 'fill', 'crop', 'stretch'];
export const SLEEP_TIMER_OPTIONS = [0, 15, 30, 45, 60] as const;

export const PLAYER_TOP_DEADZONE_MIN_PX = 44;
export const PLAYER_BOTTOM_DEADZONE_PX = 28;
export const GESTURE_LONG_PRESS_CANCEL_PX = 10;
export const GESTURE_AXIS_LOCK_PX = 12;

export type GestureLockedAxis = 'horizontal' | 'vertical';

/**
 * Prevents Android system edge gestures (pulling down notification shade / bottom swipe)
 * from triggering in-player brightness/volume/seek gestures.
 */
export function isTouchInSystemEdgeDeadZone(
  clientY: number,
  viewportHeight: number,
  safeAreaTopPx: number = 0
): boolean {
  const safeTop = Number.isFinite(safeAreaTopPx) && safeAreaTopPx > 0 ? safeAreaTopPx : 0;
  const topThreshold = Math.max(PLAYER_TOP_DEADZONE_MIN_PX, safeTop + 24);
  if (clientY <= topThreshold) return true;
  if (viewportHeight > 0 && clientY >= viewportHeight - PLAYER_BOTTOM_DEADZONE_PX) return true;
  return false;
}

/**
 * Deterministic axis lock once pointer displacement reaches 12px.
 */
export function resolveGestureAxisLock(dx: number, dy: number): GestureLockedAxis | null {
  if (Math.hypot(dx, dy) < GESTURE_AXIS_LOCK_PX) {
    return null;
  }
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
}

/**
 * MX-style opposite-edge placement for vertical volume/brightness bars
 * so the user's finger never covers the indicator.
 */
export function resolveOppositeEdgeForTouchHalf(touchHalf: 'left' | 'right'): 'left' | 'right' {
  return touchHalf === 'right' ? 'left' : 'right';
}

export type SmartPreviousAction = 'restart' | 'previous_item';

export interface VideoBookmark {
  id: string;
  mediaId: string;
  timeSec: number;
  label: string;
  createdAt: number;
}

export function createVideoBookmark(
  mediaId: string,
  timeSec: number,
  label: string
): VideoBookmark {
  const safeTime = Math.max(0, Math.round(timeSec * 10) / 10);
  return {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mediaId,
    timeSec: safeTime,
    label: label.trim(),
    createdAt: Date.now(),
  };
}

export function sortVideoBookmarks(bookmarks: VideoBookmark[], mediaId: string): VideoBookmark[] {
  return bookmarks
    .filter((b) => b.mediaId === mediaId)
    .sort((a, b) => a.timeSec - b.timeSec);
}

export function removeVideoBookmark(bookmarks: VideoBookmark[], bookmarkId: string): VideoBookmark[] {
  return bookmarks.filter((b) => b.id !== bookmarkId);
}

export function getResetPlaybackValues() {
  return {
    playbackRate: 1,
    zoomScale: 1,
    panOffset: { x: 0, y: 0 },
    aspectMode: 'fit' as AspectRatioMode,
    subtitleOffsetSec: 0,
    audioDelaySec: 0,
  };
}

export function cycleAspectMode(current: AspectRatioMode): AspectRatioMode {
  const idx = ASPECT_CYCLE_ORDER.indexOf(current);
  if (idx < 0) return 'fit';
  return ASPECT_CYCLE_ORDER[(idx + 1) % ASPECT_CYCLE_ORDER.length];
}

/**
 * Smart Previous Button:
 * - If playback is past 3 seconds, restart the current file at 00:00.
 * - If at or under 3 seconds and a previous item exists in folder/playlist, jump to previous item.
 * - Otherwise restart at 00:00 cleanly.
 */
export function resolveSmartPreviousAction(
  currentTimeSec: number,
  hasPreviousItem: boolean
): SmartPreviousAction {
  if (Number.isFinite(currentTimeSec) && currentTimeSec > SMART_PREV_RESTART_THRESHOLD_SEC) {
    return 'restart';
  }
  return hasPreviousItem ? 'previous_item' : 'restart';
}

/**
 * Steps a timing offset (subtitle sync or audio delay) with crisp 0.1s rounding
 * and normalized zero (never -0.0).
 */
export function stepPrecisionSync(
  currentSec: number,
  deltaSec: number,
  minSec: number,
  maxSec: number
): number {
  const raw = currentSec + deltaSec;
  const clamped = Math.max(minSec, Math.min(maxSec, raw));
  const rounded = Math.round(clamped * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}
