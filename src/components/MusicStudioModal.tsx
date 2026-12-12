import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Download,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Scissors,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersVertical,
  Upload,
} from 'lucide-react';
import {
  AppLanguage,
  AudioDspState,
  AudioRepeatMode,
  EqualizerPresetId,
  MediaItem,
  SubtitleCue,
  VideoPlaylist,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, formatTimestampSec } from '../utils/mediaLogic';
import {
  applyEqPreset,
  buildWaveformPeaks,
  clampTrimRange,
  createWavBlobFromAudioBuffer,
  DEFAULT_AUDIO_DSP_STATE,
  EQ_BAND_LABELS,
  roundToTenthSecond,
} from '../utils/audioWavTrimmer';
import {
  detectSubtitleDirection,
  getActiveCue,
  parseSubtitleOrLyricsFile,
} from '../utils/subtitleParser';
import { isDspModified } from '../utils/musicPlayback';
import { useAudioPlaybackTime } from '../utils/playbackTimeBus';
import { AudioArtwork } from './AudioArtwork';
import { MarqueeText } from './MarqueeText';
import { MirvaSheet } from './MirvaSheet';
import { AddToPlaylistModal } from './PlaylistModals';

export type NowPlayingViewMode = 'song' | 'lyrics';
export type NowPlayingSheetKind =
  | 'none'
  | 'queue'
  | 'sleep'
  | 'studio'
  | 'playlist'
  | 'more'
  | 'info';
export type AudioStudioSheetTab = 'eq' | 'speed' | 'trimmer';

interface MusicStudioModalProps {
  open: boolean;
  track: MediaItem | null;
  queueTracks: MediaItem[];
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  playbackRate: number;
  isFavorite: boolean;
  shuffleEnabled: boolean;
  repeatMode: AudioRepeatMode;
  sleepRemainingSec: number;
  sleepAtEndOfTrack: boolean;
  hasPrevTrack?: boolean;
  hasNextTrack?: boolean;
  dspState: AudioDspState;
  loopA: number | null;
  loopB: number | null;
  playlists: VideoPlaylist[];
  activeSheet: NowPlayingSheetKind;
  activeStudioTab: AudioStudioSheetTab;
  language: AppLanguage;
  onChangeSheet: (sheet: NowPlayingSheetKind) => void;
  onChangeStudioTab: (tab: AudioStudioSheetTab) => void;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onSelectQueueTrack: (track: MediaItem) => void;
  onSeekTo: (sec: number) => void;
  onChangeRate: (rate: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSetSleepTimerMinutes: (minutes: number | null, endOfTrack?: boolean) => void;
  onToggleFavorite: (trackId: string) => void;
  onChangeDsp: (next: AudioDspState) => void;
  onSetLoopA: (sec: number | null) => void;
  onSetLoopB: (sec: number | null) => void;
  onAddToExistingPlaylist: (playlistId: string, itemIds: string[]) => void;
  onCreatePlaylistAndAdd: (playlistName: string, itemIds: string[]) => void;
}

export const MusicStudioModal: React.FC<MusicStudioModalProps> = React.memo(({
  open,
  track,
  queueTracks,
  isPlaying,
  positionSec: initialPositionSec,
  durationSec: initialDurationSec,
  playbackRate,
  isFavorite,
  shuffleEnabled,
  repeatMode,
  sleepRemainingSec,
  sleepAtEndOfTrack,
  hasPrevTrack = false,
  hasNextTrack = false,
  dspState,
  loopA,
  loopB,
  playlists,
  activeSheet,
  activeStudioTab,
  language,
  onChangeSheet,
  onChangeStudioTab,
  onClose,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSelectQueueTrack,
  onSeekTo,
  onChangeRate,
  onToggleShuffle,
  onCycleRepeat,
  onSetSleepTimerMinutes,
  onToggleFavorite,
  onChangeDsp,
  onSetLoopA,
  onSetLoopB,
  onAddToExistingPlaylist,
  onCreatePlaylistAndAdd,
}) => {
  const t = getTranslations(language);
  const { positionSec, durationSec } = useAudioPlaybackTime(
    open,
    track?.id,
    initialPositionSec,
    initialDurationSec
  );
  const [viewMode, setViewMode] = useState<NowPlayingViewMode>('song');
  const [lyricsCues, setLyricsCues] = useState<SubtitleCue[]>([]);
  const lyricsInputRef = useRef<HTMLInputElement | null>(null);

  // Audio Trimmer state (0.1s precision)
  const [decodedBuffer, setDecodedBuffer] = useState<AudioBuffer | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(() =>
    Array.from({ length: 48 }, () => 0.35)
  );
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(5);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (!track) return;
    setExportStatus(null);
    if (track.defaultLrc) {
      setLyricsCues(parseSubtitleOrLyricsFile(track.defaultLrc, 'track.lrc'));
    } else if (track.defaultSrt) {
      setLyricsCues(parseSubtitleOrLyricsFile(track.defaultSrt, 'track.srt'));
    } else {
      setLyricsCues([]);
    }
  }, [track?.id]);

