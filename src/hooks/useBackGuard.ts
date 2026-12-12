import { useCallback, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';

export const NATIVE_BACK_EVENT = 'mada:nativeBack';
export const BACK_DEBOUNCE_MS = 150;
export const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;

export interface BackGuardLayer {
  id: string;
  active: boolean;
  onBack: () => void;
}

export interface CapacitorAppPluginLike {
  addListener?: (
    ev: 'backButton',
    cb: () => void
  ) => Promise<{ remove?: () => Promise<void> }>;
  exitApp?: () => Promise<void> | void;
}

export interface UseBackGuardOptions {
  getCapacitorApp?: () => Promise<CapacitorAppPluginLike | null>;
  /** Called on first back gesture at the root Video screen to show exit toast */
  onRootBackPrompt?: () => void;
  /** Called on second back gesture within exitWindowMs at root Video screen */
  onRootExit?: () => Promise<void> | void;
  /** Window in ms for the second back gesture to trigger exit (default 2000ms) */
  exitWindowMs?: number;
  /** Debounce guard in ms preventing duplicate execution if nativeBack + popstate both fire */
  debounceMs?: number;
}

export interface HistorySyncPlan {
  action: 'push' | 'pop' | 'none';
  count: number;
}

export interface RootBackExitDecision {
  shouldExit: boolean;
  nextLastRootBackAt: number;
}

/**
 * Pure helper returning true when a duplicate back event arrives inside the 150ms debounce window.
 */
export function shouldDebounceBackEvent(
  lastHandledAt: number,
  now: number,
  debounceMs: number = BACK_DEBOUNCE_MS
): boolean {
  return lastHandledAt > 0 && now >= lastHandledAt && now - lastHandledAt < debounceMs;
}

/**
 * Pure helper returning the top-most active layer to dismiss on Back navigation.
 */
export function resolveTopBackLayer(layers: BackGuardLayer[]): BackGuardLayer | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    if (layers[i].active) {
      return layers[i];
    }
  }
  return null;
}

/**
 * Pure helper computing double-back exit confirmation at the root Video screen.
 * First back press arms a 2000ms timer and returns shouldExit=false;
 * second back press within 2000ms returns shouldExit=true.
 */
export function resolveRootBackExit(
  lastRootBackAt: number,
  now: number,
  windowMs: number = DOUBLE_BACK_EXIT_WINDOW_MS
): RootBackExitDecision {
  if (lastRootBackAt > 0 && now >= lastRootBackAt && now - lastRootBackAt <= windowMs) {
    return {
      shouldExit: true,
      nextLastRootBackAt: 0,
    };
  }
  return {
    shouldExit: false,
    nextLastRootBackAt: now,
  };
}

/**
 * Pure helper computing whether browser history needs to push or pop guard entries
 * to stay 1:1 with the active layer depth without re-pushing inside popstate.
 */
export function computeHistorySyncPlan(
  targetDepth: number,
  pushedDepth: number,
  pendingPops: number
): HistorySyncPlan {
  if (pendingPops > 0) {
    return { action: 'none', count: 0 };
  }
  if (targetDepth > pushedDepth) {
    return { action: 'push', count: targetDepth - pushedDepth };
  }
  if (targetDepth < pushedDepth) {
    return { action: 'pop', count: pushedDepth - targetDepth };
  }
  return { action: 'none', count: 0 };
}

interface LatestBackState {
  layers: BackGuardLayer[];
  getCapacitorApp?: () => Promise<CapacitorAppPluginLike | null>;
  onRootBackPrompt?: () => void;
  onRootExit?: () => Promise<void> | void;
  exitWindowMs: number;
  debounceMs: number;
}

/**
 * Dual-layer stale-closure-free Back Navigation State Machine.
 * - Listens directly to native Android `mada:nativeBack` dispatched by MainActivity's
 *   `OnBackPressedCallback`, with `@capacitor/app` backButton and web `popstate`/`Escape`
 *   fallbacks protected by a 150ms debounce guard.
 * - Always reads current React state from `latestBackStateRef` (updated synchronously
 *   every render) without re-attaching listeners.
 */
