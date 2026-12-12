export const LONG_PRESS_MS = 850;
export const LONG_PRESS_POST_TRIGGER_GRACE_MS = 450;
export const LONG_PRESS_POST_RELEASE_GAP_MS = 150;
export const LONG_PRESS_MOVE_THRESHOLD_PX = 10;

export interface LongPressGuardState {
  isLongPressLocked: boolean;
  longPressTriggered: boolean;
  suppressNextClick: boolean;
  triggeredAt: number;
  releasedAt: number;
}

export function createInitialLongPressGuard(): LongPressGuardState {
  return {
    isLongPressLocked: false,
    longPressTriggered: false,
    suppressNextClick: false,
    triggeredAt: 0,
    releasedAt: 0,
  };
}

export function shouldCancelLongPressOnMove(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  thresholdPx: number = LONG_PRESS_MOVE_THRESHOLD_PX
): boolean {
  return Math.hypot(currentX - startX, currentY - startY) > thresholdPx;
}

export function applyLongPressTrigger(now: number): LongPressGuardState {
  return {
    isLongPressLocked: true,
    longPressTriggered: true,
    suppressNextClick: true,
    triggeredAt: now,
    releasedAt: 0,
  };
}

export function shouldSwallowPointerRelease(
  state: LongPressGuardState,
  now: number
): boolean {
  if (state.isLongPressLocked || state.longPressTriggered) {
    return true;
  }
  return state.releasedAt > 0 && now - state.releasedAt < LONG_PRESS_POST_RELEASE_GAP_MS;
}

export function applyLongPressRelease(
  state: LongPressGuardState,
  now: number
): LongPressGuardState {
  const alreadyReleasedRecently =
    state.releasedAt > 0 && now - state.releasedAt < LONG_PRESS_POST_RELEASE_GAP_MS;

  return {
    isLongPressLocked: false,
    longPressTriggered: false,
    suppressNextClick: true,
    triggeredAt: state.triggeredAt,
    releasedAt: alreadyReleasedRecently ? state.releasedAt : now,
  };
}

export function isWithinPostTriggerGracePeriod(
  state: LongPressGuardState,
  now: number
): boolean {
  if (state.isLongPressLocked || state.longPressTriggered) {
    return true;
  }
  return state.triggeredAt > 0 && now - state.triggeredAt < LONG_PRESS_POST_TRIGGER_GRACE_MS;
}

export function shouldIgnoreCardTap(
  state: LongPressGuardState,
  now: number,
  options?: { isSameTriggeredItem?: boolean }
): boolean {
  if (state.isLongPressLocked || state.longPressTriggered || state.suppressNextClick) {
    return true;
  }
  if (state.releasedAt > 0 && now - state.releasedAt < LONG_PRESS_POST_RELEASE_GAP_MS) {
    return true;
  }
  if (
    options?.isSameTriggeredItem &&
    state.triggeredAt > 0 &&
    now - state.triggeredAt < LONG_PRESS_POST_TRIGGER_GRACE_MS
  ) {
    return true;
  }
  return false;
}

export function shouldIgnoreContextMenu(
  state: LongPressGuardState,
  now: number
): boolean {
  return (
    isWithinPostTriggerGracePeriod(state, now) ||
    (state.releasedAt > 0 && now - state.releasedAt < LONG_PRESS_POST_RELEASE_GAP_MS)
  );
}

export function addItemToSelection(
  currentMode: 'folder' | 'video' | null,
  currentKeys: string[],
  key: string,
  targetMode: 'folder' | 'video'
): { mode: 'folder' | 'video'; keys: string[] } {
  if (currentMode !== targetMode) {
    return { mode: targetMode, keys: [key] };
  }
  if (currentKeys.includes(key)) {
    return { mode: targetMode, keys: currentKeys };
  }
  return { mode: targetMode, keys: [...currentKeys, key] };
}