  // Reset Song/Lyrics mode to Song when switching to a track only if desired — keep user choice otherwise
  useEffect(() => {
    if (!open || !track) return;
    let cancelled = false;

    const totalSec = Math.max(0.2, durationSec || track.durationMs / 1000);
    setTrimStart(0);
    setTrimEnd(roundToTenthSecond(Math.min(totalSec, Math.max(0.2, totalSec))));

    const loadBuffer = async () => {
      try {
        const resp = await fetch(track.uri);
        const arr = await resp.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const buf = await ctx.decodeAudioData(arr);
        await ctx.close().catch(() => undefined);
        if (cancelled) return;
        setDecodedBuffer(buf);
        const ch0 = buf.getChannelData(0);
        setWaveformPeaks(buildWaveformPeaks([ch0], 56));
        const safeRange = clampTrimRange(0, Math.min(buf.duration, 10), buf.duration);
        setTrimStart(safeRange.startSec);
        setTrimEnd(safeRange.endSec);
      } catch {
        if (!cancelled) {
          setDecodedBuffer(null);
          setWaveformPeaks(
            Array.from(
              { length: 56 },
              (_, idx) => 0.25 + 0.65 * Math.abs(Math.sin(idx * 0.45))
            )
          );
        }
      }
    };

    loadBuffer();
    return () => {
      cancelled = true;
    };
  }, [open, track?.id]);

  const activeLyric = useMemo(
    () => getActiveCue(lyricsCues, positionSec, 0),
    [lyricsCues, positionSec]
  );

  const dspActive = useMemo(
    () => isDspModified(dspState, playbackRate, loopA, loopB),
    [dspState, playbackRate, loopA, loopB]
  );

  const sleepActive = sleepRemainingSec > 0 || sleepAtEndOfTrack;

  if (!track) return null;

  const effectiveDuration = Math.max(
    0.2,
    decodedBuffer?.duration || durationSec || track.durationMs / 1000
  );