export function useBackGuard(layers: BackGuardLayer[], options?: UseBackGuardOptions) {
  const latestBackStateRef = useRef<LatestBackState>({
    layers,
    getCapacitorApp: options?.getCapacitorApp,
    onRootBackPrompt: options?.onRootBackPrompt,
    onRootExit: options?.onRootExit,
    exitWindowMs: options?.exitWindowMs ?? DOUBLE_BACK_EXIT_WINDOW_MS,
    debounceMs: options?.debounceMs ?? BACK_DEBOUNCE_MS,
  });

  // Synchronously refresh latest state on every render (zero stale closures)
  latestBackStateRef.current = {
    layers,
    getCapacitorApp: options?.getCapacitorApp,
    onRootBackPrompt: options?.onRootBackPrompt,
    onRootExit: options?.onRootExit,
    exitWindowMs: options?.exitWindowMs ?? DOUBLE_BACK_EXIT_WINDOW_MS,
    debounceMs: options?.debounceMs ?? BACK_DEBOUNCE_MS,
  };

  const activeIds = layers.filter((l) => l.active).map((l) => l.id);
  const activeCount = activeIds.length;
  const activeKey = activeIds.join('|');

  const pushedDepthRef = useRef(0);
  const targetDepthRef = useRef(activeCount);
  const pendingPopsRef = useRef(0);
  const rootExitArmedAtRef = useRef(0);
  const lastHandledBackAtRef = useRef(0);
  const capAppRef = useRef<CapacitorAppPluginLike | null>(null);

  targetDepthRef.current = activeCount;

  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  const syncHistoryToTarget = () => {
    // On native Android/iOS Capacitor, MainActivity's OnBackPressedCallback owns
    // the full back stack; avoid pushing browser history entries that interfere with WebView.
    if (isNative) return;

    const plan = computeHistorySyncPlan(
      targetDepthRef.current,
      pushedDepthRef.current,
      pendingPopsRef.current
    );

    if (plan.action === 'push') {
      for (let i = 0; i < plan.count; i++) {
        pushedDepthRef.current += 1;
        try {
          window.history.pushState(
            { madaGuardDepth: pushedDepthRef.current },
            ''
          );
        } catch {
          // Ignore sandboxed history restrictions
        }
      }
    } else if (plan.action === 'pop') {
      pendingPopsRef.current += 1;
      pushedDepthRef.current = Math.max(0, pushedDepthRef.current - plan.count);
      try {
        window.history.go(-plan.count);
      } catch {
        pendingPopsRef.current = Math.max(0, pendingPopsRef.current - 1);
      }
    }
  };

  useEffect(() => {
    targetDepthRef.current = activeCount;
    if (activeCount > 0) {
      rootExitArmedAtRef.current = 0;
    }
    syncHistoryToTarget();
  }, [activeKey, activeCount]);

  const handleNavigateBack = useCallback(
    (opts?: { fromSystemEvent?: boolean; allowRootExit?: boolean }): boolean => {
      const state = latestBackStateRef.current;
      const now = Date.now();

      if (
        opts?.fromSystemEvent &&
        shouldDebounceBackEvent(lastHandledBackAtRef.current, now, state.debounceMs)
      ) {
        return true;
      }
      if (opts?.fromSystemEvent) {
        lastHandledBackAtRef.current = now;
      }

      const top = resolveTopBackLayer(state.layers);
      if (top) {
        rootExitArmedAtRef.current = 0;
        top.onBack();
        return true;
      }

      if (opts?.allowRootExit === false) {
        return false;
      }

      const decision = resolveRootBackExit(
        rootExitArmedAtRef.current,
        now,
        state.exitWindowMs
      );
      rootExitArmedAtRef.current = decision.nextLastRootBackAt;

      if (decision.shouldExit) {
        if (state.onRootExit) {
          void state.onRootExit();
        } else if (typeof capAppRef.current?.exitApp === 'function') {
          void capAppRef.current.exitApp();
        }
      } else {
        state.onRootBackPrompt?.();
      }

      return true;
    },
    []
  );

  useEffect(() => {
    let disposed = false;

    const handleNativeBackEvent = () => {
      handleNavigateBack({ fromSystemEvent: true, allowRootExit: true });
    };

    const handlePopState = () => {
      if (isNative) return;

      if (pendingPopsRef.current > 0) {
        pendingPopsRef.current -= 1;
        if (pendingPopsRef.current === 0) {
          syncHistoryToTarget();
        }
        return;
      }

      pushedDepthRef.current = Math.max(0, pushedDepthRef.current - 1);
      handleNavigateBack({ fromSystemEvent: true, allowRootExit: false });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const closed = handleNavigateBack({ fromSystemEvent: false, allowRootExit: false });
        if (closed) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener(NATIVE_BACK_EVENT, handleNativeBackEvent);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    // Fallback Capacitor App backButton listener (deduplicated via 150ms debounce)
    let capHandle: { remove?: () => Promise<void> } | null = null;

    const attachFallbackCapBackListener = async () => {
      let capApp: CapacitorAppPluginLike | null = null;
      const getter = latestBackStateRef.current.getCapacitorApp;

      if (getter) {
        try {
          capApp = await getter();
        } catch {
          capApp = null;
        }
      } else if (isNative) {
        try {
          const mod = await import('@capacitor/app');
          capApp = mod.App as unknown as CapacitorAppPluginLike;
        } catch {
          capApp = null;
        }
      }

      if (!capApp) {
        capApp =
          (
            window as unknown as {
              Capacitor?: {
                Plugins?: {
                  App?: CapacitorAppPluginLike;
                };
              };
            }
          ).Capacitor?.Plugins?.App ?? null;
      }

      if (disposed) return;
      capAppRef.current = capApp;

      if (!capApp?.addListener) return;

      try {
        const handle = await capApp.addListener('backButton', () => {
          handleNavigateBack({ fromSystemEvent: true, allowRootExit: true });
        });
        if (disposed) {
          await handle.remove?.();
        } else {
          capHandle = handle;
        }
      } catch {
        // Ignore when running outside native container
      }
    };

    void attachFallbackCapBackListener();

    return () => {
      disposed = true;
      window.removeEventListener(NATIVE_BACK_EVENT, handleNativeBackEvent);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
      if (capHandle?.remove) {
        capHandle.remove().catch(() => undefined);
      }
    };
  }, [isNative, handleNavigateBack]);

  return { handleNavigateBack };
}
