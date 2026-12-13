import { isNativeAndroidOrIOS, vibrateOnceNative } from '../native/mediaScanner';

export const HAPTIC_COOLDOWN_MS = 350;

let lastHapticAtMs = 0;

/**
 * Fires strictly ONE crisp 18ms haptic pulse ("تون") guarded by a 350ms atomic cooldown.
 * On native Capacitor Android/iOS, routes exclusively through MadaMediaStore.vibrateOnce()
 * and NEVER calls navigator.vibrate() so Chromium WebView cannot emit a secondary buzz.
 */
export function triggerSingleHaptic(nowMs: number = Date.now()): boolean {
  if (nowMs - lastHapticAtMs < HAPTIC_COOLDOWN_MS) {
    return false;
  }
  lastHapticAtMs = nowMs;

  if (isNativeAndroidOrIOS()) {
    void vibrateOnceNative();
    return true;
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(18);
    }
  } catch {
    // Ignore unsupported web vibration API
  }
  return true;
}

export function resetHapticCooldownForTest(): void {
  lastHapticAtMs = 0;
}
