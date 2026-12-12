import React, { useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { AppLanguage, ResumePlaybackState } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatTimestampSec } from '../utils/mediaLogic';

interface FloatingResumePillProps {
  resumeState: ResumePlaybackState | null;
  language: AppLanguage;
  hasMiniPlayer: boolean;
  onResume: (state: ResumePlaybackState) => void;
  onDismiss: () => void;
}

export const FloatingResumePill: React.FC<FloatingResumePillProps> = ({
  resumeState,
  language,
  hasMiniPlayer,
  onResume,
  onDismiss,
}) => {
  const t = getTranslations(language);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef<number | null>(null);
  const draggedRef = useRef(false);

  if (!resumeState) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-dismiss-resume="true"]')) {
      return;
    }
    startXRef.current = e.clientX;
    draggedRef.current = false;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startXRef.current === null) return;
    const delta = e.clientX - startXRef.current;
    if (Math.abs(delta) > 10) {
      if (!draggedRef.current) {
        draggedRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if unsupported
        }
      }
      setDragX(delta);
    }
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startXRef.current = null;

    if (Math.abs(dragX) >= 72) {
      setDragX(0);
      onDismiss();
      return;
    }
    setDragX(0);
  };

  const formattedTime = formatTimestampSec(resumeState.positionSec);
  const bottomOffsetClass = hasMiniPlayer ? 'bottom-[138px]' : 'bottom-[76px]';

  return (
    <div
      className={`fixed ${bottomOffsetClass} inset-x-0 z-30 flex justify-center px-4 pointer-events-none transition-all duration-200`}
    >
      <div
        data-testid="floating-resume-pill"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          transform: `translateX(${dragX}px)`,
          opacity: Math.max(0.25, 1 - Math.abs(dragX) / 140),
          transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
        }}
        className="pointer-events-auto max-w-md w-full sm:w-auto flex items-center gap-2 rounded-full bg-[#059669] text-white shadow-xl shadow-emerald-950/50 border border-emerald-400/30 ps-3 pe-1.5 py-1.5 touch-pan-y"
      >
        <button
          type="button"
          onClick={() => {
            if (!draggedRef.current) {
              onResume(resumeState);
            }
          }}
          className="flex-1 min-w-0 min-h-[36px] flex items-center gap-2.5 text-start focus-visible:outline-2 focus-visible:outline-white rounded-full"
        >
          <span className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Play className="w-3.5 h-3.5 fill-white text-white" />
          </span>
          <div className="min-w-0 flex items-center gap-2">
            <span className="text-xs font-bold whitespace-nowrap shrink-0">
              {t.video.resumeLabel}
            </span>
            <span aria-hidden="true" className="text-emerald-200 text-xs">
              •
            </span>
            <span className="font-mono-num text-xs font-semibold whitespace-nowrap shrink-0">
              {formattedTime}
            </span>
            <span aria-hidden="true" className="text-emerald-200 text-xs hidden sm:inline">
              •
            </span>
            <span className="text-xs text-emerald-50/90 truncate max-w-[140px] sm:max-w-[190px]">
              {resumeState.title}
            </span>
          </div>
        </button>

        <button
          type="button"
          data-dismiss-resume="true"
          aria-label={t.video.dismissResume}
          onClick={onDismiss}
          className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/20 transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5 text-emerald-50" />
        </button>
      </div>
    </div>
  );
};
