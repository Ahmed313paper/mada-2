import React, { useEffect, useRef, useState } from 'react';

interface HeaderActionButtonProps {
  label: string;
  onClick: () => void;
  icon: React.ReactNode;
  active?: boolean;
  highlight?: boolean;
  testId?: string;
}

/**
 * Header action button with hybrid desktop hover + mobile long-press (450ms)
 * tooltip labels that never trigger accidental clicks on touch release.
 */
export const HeaderActionButton: React.FC<HeaderActionButtonProps> = ({
  label,
  onClick,
  icon,
  active = false,
  highlight = false,
  testId,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearTimers = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse') return;
    longPressTriggeredRef.current = false;
    clearTimers();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setShowTooltip(true);
      autoHideTimerRef.current = window.setTimeout(() => {
        setShowTooltip(false);
      }, 1800);
    }, 450);
  };

  const handlePointerUpOrCancel = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (longPressTriggeredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressTriggeredRef.current = false;
      return;
    }
    setShowTooltip(false);
    onClick();
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onContextMenu={(e) => e.preventDefault()}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-emerald-500 ${
          active
            ? 'bg-emerald-600 text-white shadow-sm'
            : highlight
              ? 'mada-elevated border-emerald-500/50 bg-emerald-500/12 shadow-[0_0_16px_rgba(16,185,129,0.28)] hover:border-emerald-400 text-[var(--mada-text)]'
              : 'mada-elevated hover:border-emerald-500/40 text-[var(--mada-text)]'
        }`}
      >
        {icon}
        <span className="hidden md:inline text-xs font-semibold whitespace-nowrap shrink-0">
          {label}
        </span>
      </button>

      {showTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-full mt-2 end-0 z-50 px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium whitespace-nowrap shadow-lg border border-white/10"
        >
          {label}
        </div>
      )}
    </div>
  );
};
