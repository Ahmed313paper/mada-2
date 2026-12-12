import React from 'react';
import { Maximize2, Music, Pause, Play, SkipBack, Sliders, Video, X } from 'lucide-react';
import { AppLanguage, MiniPlayerState } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatTimestampSec } from '../utils/mediaLogic';

interface MiniPlayerBarProps {
  state: MiniPlayerState | null;
  language: AppLanguage;
  hasPrevTrack?: boolean;
  onPrevTrack?: () => void;
  onTogglePlay: () => void;
  onExpand: (state: MiniPlayerState) => void;
  onClose: () => void;
}

export const MiniPlayerBar: React.FC<MiniPlayerBarProps> = ({
  state,
  language,
  hasPrevTrack = false,
  onPrevTrack,
  onTogglePlay,
  onExpand,
  onClose,
}) => {
  const t = getTranslations(language);
  if (!state) return null;

  const pct = Math.min(
    100,
    Math.max(0, (state.positionSec / Math.max(0.2, state.durationSec)) * 100)
  );

  return (
    <div
      data-testid="mini-player-bar"
      className="fixed bottom-[64px] inset-x-0 z-30 px-3 pb-1.5 pointer-events-none"
    >
      <div className="max-w-4xl mx-auto mada-card rounded-2xl shadow-xl overflow-hidden pointer-events-auto border border-emerald-500/25">
        {/* Hairline Progress Bar */}
        <div className="h-0.5 w-full bg-white/10">
          <div
            className="h-full bg-emerald-500 transition-[width] duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onExpand(state)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-start rounded-xl focus-visible:outline-2 focus-visible:outline-emerald-500"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              {state.mode === 'background-video' ? (
                <Video className="w-4 h-4" />
              ) : (
                <Music className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[var(--mada-text)] truncate">
                {state.item.title}
              </p>
              <p className="text-[11px] text-[var(--mada-muted)] truncate">
                {state.mode === 'background-video'
                  ? t.miniPlayer.backgroundVideo
                  : state.item.artist || t.miniPlayer.audioTrack}{' '}
                · <span className="font-mono-num">{formatTimestampSec(state.positionSec)}</span>
              </p>
            </div>
          </button>

          <div dir="ltr" className="flex items-center gap-1 shrink-0">
            {onPrevTrack && (
              <button
                type="button"
                data-testid="btn-mini-prev"
                disabled={!hasPrevTrack && state.positionSec <= 3}
                aria-label={t.player.prevSmart}
                onClick={onPrevTrack}
                className="min-w-[36px] min-h-[38px] rounded-xl mada-elevated flex items-center justify-center text-[var(--mada-text)] hover:border-emerald-500/40 disabled:opacity-35 transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              data-testid="btn-mini-play-toggle"
              aria-label={state.isPlaying ? t.player.pause : t.player.play}
              onClick={onTogglePlay}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors"
            >
              {state.isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white" />
              )}
            </button>

            <button
              type="button"
              aria-label={state.item.kind === 'video' ? t.miniPlayer.expand : t.music.openStudio}
              onClick={() => onExpand(state)}
              className="min-w-[38px] min-h-[38px] rounded-xl mada-elevated flex items-center justify-center text-[var(--mada-text)] hover:border-emerald-500/40 transition-colors"
            >
              {state.item.kind === 'video' ? (
                <Maximize2 className="w-4 h-4" />
              ) : (
                <Sliders className="w-4 h-4 text-emerald-500" />
              )}
            </button>

            <button
              type="button"
              aria-label={t.miniPlayer.close}
              onClick={onClose}
              className="min-w-[36px] min-h-[38px] rounded-xl flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
