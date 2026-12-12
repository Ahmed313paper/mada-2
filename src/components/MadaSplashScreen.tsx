import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';

interface MadaSplashScreenProps {
  visible: boolean;
  onDismiss: () => void;
}

interface BurstParticle {
  id: string;
  size: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color: '#FFFFFF' | '#6EE7B7';
}

const BURST_PARTICLES: BurstParticle[] = [
  { id: 'p1', size: 6, startX: 64, startY: 96, endX: 112, endY: 74, color: '#FFFFFF' },
  { id: 'p2', size: 5, startX: 72, startY: 142, endX: 124, endY: 168, color: '#6EE7B7' },
  { id: 'p3', size: 7, startX: 88, startY: 108, endX: 146, endY: 88, color: '#6EE7B7' },
  { id: 'p4', size: 4, startX: 94, startY: 132, endX: 158, endY: 154, color: '#FFFFFF' },
  { id: 'p5', size: 5, startX: 60, startY: 82, endX: 96, endY: 56, color: '#6EE7B7' },
  { id: 'p6', size: 5, startX: 62, startY: 156, endX: 104, endY: 184, color: '#FFFFFF' },
  { id: 'p7', size: 6, startX: 112, startY: 116, endX: 176, endY: 98, color: '#FFFFFF' },
  { id: 'p8', size: 4, startX: 118, startY: 126, endX: 186, endY: 142, color: '#6EE7B7' },
  { id: 'p9', size: 5, startX: 78, startY: 120, endX: 138, endY: 120, color: '#FFFFFF' },
];

const HERO_SQUARES = [
  { id: 'sq1', x: 152, y: 111, size: 18, fill: '#FFFFFF', delayScale: 0 },
  { id: 'sq2', x: 178, y: 113, size: 14, fill: '#6EE7B7', delayScale: 1 },
  { id: 'sq3', x: 200, y: 115, size: 10, fill: '#FFFFFF', delayScale: 2 },
] as const;

export const MadaSplashScreen: React.FC<MadaSplashScreenProps> = ({
  visible,
  onDismiss,
}) => {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setFadingOut(false);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdEndMs = prefersReduced ? 600 : 1500;
    const fadeDurationMs = 250;

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, holdEndMs);

    const dismissTimer = window.setTimeout(() => {
      onDismiss();
    }, holdEndMs + fadeDurationMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [visible, onDismiss]);

  if (!visible) return null;

  return (
    <div
      data-testid="mada-splash"
      data-phase={fadingOut ? 'fading' : 'playing'}
      onClick={onDismiss}
      aria-label="MADA Launch Animation"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#059669] cursor-pointer transition-opacity duration-[250ms] ease-out ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
        <svg
          viewBox="0 0 240 240"
          className="w-full h-full overflow-visible"
          role="img"
          aria-label="مَدى — MADA"
        >
          {/* Vertical translucent shockwave line at the center impact barrier (x = 56) */}
          <motion.line
            x1="56"
            y1="52"
            x2="56"
            y2="188"
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinecap="round"
            style={{ transformOrigin: '56px 120px' }}
            initial={{ opacity: 0, scaleY: 0.45 }}
            animate={{
              opacity: [0, 0, 0.45, 0, 0],
              scaleY: [0.45, 0.55, 1.08, 1.18, 1.18],
            }}
            transition={{
              duration: 1.5,
              times: [0, 0.29, 0.34, 0.46, 1],
              ease: 'easeOut',
            }}
          />

          {/* 9 square pixel inertia burst particles emitted on barrier impact (450ms–900ms) */}
          {BURST_PARTICLES.map((p) => (
            <motion.rect
              key={p.id}
              x={p.startX}
              y={p.startY}
              width={p.size}
              height={p.size}
              fill={p.color}
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.6 }}
              animate={{
                opacity: [0, 0, 0.95, 0.55, 0, 0],
                x: [0, 0, (p.endX - p.startX) * 0.55, p.endX - p.startX, p.endX - p.startX + 10, p.endX - p.startX + 10],
                y: [0, 0, (p.endY - p.startY) * 0.6, p.endY - p.startY, p.endY - p.startY, p.endY - p.startY],
                scale: [0.6, 0.8, 1, 0.75, 0.35, 0.35],
              }}
              transition={{
                duration: 1.5,
                times: [0, 0.29, 0.35, 0.48, 0.64, 1],
                ease: 'easeOut',
              }}
            />
          ))}

          {/* Right-pointing pure white play triangle: dart -> barrier squash -> recoil -> hold */}
          <motion.g
            data-testid="splash-play-triangle"
            style={{ transformOrigin: '58px 120px' }}
            initial={{ x: 140, scaleX: 1.1, scaleY: 1 }}
            animate={{
              x: [140, 0, -3, 0, 2, 0, 0],
              scaleX: [1.1, 1.08, 0.84, 0.9, 1.04, 1, 1],
              scaleY: [1, 0.97, 1.12, 1.06, 0.98, 1, 1],
            }}
            transition={{
              duration: 1.5,
              times: [0, 0.3, 0.37, 0.433, 0.56, 0.7, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <polygon points="58,70 142,120 58,170" fill="#FFFFFF" />
          </motion.g>

          {/* Exact 3 descending pixel squares trailing & locking to the right of triangle tip */}
          {HERO_SQUARES.map((sq) => {
            const overshootX = -(6 + sq.delayScale * 4);
            const recoilX = 4 + sq.delayScale * 3;
            const settleTime = 0.64 + sq.delayScale * 0.03;
            return (
              <motion.rect
                key={sq.id}
                x={sq.x}
                y={sq.y}
                width={sq.size}
                height={sq.size}
                fill={sq.fill}
                initial={{ opacity: 0, x: 140, scale: 0.7 }}
                animate={{
                  opacity: [0, 0.85, 1, 1, 1, 1],
                  x: [140, 26 + sq.delayScale * 10, overshootX, recoilX, 0, 0],
                  scale: [0.7, 0.95, 1.06, 0.98, 1, 1],
                }}
                transition={{
                  duration: 1.5,
                  times: [0, 0.3, 0.42, 0.54, settleTime, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
};
