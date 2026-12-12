import React from 'react';
import { Pause, Play, SkipForward, X } from 'lucide-react';
import { AppLanguage, MiniPlayerState } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { useAudioPlaybackTime } from '../utils/playbackTimeBus';
import { AudioArtwork } from './AudioArtwork';
import { MarqueeText } from './MarqueeText';

interface MiniPlayerBarProps {
  state: MiniPlayerState | null;
  language: AppLanguage;
  hasNextTrack?: boolean;
  onTogglePlay: () => void;
  onNextTrack?: () => void;
  onClose: () => void;
  onExpand: (state: MiniPlayerState) => void;
}

/**
 * Isolated leaf progress hairline subscribed to the high-frequency playback bus
 * so progress ticks never re-render App, track lists, or parent controls.
 */
const MiniPlayerProgressBar: React.FC<{
  trackId: string;
  initialPosSec: number;
  initialDurSec: number;
}> = React.memo(({ trackId, initialPosSec, initialDurSec }) => {
  const { positionSec, durationSec } = useAudioPlaybackTime(
    true,
    trackId,
    initialPosSec,
    initialDurSec
  );

  const pct = Math.min(100, Math.max(0, (positionSec / Math.max(0.2, durationSec)) * 100));

  return (
    <div className="absolute bottom-0 inset-x-0 h-[2px] bg-slate-900/5 dark:bg-white/10 pointer-events-none">
      <div
        className="h-full bg-[#10B981] transition-[width] duration-150"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
});

export const MiniPlayerBar: React.FC<MiniPlayerBarProps> = React.memo(
  ({
    state,
    language,
    hasNextTrack = false,
    onTogglePlay,
    onNextTrack,
    onClose,
    onExpand,
  }) => {
    const t = getTranslations(language);
    if (!state) return null;

    return (
      <div
        data-testid="mini-player-bar"
        className="fixed bottom-[64px] inset-x-0 z-30 pointer-events-none mada-miniplayer-enter"
      >
        <div className="max-w-4xl mx-auto pointer-events-auto">
          <div className="relative mx-3 mb-2 h-14 rounded-2xl px-3 flex items-center gap-3 backdrop-blur-xl bg-[var(--mada-surface)]/85 border border-slate-900/10 dark:border-white/10 shadow-lg overflow-hidden">
            {/* Ultra-subtle bottom hairline progress (isolated leaf subscription) */}
            <MiniPlayerProgressBar
              trackId={state.item.id}
              initialPosSec={state.positionSec}
              initialDurSec={state.durationSec}
            />

            <button
              type="button"
              data-testid="mini-player-expand-btn"
              aria-label={t.miniPlayer.expand}
              onClick={() => onExpand(state)}
              className="flex items-center gap-3 min-w-0 flex-1 text-start rounded-xl focus-visible:outline-2 focus-visible:outline-emerald-500"
            >
              <AudioArtwork
                artworkUri={state.item.artworkUri}
                title={state.item.title}
                sizeClass="w-10 h-10 rounded-lg"
                iconClass="w-4 h-4"
                isCurrent
                isPlaying={state.isPlaying}
                isVideoBackground={state.mode === 'background-video'}
              />

              <div className="min-w-0 flex-1 space-y-0.5">
                <MarqueeText
                  text={state.item.title}
                  className="text-xs font-bold text-[var(--mada-text)]"
                />
                <p className="text-[11px] text-[var(--mada-muted)] truncate">
                  {state.mode === 'background-video'
                    ? t.miniPlayer.backgroundVideo
                    : state.item.artist || t.miniPlayer.audioTrack}
                </p>
              </div>
            </button>

            <div dir="ltr" className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="btn-mini-play-toggle"
                aria-label={state.isPlaying ? t.player.pause : t.player.play}
                onClick={onTogglePlay}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors"
              >
                {state.isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white" />
                )}
              </button>

              <button
                type="button"
                data-testid="btn-mini-next"
                disabled={!onNextTrack || !hasNextTrack}
                aria-label={t.player.nextItem}
                onClick={onNextTrack}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--mada-text)] hover:bg-white/10 disabled:opacity-35 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              data-testid="btn-mini-close"
              aria-label={t.miniPlayer.close}
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center shrink-0 text-[var(--mada-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }
);
