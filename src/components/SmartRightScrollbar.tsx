import React, { useCallback, useEffect, useRef, useState } from 'react';

interface SmartRightScrollbarProps {
  /** Strictly false during splash animation or in Settings tab */
  enabled?: boolean;
  /** Changes when the scrollable view switches (e.g. folder change, sub-tab change, item count) */
  contentKey?: string | number;
  /** Reset scroll position to top when this key changes */
  resetKey?: string | number;
  /** Extra classes on the scrollable viewport */
  className?: string;
  /** Extra classes on the inner content container */
  innerClassName?: string;
  /** Bottom inset class for the visual scrollbar track (to clear fixed bottom bars) */
  trackBottomClass?: string;
  /** Test ID for the scrollbar track */
  scrollbarTestId?: string;
  children: React.ReactNode;
}

interface ScrollMetrics {
  visible: boolean;
  thumbHeightPct: number;
  thumbTopPct: number;
}

const HIDDEN_METRICS: ScrollMetrics = {
  visible: false,
  thumbHeightPct: 0,
  thumbTopPct: 0,
};

export const SmartRightScrollbar: React.FC<SmartRightScrollbarProps> = ({
  enabled = true,
  contentKey,
  resetKey,
  className = '',
  innerClassName = '',
  trackBottomClass = 'bottom-[72px]',
  scrollbarTestId = 'smart-right-scrollbar',
  children,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const contentWrapperRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<ScrollMetrics>(HIDDEN_METRICS);

  const recompute = useCallback(() => {
    if (!enabled) {
      setMetrics((prev) => (prev.visible ? HIDDEN_METRICS : prev));
      return;
    }

    const el = scrollContainerRef.current;
    if (!el) return;

    const { scrollHeight, clientHeight, scrollTop } = el;
    if (clientHeight <= 0 || scrollHeight <= clientHeight + 4) {
      setMetrics((prev) => (prev.visible ? HIDDEN_METRICS : prev));
      return;
    }

    const thumbHeightPct = Math.min(
      100,
      Math.max(12, (clientHeight / scrollHeight) * 100)
    );
    const maxScrollTop = Math.max(1, scrollHeight - clientHeight);
    const scrollProgress = Math.min(1, Math.max(0, scrollTop / maxScrollTop));
    const thumbTopPct = scrollProgress * (100 - thumbHeightPct);

    setMetrics((prev) => {
      if (
        prev.visible &&
        Math.abs(prev.thumbHeightPct - thumbHeightPct) < 0.05 &&
        Math.abs(prev.thumbTopPct - thumbTopPct) < 0.05
      ) {
        return prev;
      }
      return {
        visible: true,
        thumbHeightPct,
        thumbTopPct,
      };
    });
  }, [enabled]);

  useEffect(() => {
    if (resetKey === undefined) return;
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = 0;
    }
  }, [resetKey]);

  useEffect(() => {
    if (!enabled) {
      setMetrics(HIDDEN_METRICS);
      return;
    }

    const scrollEl = scrollContainerRef.current;
    const contentEl = contentWrapperRef.current;
    if (!scrollEl) return;

    let rafId = window.requestAnimationFrame(recompute);

    const scheduleRecompute = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(recompute);
    };

    const onScroll = () => {
      recompute();
    };

    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', scheduleRecompute, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleRecompute);
      resizeObserver.observe(scrollEl);
      if (contentEl) {
        resizeObserver.observe(contentEl);
      }
    }

    let mutationObserver: MutationObserver | null = null;
    if (contentEl && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(scheduleRecompute);
      mutationObserver.observe(contentEl, {
        childList: true,
        subtree: true,
      });
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      scrollEl.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', scheduleRecompute);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [enabled, contentKey, recompute]);

  return (
    <div className="relative flex-1 min-h-0 w-full overflow-hidden">
      <div
        ref={scrollContainerRef}
        className={`h-full w-full overflow-y-auto mada-scroll-container ${className}`}
      >
        <div ref={contentWrapperRef} className={innerClassName}>
          {children}
        </div>
      </div>

      {enabled && metrics.visible && (
        <div
          dir="ltr"
          aria-hidden="true"
          data-testid={scrollbarTestId}
          className={`pointer-events-none absolute right-1 top-2 ${trackBottomClass} w-1 z-20 rounded-full bg-transparent`}
        >
          <div
            data-testid={`${scrollbarTestId}-thumb`}
            className="absolute inset-x-0 bg-[#10B981]/80 rounded-full shadow-[0_0_8px_rgba(16,185,129,0.45)] transition-[height] duration-150"
            style={{
              height: `${metrics.thumbHeightPct}%`,
              top: `${metrics.thumbTopPct}%`,
            }}
          />
        </div>
      )}
    </div>
  );
};
