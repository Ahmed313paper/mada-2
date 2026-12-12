import React, { useEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
  alignCenter?: boolean;
}

/**
 * Renders single-line text that smoothly scrolls horizontally via CSS transform
 * only when its rendered width exceeds the available container width.
 */
export const MarqueeText: React.FC<MarqueeTextProps> = ({
  text,
  className = '',
  alignCenter = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const checkOverflow = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) return;
      setOverflows(measure.scrollWidth > container.clientWidth + 4);
    };

    checkOverflow();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(checkOverflow);
    if (containerRef.current) ro.observe(containerRef.current);
    if (measureRef.current) ro.observe(measureRef.current);
    return () => ro.disconnect();
  }, [text]);

  return (
    <div
      ref={containerRef}
      data-overflowing={overflows ? 'true' : 'false'}
      className={`relative w-full overflow-hidden whitespace-nowrap ${
        overflows
          ? '[mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)]'
          : ''
      } ${alignCenter && !overflows ? 'text-center' : ''}`}
    >
      {/* Hidden intrinsic width probe */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className={`invisible absolute top-0 start-0 whitespace-nowrap pointer-events-none ${className}`}
      >
        {text}
      </span>

      {overflows ? (
        <div className="animate-marquee animate-marquee-dir items-center">
          <span className={`shrink-0 pe-10 ${className}`}>{text}</span>
          <span aria-hidden="true" className={`shrink-0 pe-10 ${className}`}>
            {text}
          </span>
        </div>
      ) : (
        <span dir="auto" className={`block truncate ${className}`}>
          {text}
        </span>
      )}
    </div>
  );
};
