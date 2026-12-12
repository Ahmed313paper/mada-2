import React, { useCallback, useEffect, useRef, useState } from 'react';

interface SmartRightScrollbarProps {
  /** Strictly false during splash animation or in Settings tab */
  enabled?: boolean;
  /** Changes when the scrollable view switches (e.g. folder change, sub-tab change, item count) */
  contentKey?: string | number;
  /** Reset scroll position to top when this key changes */
  resetKey?: string | number;
  /** Extra top pixel offset below the measured container/header boundary */
  topOffset?: number;
  /** Extra classes on the scrollable viewport */
  className?: string;
  /** Extra classes on the inner content container */
  innerClassName?: string;
  /** Fallback bottom inset class (superseded by live measured trackBottomPx) */
  trackBottomClass?: string;
  /** Test ID for the scrollbar track */
  scrollbarTestId?: string;
  children: React.ReactNode;
}

interface ScrollMetrics {
  visible: boolean;
  thumbHeightPct: number;
  thumbTopPct: number;
  trackTopPx: number;
  trackBottomPx: number;
}

const HIDDEN_METRICS: ScrollMetrics = {
  visible: false,
  thumbHeightPct: 0,
  thumbTopPct: 0,
  trackTopPx: 6,
  trackBottomPx: 6,
};

const BOTTOM_BAR_SELECTORS = [
  'nav[aria-label="Primary Navigation"]',
  '[data-testid="mini-player-bar"]',
  '[data-testid="contextual-action-bar"]',
  '[data-testid="floating-resume-pill"]',
];

export const SmartRightScrollbar: React.FC<SmartRightScrollbarProps> = ({
  enabled = true,
  contentKey,
  resetKey,
  topOffset = 0,
  className = '',
  innerClassName = '',
  scrollbarTestId = 'smart-right-scrollbar',
  children,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const contentWrapperRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<ScrollMetrics>(HIDDEN_METRICS);

  const recompute = useCallback(() => {
    if (!enabled) {
      setMetrics((prev) => (prev.visible ? HIDDEN_METRICS : prev));
      return;
    }

    const wrapperEl = wrapperRef.current;
    const el = scrollContainerRef.current;
    if (!wrapperEl || !el) return;

    const { scrollHeight, clientHeight, scrollTop } = el;
    if (clientHeight <= 0 || scrollHeight <= clientHeight + 4) {
      setMetrics((prev) => (prev.visible ? HIDDEN_METRICS : prev));
      return;
    }

    const wrapperRect = wrapperEl.getBoundingClientRect();
    const scrollRect = el.getBoundingClientRect();

    // Measure sticky/fixed top header barrier above the list
    let headerBottom = scrollRect.top;
    if (typeof document !== 'undefined') {
      const topHeader = document.querySelector('header');
      if (topHeader) {
        const hRect = topHeader.getBoundingClientRect();
        if (hRect.height > 0 && hRect.bottom > headerBottom) {
          headerBottom = hRect.bottom;
        }
      }
    }

    // Measure visible fixed bottom barriers (Bottom Nav, MiniPlayerBar, Selection Dock, Resume Pill)
    let bottomBarTop = scrollRect.bottom;
    if (typeof document !== 'undefined') {
      for (const selector of BOTTOM_BAR_SELECTORS) {
        const node = document.querySelector(selector);
        if (!node) continue;
        const bRect = node.getBoundingClientRect();
        if (bRect.height > 0 && bRect.top > scrollRect.top && bRect.top < bottomBarTop) {
          bottomBarTop = bRect.top;
        }
      }
    }

    const clampedTopViewport = Math.max(scrollRect.top, headerBottom) + 6 + topOffset;
    const clampedBottomViewport = Math.min(scrollRect.bottom, bottomBarTop) - 6;

    const trackTopPx = Math.max(6, Math.round(clampedTopViewport - wrapperRect.top));
    const trackBottomPx = Math.max(6, Math.round(wrapperRect.bottom - clampedBottomViewport));

    const availableTrackHeight = wrapperRect.height - trackTopPx - trackBottomPx;
    if (availableTrackHeight < 24) {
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
        Math.abs(prev.thumbTopPct - thumbTopPct) < 0.05 &&
        prev.trackTopPx === trackTopPx &&
        prev.trackBottomPx === trackBottomPx
      ) {
        return prev;
      }
      return {
        visible: true,
        thumbHeightPct,
        thumbTopPct,
        trackTopPx,
        trackBottomPx,
      };
    });
  }, [enabled, topOffset]);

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

    const wrapperEl = wrapperRef.current;
    const scrollEl = scrollContainerRef.current;
    const contentEl = contentWrapperRef.current;
    if (!wrapperEl || !scrollEl) return;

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
      resizeObserver.observe(wrapperEl);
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
    <div ref={wrapperRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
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
          className="pointer-events-none absolute right-1 w-1 z-20 rounded-full bg-transparent"
          style={{
            top: `${metrics.trackTopPx}px`,
            bottom: `${metrics.trackBottomPx}px`,
          }}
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