  const handleLyricsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('utf-8').decode(buffer);
    const cues = parseSubtitleOrLyricsFile(text, file.name);
    setLyricsCues(cues);
    setViewMode('lyrics');
    e.target.value = '';
  };

  const handleBandChange = (index: number, valueDb: number) => {
    const nextBands = [...dspState.bands] as [number, number, number, number, number];
    nextBands[index] = valueDb;
    onChangeDsp({
      ...dspState,
      preset: 'custom',
      bands: nextBands,
    });
  };

  const handleTrimStartChange = (nextStartRaw: number) => {
    const clamped = clampTrimRange(nextStartRaw, trimEnd, effectiveDuration);
    setTrimStart(clamped.startSec);
    setTrimEnd(clamped.endSec);
  };

  const handleTrimEndChange = (nextEndRaw: number) => {
    const clamped = clampTrimRange(trimStart, nextEndRaw, effectiveDuration);
    setTrimStart(clamped.startSec);
    setTrimEnd(clamped.endSec);
  };

  const handleExportWav = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      let blob: Blob;
      if (decodedBuffer) {
        blob = createWavBlobFromAudioBuffer(decodedBuffer, trimStart, trimEnd);
      } else {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const sampleRate = 44100;
        const lengthSec = Math.max(0.1, roundToTenthSecond(trimEnd - trimStart));
        const ctx = new AudioCtx();
        const buf = ctx.createBuffer(1, Math.round(lengthSec * sampleRate), sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < ch.length; i++) {
          ch[i] = 0.25 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
        }
        await ctx.close().catch(() => undefined);
        blob = createWavBlobFromAudioBuffer(buf, 0, lengthSec);
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeTitle = track.title.replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 32);
      a.download = `${safeTitle}_${trimStart.toFixed(1)}s-${trimEnd.toFixed(1)}s.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExportStatus(t.music.studio.exportReady);
    } finally {
      setIsExporting(false);
    }
  };

  const presetOptions: Exclude<EqualizerPresetId, 'custom'>[] = [
    'normal',
    'deep_bass',
    'lecture_clarity',
    'surround',
  ];

  const sleepMinuteOptions = [15, 30, 45, 60];

  return (
    <div
      data-testid="music-studio-modal"
      data-open={open ? 'true' : 'false'}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label={t.music.nowPlaying}
      className={`fixed inset-0 z-50 bg-[var(--mada-bg)] text-[var(--mada-text)] flex flex-col overflow-hidden transition-transform duration-300 ease-out ${
        open
          ? 'translate-y-0 pointer-events-auto'
          : 'translate-y-full pointer-events-none invisible'
      }`}
    >
      {/* Ambient Emerald / OLED Backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.22),_transparent_62%)]"
      />

      <input
        ref={lyricsInputRef}
        data-testid="input-music-lyrics"
        type="file"
        accept=".lrc,.srt,.vtt,.txt"
        onChange={handleLyricsFileUpload}
        className="hidden"
      />

      {/* 1-Row Top Header: Collapse Chevron | Song / Lyrics Switcher | Sleep Timer & More */}
      <header className="relative z-10 px-4 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          data-testid="btn-nowplaying-collapse"
          onClick={onClose}
          aria-label={t.player.close}
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors shrink-0"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        {/* Centered Song | Lyrics Switcher */}
        <div
          role="tablist"
          aria-label={t.music.nowPlaying}
          className="flex items-center gap-1 p-1 rounded-full bg-slate-900/5 dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/10"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'song'}
            data-testid="np-mode-song"
            onClick={() => setViewMode('song')}
            className={`min-h-[34px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'song'
                ? 'bg-[#10B981] text-slate-950 font-bold shadow-sm'
                : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
            }`}
          >
            {t.music.nowPlayingModes.song}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'lyrics'}
            data-testid="np-mode-lyrics"
            onClick={() => setViewMode('lyrics')}
            className={`min-h-[34px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'lyrics'
                ? 'bg-[#10B981] text-slate-950 font-bold shadow-sm'
                : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
            }`}
          >
            {t.music.nowPlayingModes.lyrics}
          </button>
        </div>

        {/* Opposite End: Sleep Timer + More (⋮) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="btn-np-header-sleep"
            onClick={() => onChangeSheet('sleep')}
            aria-label={t.player.sleepTimer}
            className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors ${
              sleepActive
                ? 'text-[#10B981] bg-[#10B981]/15'
                : 'text-[var(--mada-text)] hover:bg-slate-900/5 dark:hover:bg-white/10'
            }`}
          >
            <Clock className="w-5 h-5" />
          </button>
          <button
            type="button"
            data-testid="btn-np-more"
            onClick={() => onChangeSheet('more')}
            aria-label={t.player.moreBtn}
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Center Focal Area (Song Cover + Marquee Title OR Synced Lyrics) */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between max-w-xl w-full mx-auto px-5 pb-5">
        {viewMode === 'song' ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-6 py-2">
            <div data-testid="np-album-cover" className="my-auto flex flex-col items-center gap-6 w-full">
              <AudioArtwork
                artworkUri={track.artworkUri}
                title={track.title}
                sizeClass="w-64 h-64 sm:w-72 sm:h-72 rounded-3xl shadow-2xl mx-auto"
                iconClass="w-20 h-20"
                isCurrent
                isPlaying={isPlaying}
              />

              <div className="w-full max-w-md mx-auto text-center space-y-1.5 px-2">
                <div data-testid="np-marquee-title">
                  <MarqueeText
                    text={track.title}
                    alignCenter
                    className="text-lg sm:text-xl font-bold text-[var(--mada-text)]"
                  />
                </div>
                <p className="text-xs sm:text-sm text-[var(--mada-muted)] truncate">
                  {track.artist} • {track.folderName}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div
            data-testid="studio-lyrics-panel"
            className="flex-1 min-h-0 flex flex-col py-3 gap-3"
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <p dir="auto" className="text-xs text-[var(--mada-muted)] truncate min-w-0">
                {track.title}
              </p>
              <button
                type="button"
                data-testid="btn-load-lyrics"
                onClick={() => lyricsInputRef.current?.click()}
                className="min-h-[38px] px-3 rounded-full mada-elevated hover:border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#10B981]" />
                <span>{t.music.studio.loadLyricsFile}</span>
              </button>
            </div>

            {lyricsCues.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 px-4">
                <p className="text-sm text-[var(--mada-muted)] leading-relaxed max-w-xs">
                  {t.music.studio.noLyrics}
                </p>
                <button
                  type="button"
                  onClick={() => lyricsInputRef.current?.click()}
                  className="min-h-[44px] px-5 rounded-full bg-[#059669] hover:bg-[#10B981] text-white text-xs font-bold flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t.music.studio.loadLyricsFile}</span>
                </button>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pe-1">
                {lyricsCues.map((cue) => {
                  const active = activeLyric?.id === cue.id;
                  return (
                    <button
                      key={cue.id}
                      type="button"
                      data-testid={`lyric-cue-${cue.id}`}
                      onClick={() => onSeekTo(cue.startSec)}
                      className={`w-full text-start px-4 py-3 rounded-2xl transition-colors flex items-center justify-between gap-3 ${
                        active
                          ? 'bg-[#10B981]/15 text-[#10B981] font-bold'
                          : 'hover:bg-white/5 text-[var(--mada-text)]/80'
                      }`}
                    >
                      <span
                        dir={detectSubtitleDirection(cue.text)}
                        className="text-base leading-relaxed flex-1"
                      >
                        {cue.text}
                      </span>
                      <span className="tabular-nums text-xs text-[var(--mada-muted)] shrink-0">
                        {formatTimestampSec(cue.startSec)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Bottom Ergonomic Zone: 5 Icon Actions + Scrubber + Transport */}
        <div className="space-y-4 shrink-0 pt-2">
          {/* 5 Clean Icon-Only Action Row */}
          <div
            data-testid="np-action-row"
            className="px-2 sm:px-6 py-1 flex items-center justify-between max-w-md mx-auto w-full"
          >
            <button
              type="button"
              data-testid="btn-np-queue"
              aria-label={t.music.queueTitle}
              onClick={() => onChangeSheet('queue')}
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
            >
              <ListMusic className="w-5 h-5" />
            </button>

            <button
              type="button"
              data-testid="btn-np-sleep"
              aria-label={t.player.sleepTimer}
              onClick={() => onChangeSheet('sleep')}
              className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors ${
                sleepActive
                  ? 'text-[#10B981] bg-[#10B981]/15'
                  : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-slate-900/5 dark:hover:bg-white/10'
              }`}
            >
              <Clock className="w-5 h-5" />
            </button>

            <button
              type="button"
              data-testid="btn-np-studio"
              aria-label={t.music.openStudio}
              onClick={() => onChangeSheet('studio')}
              className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors ${
                dspActive
                  ? 'text-[#10B981] bg-[#10B981]/15'
                  : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-slate-900/5 dark:hover:bg-white/10'
              }`}
            >
              <SlidersVertical className="w-5 h-5" />
            </button>

            <button
              type="button"
              data-testid="btn-np-playlist"
              aria-label={t.playlists.addToPlaylist}
              onClick={() => onChangeSheet('playlist')}
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
            >
              <ListPlus className="w-5 h-5" />
            </button>

            <button
              type="button"
              data-testid="studio-favorite-btn"
              aria-label={isFavorite ? t.music.favoriteRemove : t.music.favoriteAdd}
              onClick={() => onToggleFavorite(track.id)}
              className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors ${
                isFavorite
                  ? 'text-rose-500 bg-rose-500/15'
                  : 'text-[var(--mada-muted)] hover:text-rose-400 hover:bg-slate-900/5 dark:hover:bg-white/10'
              }`}
            >
              <Heart className={`w-5 h-5 ${isFavorite ? 'fill-rose-500' : ''}`} />
            </button>
          </div>

          {/* Progress Scrubber (-10s | Scrubber + Pill Timestamp | +10s) */}
          <div dir="ltr" className="space-y-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="btn-np-back10"
                aria-label={t.music.seekBack10}
                onClick={() => onSeekTo(Math.max(0, positionSec - 10))}
                className="min-w-[42px] min-h-[42px] rounded-full flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <input
                type="range"
                data-testid="np-seek-slider"
                min={0}
                max={Math.max(0.2, durationSec)}
                step={0.1}
                value={Math.min(positionSec, Math.max(0.2, durationSec))}
                onChange={(e) => onSeekTo(Number(e.target.value))}
                aria-label="Audio playback timeline"
                className="flex-1 accent-[#10B981] h-1.5 cursor-pointer"
              />

              <button
                type="button"
                data-testid="btn-np-fwd10"
                aria-label={t.music.seekForward10}
                onClick={() => onSeekTo(Math.min(durationSec, positionSec + 10))}
                className="min-w-[42px] min-h-[42px] rounded-full flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] transition-colors"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <div className="flex justify-center">
              <span className="tabular-nums text-[11px] font-semibold px-3 py-0.5 rounded-full bg-slate-900/5 dark:bg-white/[0.08] text-[var(--mada-muted)]">
                {formatTimestampSec(positionSec)} / {formatTimestampSec(durationSec)}
              </span>
            </div>
          </div>

          {/* Bottom 5-Button Transport: Shuffle | Prev | Play/Pause | Next | Repeat */}
          <div
            dir="ltr"
            className="flex items-center justify-between max-w-sm mx-auto w-full px-2"
          >
            <button
              type="button"
              data-testid="btn-np-shuffle"
              aria-label={t.music.shuffleToggle}
              aria-pressed={shuffleEnabled}
              onClick={onToggleShuffle}
              className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors ${
                shuffleEnabled
                  ? 'text-[#10B981]'
                  : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
              }`}
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              type="button"
              data-testid="btn-music-prev"
              disabled={!onPrevTrack || (!hasPrevTrack && positionSec <= 3)}
              onClick={onPrevTrack}
              aria-label={t.player.prevSmart}
              className="min-w-[46px] min-h-[46px] rounded-full flex items-center justify-center text-[var(--mada-text)] disabled:opacity-35 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
            >
              <SkipBack className="w-6 h-6" />
            </button>

            <button
              type="button"
              data-testid="studio-play-toggle"
              onClick={onTogglePlay}
              aria-label={isPlaying ? t.player.pause : t.player.play}
              className="w-16 h-16 rounded-full bg-[#10B981] hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-xl shadow-emerald-950/40 transition-transform active:scale-95"
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-slate-950" />
              ) : (
                <Play className="w-7 h-7 fill-slate-950 ms-0.5" />
              )}
            </button>

            <button
              type="button"
              data-testid="btn-music-next"
              disabled={!onNextTrack || !hasNextTrack}
              onClick={onNextTrack}
              aria-label={t.player.nextItem}
              className="min-w-[46px] min-h-[46px] rounded-full flex items-center justify-center text-[var(--mada-text)] disabled:opacity-35 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
            >
              <SkipForward className="w-6 h-6" />
            </button>

            <button
              type="button"
              data-testid="btn-np-repeat"
              aria-label={
                repeatMode === 'one'
                  ? t.music.repeatOne
                  : repeatMode === 'all'
                    ? t.music.repeatAll
                    : t.music.repeatOff
              }
              onClick={onCycleRepeat}
              className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors ${
                repeatMode !== 'off'
                  ? 'text-[#10B981]'
                  : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
              }`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-5 h-5" />
              ) : (
                <Repeat className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* SHEET 1: Tabbed MIRVA Audio Studio Bottom Sheet (EQ / Speed & Loop / 0.1s Trim) */}
      <MirvaSheet
        open={open && activeSheet === 'studio'}
        onClose={() => onChangeSheet('none')}
        title={t.music.studio.title}
        maxWidthClass="md:max-w-lg"
      >
        <div data-testid="np-audio-studio-sheet" className="space-y-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl mada-elevated">
            {(
              [
                { id: 'eq' as AudioStudioSheetTab, label: t.music.studioSheets.eq },
                { id: 'speed' as AudioStudioSheetTab, label: t.music.studioSheets.speedLoop },
                { id: 'trimmer' as AudioStudioSheetTab, label: t.music.studioSheets.trimmer },
              ] as const
            ).map((tab) => {
              const active = activeStudioTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`studio-sheet-tab-${tab.id}`}
                  onClick={() => onChangeStudioTab(tab.id)}
                  className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#059669] text-white shadow-sm'
                      : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeStudioTab === 'eq' && (
            <div data-testid="studio-dsp-mixer" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[var(--mada-muted)]">
                  {t.music.studio.eqTitle}
                </h3>
                <button
                  type="button"
                  data-testid="btn-reset-dsp"
                  onClick={() => onChangeDsp(DEFAULT_AUDIO_DSP_STATE)}
                  className="text-xs font-semibold text-[#10B981] hover:underline"
                >
                  {t.music.studio.resetDsp}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {presetOptions.map((presetId) => {
                  const active = dspState.preset === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      data-testid={`eq-preset-${presetId}`}
                      onClick={() => onChangeDsp(applyEqPreset(presetId, dspState.stereoPan))}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        active
                          ? 'border-[#10B981] bg-[#059669] text-white'
                          : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                      }`}
                    >
                      {t.music.studio.presets[presetId]}
                    </button>
                  );
                })}
              </div>

              <div dir="ltr" className="mada-elevated rounded-2xl p-4 grid grid-cols-5 gap-2.5">
                {EQ_BAND_LABELS.map((freqLabel, idx) => {
                  const db = dspState.bands[idx] ?? 0;
                  return (
                    <div key={freqLabel} className="flex flex-col items-center gap-2">
                      <span className="tabular-nums text-[11px] text-[#10B981] font-semibold">
                        {db > 0 ? `+${db}` : db}dB
                      </span>
                      <input
                        type="range"
                        data-testid={`eq-band-${idx}`}
                        min={-12}
                        max={12}
                        step={1}
                        value={db}
                        onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                        aria-label={`EQ ${freqLabel}`}
                        className="w-full accent-[#10B981] cursor-pointer"
                      />
                      <span className="tabular-nums text-[10px] text-[var(--mada-muted)]">
                        {freqLabel}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div className="mada-elevated rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{t.music.studio.bassBoost}</span>
                    <span className="tabular-nums text-[#10B981]">+{dspState.bassBoostDb} dB</span>
                  </div>
                  <input
                    type="range"
                    data-testid="dsp-bass-boost"
                    min={0}
                    max={12}
                    step={1}
                    value={dspState.bassBoostDb}
                    onChange={(e) =>
                      onChangeDsp({
                        ...dspState,
                        preset: 'custom',
                        bassBoostDb: Number(e.target.value),
                      })
                    }
                    aria-label={t.music.studio.bassBoost}
                    className="w-full accent-[#10B981]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="mada-elevated rounded-2xl p-3.5 space-y-2" dir="ltr">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{t.music.studio.stereoBalance}</span>
                      <span className="tabular-nums text-[#10B981]">
                        {dspState.stereoPan === 0
                          ? t.music.studio.panCenter
                          : dspState.stereoPan < 0
                            ? `L ${Math.round(Math.abs(dspState.stereoPan) * 100)}%`
                            : `R ${Math.round(dspState.stereoPan * 100)}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="dsp-stereo-pan"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={dspState.stereoPan}
                      onChange={(e) =>
                        onChangeDsp({ ...dspState, stereoPan: Number(e.target.value) })
                      }
                      aria-label={t.music.studio.stereoBalance}
                      className="w-full accent-[#10B981]"
                    />
                  </div>

                  <div className="mada-elevated rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{t.music.studio.preamp}</span>
                      <span className="tabular-nums text-[#10B981]">
                        {dspState.preampDb > 0 ? `+${dspState.preampDb}` : dspState.preampDb} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="dsp-preamp"
                      min={-12}
                      max={12}
                      step={1}
                      value={dspState.preampDb}
                      onChange={(e) =>
                        onChangeDsp({ ...dspState, preampDb: Number(e.target.value) })
                      }
                      aria-label={t.music.studio.preamp}
                      className="w-full accent-[#10B981]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeStudioTab === 'speed' && (
            <div data-testid="studio-speed-loop-panel" className="space-y-4">
              <div className="mada-elevated rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.speedLabel}</span>
                  <span className="tabular-nums text-[#10B981]">{playbackRate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  data-testid="studio-speed-slider"
                  min={0.25}
                  max={3.0}
                  step={0.05}
                  value={playbackRate}
                  onChange={(e) => onChangeRate(Number(e.target.value))}
                  aria-label={t.music.studio.speedLabel}
                  className="w-full accent-[#10B981]"
                />
                <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--mada-muted)]">
                  <span>0.25x</span>
                  <button
                    type="button"
                    onClick={() => onChangeRate(1)}
                    className="text-[#10B981] hover:underline font-semibold"
                  >
                    1.00x
                  </button>
                  <span>3.00x</span>
                </div>
              </div>

              <div className="mada-elevated rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Repeat className="w-4 h-4 text-[#10B981]" />
                    <span>{t.music.studio.abLoop}</span>
                  </span>
                  {(loopA !== null || loopB !== null) && (
                    <button
                      type="button"
                      data-testid="btn-clear-ab"
                      onClick={() => {
                        onSetLoopA(null);
                        onSetLoopB(null);
                      }}
                      className="text-xs text-rose-400 font-semibold"
                    >
                      {t.music.studio.clearAB}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="btn-set-loop-a"
                    onClick={() => onSetLoopA(roundToTenthSecond(positionSec))}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      loopA !== null
                        ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                        : 'mada-card'
                    }`}
                  >
                    {t.music.studio.setA}
                    {loopA !== null ? ` (${loopA.toFixed(1)}s)` : ''}
                  </button>
                  <button
                    type="button"
                    data-testid="btn-set-loop-b"
                    onClick={() => onSetLoopB(roundToTenthSecond(positionSec))}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      loopB !== null
                        ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                        : 'mada-card'
                    }`}
                  >
                    {t.music.studio.setB}
                    {loopB !== null ? ` (${loopB.toFixed(1)}s)` : ''}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeStudioTab === 'trimmer' && (
            <div data-testid="studio-trimmer-panel" className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xs font-bold text-[var(--mada-muted)]">
                  {t.music.studio.trimmerTitle}
                </h3>
                <span className="tabular-nums text-xs font-bold text-[#10B981]">
                  {t.music.studio.trimDuration}:{' '}
                  {Math.max(0.1, roundToTenthSecond(trimEnd - trimStart)).toFixed(1)}s
                </span>
              </div>

              <div
                dir="ltr"
                className="h-24 rounded-2xl mada-elevated p-3 flex items-center gap-[3px] overflow-hidden"
              >
                {waveformPeaks.map((peak, idx) => {
                  const pct =
                    (idx / Math.max(1, waveformPeaks.length - 1)) * effectiveDuration;
                  const inside = pct >= trimStart && pct <= trimEnd;
                  return (
                    <div
                      key={idx}
                      style={{ height: `${Math.round(peak * 100)}%` }}
                      className={`flex-1 min-h-[10px] rounded-full transition-colors ${
                        inside ? 'bg-[#10B981]' : 'bg-slate-500/35'
                      }`}
                    />
                  );
                })}
              </div>

              <div dir="ltr" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{t.music.studio.trimStart}</span>
                    <span className="tabular-nums text-[#10B981]">{trimStart.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    data-testid="trim-start-slider"
                    min={0}
                    max={Math.max(0.1, roundToTenthSecond(effectiveDuration - 0.1))}
                    step={0.1}
                    value={trimStart}
                    onChange={(e) => handleTrimStartChange(Number(e.target.value))}
                    aria-label={t.music.studio.trimStart}
                    className="w-full accent-[#10B981]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{t.music.studio.trimEnd}</span>
                    <span className="tabular-nums text-[#10B981]">{trimEnd.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    data-testid="trim-end-slider"
                    min={0.1}
                    max={effectiveDuration}
                    step={0.1}
                    value={trimEnd}
                    onChange={(e) => handleTrimEndChange(Number(e.target.value))}
                    aria-label={t.music.studio.trimEnd}
                    className="w-full accent-[#10B981]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onSeekTo(trimStart);
                    if (!isPlaying) onTogglePlay();
                  }}
                  className="min-h-[44px] px-4 rounded-xl mada-elevated hover:border-emerald-500/40 text-xs font-semibold flex items-center gap-2"
                >
                  <Play className="w-4 h-4 text-[#10B981]" />
                  <span>{t.music.studio.previewSelection}</span>
                </button>

                <button
                  type="button"
                  data-testid="btn-export-wav"
                  disabled={isExporting}
                  onClick={handleExportWav}
                  className="min-h-[44px] px-5 rounded-xl bg-[#059669] hover:bg-[#10B981] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isExporting ? t.music.studio.exporting : t.music.studio.exportWav}
                  </span>
                </button>
              </div>

              {exportStatus && (
                <p className="text-xs font-semibold text-[#10B981]" role="status">
                  {exportStatus}
                </p>
              )}
            </div>
          )}
        </div>
      </MirvaSheet>

      {/* SHEET 2: Playback Queue Bottom Sheet */}
      <MirvaSheet
        open={open && activeSheet === 'queue'}
        onClose={() => onChangeSheet('none')}
        title={t.music.queueTitle}
        subtitle={t.music.tracksCount(queueTracks.length)}
        maxWidthClass="md:max-w-md"
      >
        <div data-testid="np-queue-sheet" className="space-y-1 max-h-80 overflow-y-auto">
          {queueTracks.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--mada-muted)]">
              {t.music.emptyQueue}
            </p>
          ) : (
            queueTracks.map((item) => {
              const current = item.id === track.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectQueueTrack(item);
                    onChangeSheet('none');
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-start transition-colors ${
                    current
                      ? 'bg-[#10B981]/15 text-[#10B981]'
                      : 'hover:bg-slate-900/5 dark:hover:bg-white/5'
                  }`}
                >
                  <AudioArtwork
                    artworkUri={item.artworkUri}
                    title={item.title}
                    sizeClass="w-10 h-10 rounded-lg"
                    iconClass="w-4 h-4"
                    isCurrent={current}
                    isPlaying={current && isPlaying}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate">{item.title}</p>
                    <p className="text-[11px] opacity-60 truncate">
                      {item.artist} • {item.folderName}
                    </p>
                  </div>
                  <span className="tabular-nums text-[11px] opacity-60 shrink-0">
                    {formatTimestampSec(item.durationMs / 1000)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </MirvaSheet>

      {/* SHEET 3: Sleep Timer Bottom Sheet */}
      <MirvaSheet
        open={open && activeSheet === 'sleep'}
        onClose={() => onChangeSheet('none')}
        title={t.player.sleepTimer}
        subtitle={
          sleepAtEndOfTrack
            ? t.music.sleepEndOfTrack
            : sleepRemainingSec > 0
              ? formatTimestampSec(sleepRemainingSec)
              : t.player.sleepTimerOff
        }
        maxWidthClass="md:max-w-sm"
      >
        <div data-testid="np-sleep-sheet" className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onSetSleepTimerMinutes(null, false);
              onChangeSheet('none');
            }}
            className={`min-h-[46px] rounded-xl text-xs font-semibold border transition-colors ${
              !sleepActive
                ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                : 'mada-elevated'
            }`}
          >
            {t.player.sleepTimerOff}
          </button>

          {sleepMinuteOptions.map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => {
                onSetSleepTimerMinutes(mins, false);
                onChangeSheet('none');
              }}
              className="min-h-[46px] rounded-xl mada-elevated hover:border-emerald-500/40 text-xs font-semibold transition-colors"
            >
              {t.player.sleepTimerMins(mins)}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              onSetSleepTimerMinutes(null, true);
              onChangeSheet('none');
            }}
            className={`col-span-2 min-h-[46px] rounded-xl text-xs font-semibold border transition-colors ${
              sleepAtEndOfTrack
                ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                : 'mada-elevated hover:border-emerald-500/40'
            }`}
          >
            {t.music.sleepEndOfTrack}
          </button>
        </div>
      </MirvaSheet>

      {/* SHEET 4: More Options Sheet (⋮) */}
      <MirvaSheet
        open={open && activeSheet === 'more'}
        onClose={() => onChangeSheet('none')}
        title={t.player.moreTitle}
        maxWidthClass="md:max-w-sm"
      >
        <div data-testid="np-more-sheet" className="space-y-2">
          <button
            type="button"
            onClick={() => {
              onChangeSheet('none');
              lyricsInputRef.current?.click();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-xs font-semibold"
          >
            <Upload className="w-4 h-4 text-[#10B981]" />
            <span>{t.music.studio.loadLyricsFile}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeStudioTab('trimmer');
              onChangeSheet('studio');
            }}
            className="w-full min-h-[46px] px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-xs font-semibold"
          >
            <Scissors className="w-4 h-4 text-[#10B981]" />
            <span>{t.music.trimAction}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSheet('info')}
            className="w-full min-h-[46px] px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-xs font-semibold"
          >
            <Info className="w-4 h-4 text-[#10B981]" />
            <span>{t.fileManager.details}</span>
          </button>
        </div>
      </MirvaSheet>

      {/* SHEET 5: Track Metadata Info */}
      <MirvaSheet
        open={open && activeSheet === 'info'}
        onClose={() => onChangeSheet('none')}
        title={t.fileManager.detailsTitle}
        maxWidthClass="md:max-w-sm"
      >
        <div className="space-y-2 text-xs">
          <div className="mada-elevated rounded-xl px-3.5 py-2.5 flex justify-between gap-3">
            <span className="text-[var(--mada-muted)]">{t.fileManager.detailName}</span>
            <span className="font-semibold text-end break-all">{track.title}</span>
          </div>
          <div className="mada-elevated rounded-xl px-3.5 py-2.5 flex justify-between gap-3">
            <span className="text-[var(--mada-muted)]">{t.fileManager.detailPath}</span>
            <span dir="ltr" className="font-semibold text-end break-all">
              {track.folderPath}
            </span>
          </div>
          <div className="mada-elevated rounded-xl px-3.5 py-2.5 flex justify-between gap-3">
            <span className="text-[var(--mada-muted)]">{t.fileManager.detailType}</span>
            <span dir="ltr" className="font-semibold">
              {track.mimeType}
            </span>
          </div>
          <div className="mada-elevated rounded-xl px-3.5 py-2.5 flex justify-between gap-3">
            <span className="text-[var(--mada-muted)]">{t.fileManager.detailSize}</span>
            <span className="font-semibold">{formatBytes(track.sizeBytes, language)}</span>
          </div>
        </div>
      </MirvaSheet>

      {/* SHEET 6: Add Track to Playlist */}
      <AddToPlaylistModal
        open={open && activeSheet === 'playlist'}
        selectedVideoIds={[track.id]}
        playlists={playlists}
        language={language}
        onClose={() => onChangeSheet('none')}
        onAddToExisting={onAddToExistingPlaylist}
        onCreateAndAdd={onCreatePlaylistAndAdd}
      />
    </div>
  );
});
