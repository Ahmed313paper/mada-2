import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';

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
}

export interface HistorySyncPlan {
  action: 'push' | 'pop' | 'none';
  count: number;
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
 * Coordinates hardware/gesture Back navigation so open drawers, full-screen players,
 * modals, selection mode, nested folder/playlist views, and secondary tabs step back
 * deterministically without flicker loops before exiting the app.
 */
export function useBackGuard(layers: BackGuardLayer[], options?: UseBackGuardOptions) {
  const layersRef = useRef(layers);
  layersRef.current = layers;

  const getCapacitorAppRef = useRef(options?.getCapacitorApp);
  getCapacitorAppRef.current = options?.getCapacitorApp;

  const activeIds = layers.filter((l) => l.active).map((l) => l.id);
  const activeCount = activeIds.length;
  const activeKey = activeIds.join('|');

  const pushedDepthRef = useRef(0);
  const targetDepthRef = useRef(activeCount);
  const pendingPopsRef = useRef(0);

  targetDepthRef.current = activeCount;

  const syncHistoryToTarget = () => {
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
    syncHistoryToTarget();
  }, [activeKey, activeCount]);

  useEffect(() => {
    let disposed = false;

    const closeTopLayer = () => {
      const top = resolveTopBackLayer(layersRef.current);
      if (top) {
        top.onBack();
        return true;
      }
      return false;
    };

    const handlePopState = () => {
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

    // Capacitor Android hardware backButton hook via @capacitor/app (safe dynamic load)
    let capHandle: { remove?: () => Promise<void> } | null = null;

    const attachNativeBackListener = async () => {
      let capApp: CapacitorAppPluginLike | null = null;

      if (getCapacitorAppRef.current) {
        try {
          capApp = await getCapacitorAppRef.current();
        } catch {
          capApp = null;
        }
      } else if (Capacitor.isNativePlatform()) {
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
          if (!handled && capApp?.exitApp) {
            void capApp.exitApp();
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
  }, []);
}
