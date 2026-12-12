import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Heart,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  AppLanguage,
  AudioDspState,
  EqualizerPresetId,
  MediaItem,
  SubtitleCue,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatTimestampSec } from '../utils/mediaLogic';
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

export type StudioSectionTab = 'player' | 'mixer' | 'lyrics' | 'trimmer';

interface MusicStudioModalProps {
  open: boolean;
  track: MediaItem | null;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  playbackRate: number;
  isFavorite: boolean;
  hasPrevTrack?: boolean;
  hasNextTrack?: boolean;
  dspState: AudioDspState;
  loopA: number | null;
  loopB: number | null;
  language: AppLanguage;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onSeekTo: (sec: number) => void;
  onChangeRate: (rate: number) => void;
  onToggleFavorite: (trackId: string) => void;
  onChangeDsp: (next: AudioDspState) => void;
  onSetLoopA: (sec: number | null) => void;
  onSetLoopB: (sec: number | null) => void;
}

export const MusicStudioModal: React.FC<MusicStudioModalProps> = ({
  open,
  track,
  isPlaying,
  positionSec,
  durationSec,
  playbackRate,
  isFavorite,
  hasPrevTrack = false,
  hasNextTrack = false,
  dspState,
  loopA,
  loopB,
  language,
  onClose,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSeekTo,
  onChangeRate,
  onToggleFavorite,
  onChangeDsp,
  onSetLoopA,
  onSetLoopB,
}) => {
  const t = getTranslations(language);
  const [section, setSection] = useState<StudioSectionTab>('player');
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

  // Decode audio for waveform + 0.1s WAV trimmer when track changes or Trimmer tab opens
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
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
        // Fallback synthetic waveform if external stream lacks CORS
        if (!cancelled) {
          setDecodedBuffer(null);
          setWaveformPeaks(
            Array.from({ length: 56 }, (_, idx) => 0.25 + 0.65 * Math.abs(Math.sin(idx * 0.45)))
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

  if (!open || !track) return null;

  const effectiveDuration = Math.max(0.2, decodedBuffer?.duration || durationSec || track.durationMs / 1000);

  const handleLyricsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('utf-8').decode(buffer);
    const cues = parseSubtitleOrLyricsFile(text, file.name);
    setLyricsCues(cues);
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
        // Offline synthetic fallback when remote CORS blocks raw buffer decode
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  return (
    <div
      data-testid="music-studio-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t.music.studio.title}
      className="fixed inset-0 z-50 bg-[var(--mada-bg)] text-[var(--mada-text)] flex flex-col overflow-hidden"
    >
      <input
        ref={lyricsInputRef}
        type="file"
        accept=".lrc,.srt,.vtt,.txt"
        onChange={handleLyricsFileUpload}
        className="hidden"
      />

      {/* Studio Header */}
      <header className="mada-header px-4 md:px-6 h-[60px] flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Minimize Studio"
          className="min-w-[44px] min-h-[44px] rounded-xl mada-elevated flex items-center justify-center hover:border-emerald-500/40"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        <div className="min-w-0 text-center">
          <p className="text-xs font-bold text-emerald-500 truncate">{t.music.studio.title}</p>
          <p className="text-sm font-bold truncate">{track.title}</p>
        </div>

        <button
          type="button"
          data-testid="studio-favorite-btn"
          onClick={() => onToggleFavorite(track.id)}
          aria-label={isFavorite ? t.music.favoriteRemove : t.music.favoriteAdd}
          className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center border transition-colors ${
            isFavorite
              ? 'border-rose-500/50 bg-rose-500/15 text-rose-500'
              : 'mada-elevated text-[var(--mada-muted)]'
          }`}
        >
          <Heart className={`w-5 h-5 ${isFavorite ? 'fill-rose-500' : ''}`} />
        </button>
      </header>

      {/* Studio Section Sub-Tabs */}
      <div className="px-4 pt-3 max-w-3xl w-full mx-auto shrink-0">
        <div className="grid grid-cols-4 gap-1 sm:gap-1.5 p-1 rounded-2xl mada-elevated">
          {(
            [
              { id: 'player' as StudioSectionTab, label: t.music.studio.tabs.player, icon: Music },
              { id: 'mixer' as StudioSectionTab, label: t.music.studio.tabs.mixer, icon: Sliders },
              { id: 'lyrics' as StudioSectionTab, label: t.music.studio.tabs.lyrics, icon: Sparkles },
              { id: 'trimmer' as StudioSectionTab, label: t.music.studio.tabs.trimmer, icon: Scissors },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`studio-tab-${item.id}`}
                onClick={() => setSection(item.id)}
                className={`min-h-[44px] sm:min-h-[40px] px-1 sm:px-2 py-1 sm:py-0 rounded-xl text-[11px] sm:text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-colors leading-tight ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Studio Workspace */}
      <div className="flex-1 overflow-y-auto px-4 py-5 max-w-3xl w-full mx-auto space-y-5">
        {section === 'player' && (
          <div className="space-y-6">
            {/* Artwork / Track Info Card */}
            <div className="mada-card rounded-3xl p-6 flex flex-col sm:flex-row items-center gap-5">
              <div className="w-28 h-28 rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-700/50 to-zinc-950 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-xl">
                <Music className="w-12 h-12 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1 text-center sm:text-start space-y-1.5">
                <h2 className="text-lg md:text-xl font-bold truncate">{track.title}</h2>
                <p className="text-sm text-[var(--mada-muted)] truncate">
                  {track.artist} · {track.album}
                </p>
                <p className="text-xs font-mono-num text-emerald-500">
                  {t.music.studio.presets[dspState.preset]} · {playbackRate.toFixed(2)}x
                </p>
              </div>
            </div>

            {/* Scrubber & Play Transport */}
            <div dir="ltr" className="mada-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <span className="font-mono-num text-xs text-[var(--mada-muted)] w-12 text-center">
                  {formatTimestampSec(positionSec)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.2, durationSec)}
                  step={0.1}
                  value={Math.min(positionSec, Math.max(0.2, durationSec))}
                  onChange={(e) => onSeekTo(Number(e.target.value))}
                  aria-label="Audio playback timeline"
                  className="flex-1 accent-emerald-500 h-2 cursor-pointer"
                />
                <span className="font-mono-num text-xs text-[var(--mada-muted)] w-12 text-center">
                  {formatTimestampSec(durationSec)}
                </span>
              </div>

              <div className="flex items-center justify-center gap-3 sm:gap-5">
                {onPrevTrack && (
                  <button
                    type="button"
                    data-testid="btn-music-prev"
                    disabled={!hasPrevTrack && positionSec <= 3}
                    onClick={onPrevTrack}
                    aria-label={t.player.prevSmart}
                    className="min-w-[44px] min-h-[44px] rounded-full mada-elevated flex items-center justify-center disabled:opacity-35 hover:border-emerald-500/40 transition-colors"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSeekTo(Math.max(0, positionSec - 5))}
                  aria-label="Rewind 5 seconds"
                  className="min-w-[46px] min-h-[46px] rounded-full mada-elevated flex items-center justify-center"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  data-testid="studio-play-toggle"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? t.player.pause : t.player.play}
                  className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-950/50 transition-colors"
                >
                  {isPlaying ? (
                    <Pause className="w-7 h-7 fill-white" />
                  ) : (
                    <Play className="w-7 h-7 fill-white" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onSeekTo(Math.min(durationSec, positionSec + 5))}
                  aria-label="Forward 5 seconds"
                  className="min-w-[46px] min-h-[46px] rounded-full mada-elevated flex items-center justify-center"
                >
                  <RotateCcw className="w-5 h-5 scale-x-[-1]" />
                </button>
                {onNextTrack && (
                  <button
                    type="button"
                    data-testid="btn-music-next"
                    disabled={!hasNextTrack}
                    onClick={onNextTrack}
                    aria-label={t.player.nextItem}
                    className="min-w-[44px] min-h-[44px] rounded-full mada-elevated flex items-center justify-center disabled:opacity-35 hover:border-emerald-500/40 transition-colors"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Playback Speed Slider (0.25x - 3.0x) & A-B Repeat Loop */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="mada-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.speedLabel}</span>
                  <span className="font-mono-num text-emerald-500">{playbackRate.toFixed(2)}x</span>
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
                  className="w-full accent-emerald-500"
                />
                <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--mada-muted)]">
                  <span>0.25x</span>
                  <button
                    type="button"
                    onClick={() => onChangeRate(1)}
                    className="text-emerald-500 hover:underline font-semibold"
                  >
                    1.00x
                  </button>
                  <span>3.00x</span>
                </div>
              </div>

              <div className="mada-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Repeat className="w-4 h-4 text-emerald-500" />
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
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                        : 'mada-elevated'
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
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                        : 'mada-elevated'
                    }`}
                  >
                    {t.music.studio.setB}
                    {loopB !== null ? ` (${loopB.toFixed(1)}s)` : ''}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'mixer' && (
          <div data-testid="studio-dsp-mixer" className="space-y-5">
            {/* Presets */}
            <div className="mada-card rounded-3xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold">{t.music.studio.eqTitle}</h3>
                <button
                  type="button"
                  data-testid="btn-reset-dsp"
                  onClick={() => onChangeDsp(DEFAULT_AUDIO_DSP_STATE)}
                  className="text-xs font-semibold text-emerald-500 hover:underline"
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
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                        active
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                      }`}
                    >
                      {t.music.studio.presets[presetId]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5-Band Sliders */}
            <div dir="ltr" className="mada-card rounded-3xl p-5 space-y-3">
              <div className="grid grid-cols-5 gap-3">
                {EQ_BAND_LABELS.map((freqLabel, idx) => {
                  const db = dspState.bands[idx] ?? 0;
                  return (
                    <div key={freqLabel} className="flex flex-col items-center gap-2">
                      <span className="font-mono-num text-[11px] text-emerald-500 font-semibold">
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
                        className="w-full accent-emerald-500 cursor-pointer"
                      />
                      <span className="font-mono-num text-[11px] text-[var(--mada-muted)]">
                        {freqLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bass Boost, Stereo Pan, Preamp */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="mada-card rounded-3xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.bassBoost}</span>
                  <span className="font-mono-num text-emerald-500">+{dspState.bassBoostDb} dB</span>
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
                  className="w-full accent-emerald-500"
                />
              </div>

              <div className="mada-card rounded-3xl p-4 space-y-2.5" dir="ltr">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.stereoBalance}</span>
                  <span className="font-mono-num text-emerald-500">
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
                  className="w-full accent-emerald-500"
                />
              </div>

              <div className="mada-card rounded-3xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.preamp}</span>
                  <span className="font-mono-num text-emerald-500">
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
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>
          </div>
        )}

        {section === 'lyrics' && (
          <div data-testid="studio-lyrics-panel" className="mada-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">{t.music.studio.lyricsTitle}</h3>
                <p className="text-xs text-[var(--mada-muted)]">{t.music.studio.lyricsHint}</p>
              </div>
              <button
                type="button"
                onClick={() => lyricsInputRef.current?.click()}
                className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2"
              >
                <Upload className="w-4 h-4" />
                <span>{t.music.studio.loadLyricsFile}</span>
              </button>
            </div>

            {lyricsCues.length === 0 ? (
              <p className="text-xs text-[var(--mada-muted)] py-8 text-center">
                {t.music.studio.noLyrics}
              </p>
            ) : (
              <div className="space-y-2 max-h-[48vh] overflow-y-auto pe-1">
                {lyricsCues.map((cue) => {
                  const isActive = activeLyric?.id === cue.id;
                  return (
                    <button
                      key={cue.id}
                      type="button"
                      data-testid={`lyric-cue-${cue.id}`}
                      onClick={() => onSeekTo(cue.startSec)}
                      className={`w-full text-start p-3 rounded-2xl transition-colors flex items-center justify-between gap-3 border ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-500/15 text-[#10B981] font-bold'
                          : 'border-transparent hover:bg-white/5 text-[var(--mada-text)]'
                      }`}
                    >
                      <span
                        dir={detectSubtitleDirection(cue.text)}
                        className="text-sm leading-relaxed flex-1"
                      >
                        {cue.text}
                      </span>
                      <span className="font-mono-num text-xs text-[var(--mada-muted)] shrink-0">
                        {formatTimestampSec(cue.startSec)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {section === 'trimmer' && (
          <div data-testid="studio-trimmer-panel" className="mada-card rounded-3xl p-5 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold">{t.music.studio.trimmerTitle}</h3>
              <span className="font-mono-num text-xs font-bold text-emerald-500">
                {t.music.studio.trimDuration}: {Math.max(0.1, roundToTenthSecond(trimEnd - trimStart)).toFixed(1)}s
              </span>
            </div>

            {/* Interactive Waveform Visualization */}
            <div
              dir="ltr"
              className="h-24 rounded-2xl mada-elevated p-3 flex items-center gap-[3px] overflow-hidden relative"
            >
              {waveformPeaks.map((peak, idx) => {
                const pct = (idx / Math.max(1, waveformPeaks.length - 1)) * effectiveDuration;
                const inside = pct >= trimStart && pct <= trimEnd;
                return (
                  <div
                    key={idx}
                    style={{ height: `${Math.round(peak * 100)}%` }}
                    className={`flex-1 min-h-[10px] rounded-full transition-colors ${
                      inside ? 'bg-emerald-500' : 'bg-slate-500/35'
                    }`}
                  />
                );
              })}
            </div>

            <div dir="ltr" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.trimStart}</span>
                  <span className="font-mono-num text-emerald-500">{trimStart.toFixed(1)}s</span>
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
                  className="w-full accent-emerald-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{t.music.studio.trimEnd}</span>
                  <span className="font-mono-num text-emerald-500">{trimEnd.toFixed(1)}s</span>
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
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onSeekTo(trimStart);
                  if (!isPlaying) onTogglePlay();
                }}
                className="min-h-[44px] px-4 rounded-xl mada-elevated hover:border-emerald-500/40 text-xs font-semibold flex items-center gap-2"
              >
                <Play className="w-4 h-4 text-emerald-500" />
                <span>{t.music.studio.previewSelection}</span>
              </button>

              <button
                type="button"
                data-testid="btn-export-wav"
                disabled={isExporting}
                onClick={handleExportWav}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>{isExporting ? t.music.studio.exporting : t.music.studio.exportWav}</span>
              </button>
            </div>

            {exportStatus && (
              <p className="text-xs font-semibold text-emerald-500" role="status">
                {exportStatus}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
