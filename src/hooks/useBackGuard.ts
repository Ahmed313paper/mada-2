import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';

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
  /** Called on first back press/gesture at the root Video screen to show the exit toast */
  onRootBackPrompt?: () => void;
  /** Window in ms for the second back gesture to trigger exitApp() (default 2000ms) */
  exitWindowMs?: number;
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

/**
 * Coordinates hardware/gesture Back navigation so open overlays/modals/players,
 * multi-select mode, Settings sub-pages, nested folder/playlist views, and
 * secondary root tabs step back deterministically before offering a clean
 * 2-second double-back exit to the Android home screen.
 */
export function useBackGuard(layers: BackGuardLayer[], options?: UseBackGuardOptions) {
  const layersRef = useRef(layers);
  layersRef.current = layers;

  const getCapacitorAppRef = useRef(options?.getCapacitorApp);
  getCapacitorAppRef.current = options?.getCapacitorApp;

  const onRootBackPromptRef = useRef(options?.onRootBackPrompt);
  onRootBackPromptRef.current = options?.onRootBackPrompt;

  const exitWindowMsRef = useRef(options?.exitWindowMs ?? DOUBLE_BACK_EXIT_WINDOW_MS);
  exitWindowMsRef.current = options?.exitWindowMs ?? DOUBLE_BACK_EXIT_WINDOW_MS;

  const activeIds = layers.filter((l) => l.active).map((l) => l.id);
  const activeCount = activeIds.length;
  const activeKey = activeIds.join('|');

  const pushedDepthRef = useRef(0);
  const targetDepthRef = useRef(activeCount);
  const pendingPopsRef = useRef(0);
  const lastRootBackAtRef = useRef(0);

  targetDepthRef.current = activeCount;

  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  const syncHistoryToTarget = () => {
    // On native Android/iOS Capacitor, @capacitor/app's backButton listener owns
    // the full back stack; pushing dummy browser history entries interferes with
    // WebView canGoBack() and can swallow root exit gestures.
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
      // A single window.history.go(-N) call dispatches exactly one popstate event.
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
      lastRootBackAtRef.current = 0;
    }
    syncHistoryToTarget();
  }, [activeKey, activeCount]);

  useEffect(() => {
    let disposed = false;

    const closeTopLayer = () => {
      const top = resolveTopBackLayer(layersRef.current);
      if (top) {
        lastRootBackAtRef.current = 0;
        top.onBack();
        return true;
      }
      return false;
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

      // Browser/PWABuilder already popped 1 history entry; decrement pushedDepth
      // BEFORE closing the layer so React re-render matches 1:1 without re-pushing.
      pushedDepthRef.current = Math.max(0, pushedDepthRef.current - 1);
      closeTopLayer();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const closed = closeTopLayer();
        if (closed) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    // Capacitor Android hardware/gesture backButton hook via @capacitor/app
    let capHandle: { remove?: () => Promise<void> } | null = null;

    const attachNativeBackListener = async () => {
      let capApp: CapacitorAppPluginLike | null = null;

      if (getCapacitorAppRef.current) {
        try {
          capApp = await getCapacitorAppRef.current();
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

      if (disposed || !capApp?.addListener) return;

      try {
        const handle = await capApp.addListener('backButton', () => {
          const handled = closeTopLayer();
          if (handled) return;

          const decision = resolveRootBackExit(
            lastRootBackAtRef.current,
            Date.now(),
            exitWindowMsRef.current
          );
          lastRootBackAtRef.current = decision.nextLastRootBackAt;

          if (decision.shouldExit) {
            if (typeof capApp?.exitApp === 'function') {
              void capApp.exitApp();
            }
          } else {
            onRootBackPromptRef.current?.();
          }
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

    void attachNativeBackListener();

    return () => {
      disposed = true;
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
      if (capHandle?.remove) {
        capHandle.remove().catch(() => undefined);
      }
    };
  }, [isNative]);
}
