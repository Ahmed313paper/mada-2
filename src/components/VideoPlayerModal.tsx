import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Captions,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FastForward,
  Headphones,
  Info,
  Link2,
  ListMusic,
  Lock,
  Maximize,
  MoreVertical,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Share2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  SlidersVertical,
  Smartphone,
  Sun,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  AppLanguage,
  AspectRatioMode,
  AudioDspState,
  DoubleTapSeekSec,
  EqualizerPresetId,
  LongPressBoostSpeed,
  MediaItem,
  PlayerGestureSettings,
  ResumePlaybackState,
  SubtitleCue,
  VideoPlaylist,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, formatTimestampSec, resolveEmbedVideoUrl, validateStreamUrl } from '../utils/mediaLogic';
import {
  detectSubtitleDirection,
  getActiveCue,
  parseSubtitleOrLyricsFile,
} from '../utils/subtitleParser';
import {
  EQ_BAND_FREQUENCIES,
  DEFAULT_AUDIO_DSP_STATE,
  applyEqPreset,
} from '../utils/audioWavTrimmer';
import {
  ASPECT_CYCLE_ORDER,
  AUDIO_FADE_DURATION_SEC,
  GESTURE_LONG_PRESS_CANCEL_PX,
  HUD_AUTO_HIDE_MS,
  PLAYBACK_SPEED_PILLS,
  SLEEP_TIMER_OPTIONS,
  VideoBookmark,
  createVideoBookmark,
  cycleAspectMode,
  getResetPlaybackValues,
  isTouchInSystemEdgeDeadZone,
  removeVideoBookmark,
  resolveGestureAxisLock,
  resolveOppositeEdgeForTouchHalf,
  resolveSmartPreviousAction,
  sortVideoBookmarks,
  stepPrecisionSync,
} from '../utils/playerControls';
import { useMediaSession } from '../hooks/useMediaSession';
import {
  clearNativeMusicMediaSession,
  getNativeDeviceVolume,
  isNativeAndroidOrIOS,
  openNativeVideoPlayer,
  openVideoInSystemPlayer,
  setNativeDeviceVolume,
  setNativeImmersiveMode,
  setNativeScreenOrientation,
} from '../native/mediaScanner';
import { triggerSingleHaptic } from '../utils/haptics';

const BLACK_POSTER_DATA_URI =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=';

export interface ActivePlaylistQueue {
  playlistName: string;
  items: MediaItem[];
  index: number;
}

export type PlayerPopoverKind =
  | 'none'
  | 'audio'
  | 'subtitles'
  | 'more'
  | 'speed'
  | 'eq'
  | 'gestures';

export type PlayerDrawerSubModal =
  | 'none'
  | 'delete_next'
  | 'playlists'
  | 'speed_ff'
  | 'aspect'
  | 'stream'
  | 'bookmarks'
  | 'sleep'
  | 'info';

const PLAYER_STORAGE_KEYS = {
  shortcutsBar: 'mada_player_shortcuts_bar_v1',
  keepScreenOn: 'mada_player_keep_awake_v1',
  bookmarks: 'mada_video_bookmarks_v1',
};

interface VideoPlayerModalProps {
  item: MediaItem | null;
  initialState?: Partial<ResumePlaybackState> | null;
  playlistQueue?: ActivePlaylistQueue | null;
  playlists?: VideoPlaylist[];
  openPopover: PlayerPopoverKind;
  drawerSubModal?: PlayerDrawerSubModal;
  language: AppLanguage;
  gestureSettings: PlayerGestureSettings;
  dspState?: AudioDspState;
  onChangeDsp?: (next: AudioDspState) => void;
  onChangePopover: (next: PlayerPopoverKind) => void;
  onChangeDrawerSubModal?: (next: PlayerDrawerSubModal) => void;
  onUpdateGestureSettings: (next: PlayerGestureSettings) => void;
  onAddToExistingPlaylist?: (playlistId: string, videoIds: string[]) => void;
  onCreatePlaylistAndAdd?: (playlistName: string, videoIds: string[]) => void;
  onPlayPlaylist?: (playlist: VideoPlaylist, startIndex: number) => void;
  onSaveResume: (state: ResumePlaybackState) => void;
  onSelectPlaylistIndex?: (index: number) => void;
  onPlayStreamFromPlayer?: (url: string, title?: string) => void;
  onMinimizeToMiniPlayer: (item: MediaItem, currentTime: number, rate: number) => void;
  onDeleteAndNext?: (item: MediaItem) => Promise<void> | void;
  onHeadsetDisconnectPause?: () => void;
  onClose: () => void;
}

const BOOST_OPTIONS: LongPressBoostSpeed[] = [1.5, 2.0, 2.5, 3.0];
const SKIP_OPTIONS: DoubleTapSeekSec[] = [5, 10, 15, 30];
const EQ_PRESET_IDS: Exclude<EqualizerPresetId, 'custom'>[] = [
  'normal',
  'deep_bass',
  'lecture_clarity',
  'surround',
];

interface PlayerHudButtonProps {
  testId: string;
  label: string;
  active?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  className?: string;
}

/**
 * Player HUD action button with hybrid desktop hover + 450ms mobile long-press tooltip.
 */
const PlayerHudButton: React.FC<PlayerHudButtonProps> = ({
  testId,
  label,
  active = false,
  onClick,
  icon,
  className = '',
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

  useEffect(() => () => clearTimers(), []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse') return;
    longPressTriggeredRef.current = false;
    clearTimers();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setShowTooltip(true);
      autoHideTimerRef.current = window.setTimeout(() => setShowTooltip(false), 1800);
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
        aria-expanded={active}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onContextMenu={(e) => e.preventDefault()}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        className={className}
      >
        {icon}
      </button>

      {showTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-full mt-2 end-0 z-50 px-2.5 py-1.5 rounded-lg bg-zinc-900/95 text-white text-xs font-medium whitespace-nowrap shadow-lg border border-white/15"
        >
          {label}
        </div>
      )}
    </div>
  );
};

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  item,
  initialState,
  playlistQueue,
  playlists = [],
  openPopover,
  drawerSubModal = 'none',
  language,
  gestureSettings,
  dspState,
  onChangeDsp,
  onChangePopover,
  onChangeDrawerSubModal,
  onUpdateGestureSettings,
  onAddToExistingPlaylist,
  onCreatePlaylistAndAdd,
  onPlayPlaylist,
  onSaveResume,
  onSelectPlaylistIndex,
  onPlayStreamFromPlayer,
  onMinimizeToMiniPlayer,
  onDeleteAndNext,
  onHeadsetDisconnectPause,
  onClose,
}) => {
  const t = getTranslations(language);
  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const subInputRef = useRef<HTMLInputElement | null>(null);

  // Unified Web Audio Chain:
  // Source -> DelayNode -> BassShelf -> 5-Band EQ -> VolumeGain (up to 200%) -> FadeGain (120ms) -> Destination
  const audioCtxRef = useRef<AudioContext | null>(null);
  const delayNodeRef = useRef<DelayNode | null>(null);
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const gainNodeRef = useRef<GainNode | null>(null);
  const fadeGainNodeRef = useRef<GainNode | null>(null);
  const connectedVideoElRef = useRef<HTMLVideoElement | null>(null);
  const fadePauseTimerRef = useRef<number | null>(null);

  const [localDsp, setLocalDsp] = useState<AudioDspState>(dspState ?? DEFAULT_AUDIO_DSP_STATE);
  const activeDsp = dspState ?? localDsp;
  const updateDsp = (next: AudioDspState) => {
    setLocalDsp(next);
    onChangeDsp?.(next);
  };

  const [isPlaying, setIsPlaying] = useState(false);
  const [isFirstFrameReady, setIsFirstFrameReady] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialState?.positionSec || 0);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const [duration, setDuration] = useState(
    initialState?.durationSec || (item ? Math.max(1, item.durationMs / 1000) : 0)
  );
  const [playbackRate, setPlaybackRate] = useState(initialState?.playbackRate || 1);
  const [isBoosted, setIsBoosted] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);

  // MX-style visual, audio, HUD, and quick-row state
  const [volumePct, setVolumePct] = useState(100); // 0 to 200%
  const [audioDelaySec, setAudioDelaySec] = useState(initialState?.audioDelaySec ?? 0); // 0.0 to 2.0s
  const [brightnessPct, setBrightnessPct] = useState(100); // 10 to 100%
  const [aspectMode, setAspectMode] = useState<AspectRatioMode>('fit');
  const [zoomScale, setZoomScale] = useState(1); // 0.5 to 4.0
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [orientationMode, setOrientationMode] = useState<'landscape' | 'portrait'>('landscape');
  const [isLocked, setIsLocked] = useState(false);
  const [showUnlockButton, setShowUnlockButton] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isHudInteracting, setIsHudInteracting] = useState(false);
  const [isQuickRowCollapsed, setIsQuickRowCollapsed] = useState(false);

  // MX Three-Dots Side Drawer state (persisted Shortcuts Bar, Wake Lock & Bookmarks)
  const [showShortcutsBar, setShowShortcutsBar] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(PLAYER_STORAGE_KEYS.shortcutsBar);
      return saved === null ? true : JSON.parse(saved) !== false;
    } catch {
      return true;
    }
  });
  const [keepScreenOn, setKeepScreenOn] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(PLAYER_STORAGE_KEYS.keepScreenOn);
      return saved ? Boolean(JSON.parse(saved)) : false;
    } catch {
      return false;
    }
  });
  const [bookmarks, setBookmarks] = useState<VideoBookmark[]>(() => {
    try {
      const saved = localStorage.getItem(PLAYER_STORAGE_KEYS.bookmarks);
      return saved ? (JSON.parse(saved) as VideoBookmark[]) : [];
    } catch {
      return [];
    }
  });
  const [bookmarkLabelInput, setBookmarkLabelInput] = useState('');
  const [newPlaylistNameInput, setNewPlaylistNameInput] = useState('');
  const [drawerMoreExpanded, setDrawerMoreExpanded] = useState(false);
  const [sleepAtEndOfVideo, setSleepAtEndOfVideo] = useState(false);

  // Video resolution & Inline Stream Switcher
  const [videoDimensions, setVideoDimensions] = useState<{ w: number; h: number } | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [quickStreamInput, setQuickStreamInput] = useState('');
  const [quickStreamError, setQuickStreamError] = useState<string | null>(null);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Subtitles state
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(
    Boolean(initialState?.subtitlesEnabled)
  );
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [subtitleFontSize, setSubtitleFontSize] = useState(16);
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState(
    initialState?.subtitleOffsetSec ?? 0
  );
  const [subtitleBackdrop, setSubtitleBackdrop] = useState(true);

  // HUD feedback overlays & transient notice toast
  const [hudOverlay, setHudOverlay] = useState<{
    type: 'volume' | 'brightness' | 'seek' | 'ripple' | 'zoom';
    label: string;
    subLabel?: string;
    valuePct?: number;
    displayValue?: number;
    zone?: 'left' | 'center' | 'right';
    edge?: 'left' | 'right';
  } | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const [videoErrorInfo, setVideoErrorInfo] = useState<{
    code: number | null;
    codeName: string;
    message: string;
    hint: string;
  } | null>(null);
  const [showErrorDetails, setShowErrorDetails] = useState(false);

  const appliedInitialSeekRef = useRef(false);
  const hudTimerRef = useRef<number | null>(null);
  const hudAutoHideTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const unlockTimerRef = useRef<number | null>(null);
  const restoreOrientationTimerRef = useRef<number | null>(null);
  const wasPlayingBeforeDeleteConfirmRef = useRef(false);
  const suppressControlsOnNextItemRef = useRef(false);

  // Pointer / multi-touch gesture refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchInitialRef = useRef<{ dist: number; zoom: number } | null>(null);
  const gestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    zone: 'left' | 'center' | 'right';
    touchHalf: 'left' | 'right';
    mode: 'idle' | 'volume' | 'brightness' | 'seek' | 'pan' | 'boost';
    startVolume: number;
    startBrightness: number;
    startTimeSec: number;
    startPan: { x: number; y: number };
    pendingSeekSec: number | null;
    longPressTimer: number | null;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const hasTriggeredSpeedHapticRef = useRef(false);
  const lastSentDeviceVolRef = useRef<number | null>(null);

  const applyVolumePercent = (nextPct: number) => {
    const clamped = Math.max(0, Math.min(200, Math.round(nextPct)));
    setVolumePct(clamped);
    if (isNativeAndroidOrIOS()) {
      const hwPct = Math.max(0, Math.min(100, clamped));
      if (lastSentDeviceVolRef.current !== hwPct) {
        lastSentDeviceVolRef.current = hwPct;
        void setNativeDeviceVolume(hwPct);
      }
    }
  };

  const showTransientHud = (
    payload: {
      type: 'volume' | 'brightness' | 'seek' | 'ripple' | 'zoom';
      label: string;
      subLabel?: string;
      valuePct?: number;
      displayValue?: number;
      zone?: 'left' | 'center' | 'right';
      edge?: 'left' | 'right';
    },
    durationMs = 900
  ) => {
    setHudOverlay(payload);
    if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      setHudOverlay(null);
    }, durationMs);
  };

  const showNotice = (msg: string) => {
    setNoticeBanner(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNoticeBanner(null);
    }, 2800);
  };

  const scheduleAutoHideHud = () => {
    if (hudAutoHideTimerRef.current !== null) {
      window.clearTimeout(hudAutoHideTimerRef.current);
      hudAutoHideTimerRef.current = null;
    }
    if (
      isPlaying &&
      controlsVisible &&
      openPopover === 'none' &&
      drawerSubModal === 'none' &&
      !isLocked &&
      !isHudInteracting
    ) {
      hudAutoHideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        hudAutoHideTimerRef.current = null;
      }, HUD_AUTO_HIDE_MS);
    }
  };

  useEffect(() => {
    scheduleAutoHideHud();
    return () => {
      if (hudAutoHideTimerRef.current !== null) {
        window.clearTimeout(hudAutoHideTimerRef.current);
        hudAutoHideTimerRef.current = null;
      }
    };
  }, [isPlaying, controlsVisible, openPopover, drawerSubModal, isLocked, isHudInteracting]);

  const isPlayerOpen = Boolean(item);

  // Automatic Landscape Orientation & Immersive Fullscreen on Video Open, clean Portrait -> Unlock on Close
  useEffect(() => {
    if (!isPlayerOpen) return;

    if (restoreOrientationTimerRef.current !== null) {
      window.clearTimeout(restoreOrientationTimerRef.current);
      restoreOrientationTimerRef.current = null;
    }

    setOrientationMode('landscape');
    void clearNativeMusicMediaSession();
    void setNativeImmersiveMode(true);
    void setNativeScreenOrientation('landscape');

    try {
      const targetEl = playerRootRef.current ?? document.documentElement;
      const fsEl = targetEl as HTMLElement & {
        requestFullscreen?: () => Promise<void>;
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (typeof fsEl?.requestFullscreen === 'function') {
          fsEl
            .requestFullscreen()
            .then(() => void setNativeScreenOrientation('landscape'))
            .catch(() => undefined);
        } else if (typeof fsEl?.webkitRequestFullscreen === 'function') {
          fsEl
            .webkitRequestFullscreen()
            .then(() => void setNativeScreenOrientation('landscape'))
            .catch(() => undefined);
        }
      }
    } catch {
      // Ignore fullscreen restrictions
    }

    return () => {
      void setNativeImmersiveMode(false);
      void setNativeScreenOrientation('portrait');

      if (restoreOrientationTimerRef.current !== null) {
        window.clearTimeout(restoreOrientationTimerRef.current);
      }
      restoreOrientationTimerRef.current = window.setTimeout(() => {
        restoreOrientationTimerRef.current = null;
        void setNativeScreenOrientation('unlock');
      }, 220);

      try {
        const doc = document as Document & {
          fullscreenElement?: Element | null;
          exitFullscreen?: () => Promise<void>;
          webkitExitFullscreen?: () => Promise<void>;
        };
        if (doc.fullscreenElement) {
          if (typeof doc.exitFullscreen === 'function') {
            doc.exitFullscreen().catch(() => undefined);
          } else if (typeof doc.webkitExitFullscreen === 'function') {
            doc.webkitExitFullscreen().catch(() => undefined);
          }
        }
      } catch {
        // Ignore fullscreen exit errors
      }
    };
  }, [isPlayerOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYER_STORAGE_KEYS.shortcutsBar, JSON.stringify(showShortcutsBar));
    } catch {
      // ignore storage quota errors
    }
  }, [showShortcutsBar]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYER_STORAGE_KEYS.keepScreenOn, JSON.stringify(keepScreenOn));
    } catch {
      // ignore storage quota errors
    }
  }, [keepScreenOn]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYER_STORAGE_KEYS.bookmarks, JSON.stringify(bookmarks));
    } catch {
      // ignore storage quota errors
    }
  }, [bookmarks]);

  // Screen Wake Lock when Keep Screen On is toggled
  useEffect(() => {
    let cancelled = false;
    const releaseWakeLock = async () => {
      const sentinel = wakeLockSentinelRef.current;
      wakeLockSentinelRef.current = null;
      if (sentinel) {
        try {
          await sentinel.release();
        } catch {
          // ignore
        }
      }
    };

    const requestWakeLock = async () => {
      if (!keepScreenOn || !item || typeof navigator === 'undefined') return;
      const navWithWakeLock = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!navWithWakeLock.wakeLock || document.visibilityState !== 'visible') return;
      try {
        const sentinel = await navWithWakeLock.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => undefined);
        } else {
          wakeLockSentinelRef.current = sentinel;
        }
      } catch {
        // gracefully fallback on unsupported environments
      }
    };

    if (keepScreenOn && item) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }

    const onVisChange = () => {
      if (document.visibilityState === 'visible' && keepScreenOn && item) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisChange);
      releaseWakeLock();
    };
  }, [keepScreenOn, item?.id]);

  // Sync hardware device media volume (AudioManager.STREAM_MUSIC) on open & hardware volume button presses
  useEffect(() => {
    if (!isPlayerOpen || !isNativeAndroidOrIOS()) return;
    let active = true;

    void getNativeDeviceVolume().then((res) => {
      if (!active || !res) return;
      lastSentDeviceVolRef.current = res.percent;
      setVolumePct(res.percent);
    });

    const handleDeviceVolumeChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ percent?: number }>).detail;
      const pct = detail?.percent;
      if (typeof pct !== 'number' || !Number.isFinite(pct)) return;
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      // Avoid overwriting live vertical volume drag while finger is moving
      if (gestureRef.current?.mode === 'volume') return;
      lastSentDeviceVolRef.current = clamped;
      setVolumePct(clamped);
    };

    window.addEventListener('mada:deviceVolumeChanged', handleDeviceVolumeChanged);
    return () => {
      active = false;
      window.removeEventListener('mada:deviceVolumeChanged', handleDeviceVolumeChanged);
    };
  }, [isPlayerOpen]);

  useEffect(() => {
    return () => {
      if (fadePauseTimerRef.current !== null) window.clearTimeout(fadePauseTimerRef.current);
      if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
      if (hudAutoHideTimerRef.current !== null) window.clearTimeout(hudAutoHideTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (unlockTimerRef.current !== null) window.clearTimeout(unlockTimerRef.current);
      if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
      if (restoreOrientationTimerRef.current !== null) {
        window.clearTimeout(restoreOrientationTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!item) return;
    setIsFirstFrameReady(false);
    setScrubPreviewTime(null);
    setHasError(false);
    setVideoErrorInfo(null);
    setShowErrorDetails(false);
    setNoticeBanner(null);
    setVideoDimensions(null);
    setQuickStreamError(null);
    setBookmarkLabelInput('');
    setNewPlaylistNameInput('');
    if (suppressControlsOnNextItemRef.current) {
      suppressControlsOnNextItemRef.current = false;
      setControlsVisible(false);
    } else {
      setControlsVisible(true);
    }
    setIsHudInteracting(false);
    appliedInitialSeekRef.current = false;
    const startSec = initialState?.positionSec ?? 0;
    const startRate = initialState?.playbackRate ?? 1;
    const startSubs = Boolean(initialState?.subtitlesEnabled);
    const startSubOffset = initialState?.subtitleOffsetSec ?? 0;
    const startAudioDelay = initialState?.audioDelaySec ?? 0;

    setCurrentTime(startSec);
    setPlaybackRate(startRate);
    setSubtitlesEnabled(startSubs);
    setSubtitleOffsetSec(startSubOffset);
    setAudioDelaySec(startAudioDelay);
    setDuration(initialState?.durationSec || Math.max(1, item.durationMs / 1000));
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setAspectMode('fit');
    setIsLocked(false);
    onChangePopover('none');
    onChangeDrawerSubModal?.('none');

    if (item.defaultSrt) {
      setSubtitleCues(parseSubtitleOrLyricsFile(item.defaultSrt, 'default.srt'));
    } else {
      setSubtitleCues([]);
    }
  }, [
    item?.id,
    item?.uri,
    initialState?.positionSec,
    initialState?.playbackRate,
    initialState?.subtitlesEnabled,
    initialState?.subtitleOffsetSec,
    initialState?.audioDelaySec,
  ]);

  const ensureVideoAudioGraph = (el: HTMLVideoElement) => {
    if (connectedVideoElRef.current === el && audioCtxRef.current) {
      return {
        ctx: audioCtxRef.current,
        delay: delayNodeRef.current,
        bassFilter: bassFilterRef.current,
        eqFilters: eqFiltersRef.current,
        gain: gainNodeRef.current,
        fadeGain: fadeGainNodeRef.current,
      };
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaElementSource(el);
      const delay = ctx.createDelay(3.0);

      const bassFilter = ctx.createBiquadFilter();
      bassFilter.type = 'lowshelf';
      bassFilter.frequency.value = 95;
      bassFilter.gain.value = activeDsp.bassBoostDb;

      const eqFilters = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : idx === 4 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = activeDsp.bands[idx] ?? 0;
        return filter;
      });

      const gain = ctx.createGain();
      const fadeGain = ctx.createGain();
      fadeGain.gain.value = 1;

      source.connect(delay);
      delay.connect(bassFilter);
      let head: AudioNode = bassFilter;
      for (const f of eqFilters) {
        head.connect(f);
        head = f;
      }
      head.connect(gain);
      gain.connect(fadeGain);
      fadeGain.connect(ctx.destination);

      delayNodeRef.current = delay;
      bassFilterRef.current = bassFilter;
      eqFiltersRef.current = eqFilters;
      gainNodeRef.current = gain;
      fadeGainNodeRef.current = fadeGain;
      connectedVideoElRef.current = el;

      return { ctx, delay, bassFilter, eqFilters, gain, fadeGain };
    } catch {
      return null;
    }
  };

  // Apply volume (0%-200%), DelayNode sync (0-2.0s), and 5-band Equalizer DSP
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !item) return;
    const clampedVol = Math.max(0, Math.min(200, volumePct));
    const clampedDelay = Math.max(0, Math.min(2.0, audioDelaySec));
    const hasCustomEq =
      activeDsp.preset !== 'normal' ||
      activeDsp.bassBoostDb > 0 ||
      activeDsp.bands.some((b) => b !== 0);

    const shouldUseGraph =
      !item.isStream || clampedVol > 100 || clampedDelay > 0 || hasCustomEq;

    const graph = shouldUseGraph
      ? ensureVideoAudioGraph(el)
      : connectedVideoElRef.current === el && audioCtxRef.current
        ? {
            ctx: audioCtxRef.current,
            delay: delayNodeRef.current,
            bassFilter: bassFilterRef.current,
            eqFilters: eqFiltersRef.current,
            gain: gainNodeRef.current,
            fadeGain: fadeGainNodeRef.current,
          }
        : null;

    // On native Android, keep <video> at 100% unmuted so hardware AudioManager.STREAM_MUSIC controls true volume
    if (isNativeAndroidOrIOS()) {
      el.muted = false;
      el.volume = 1;
      if (clampedVol <= 100) {
        if (graph?.gain) {
          graph.gain.gain.setTargetAtTime(1, graph.ctx.currentTime, 0.015);
        }
      } else if (graph?.gain) {
        if (graph.ctx.state === 'suspended') {
          graph.ctx.resume().catch(() => undefined);
        }
        graph.gain.gain.setTargetAtTime(clampedVol / 100, graph.ctx.currentTime, 0.015);
      }
    } else if (clampedVol <= 100) {
      el.volume = clampedVol / 100;
      if (graph?.gain) {
        graph.gain.gain.setTargetAtTime(1, graph.ctx.currentTime, 0.015);
      }
    } else {
      el.volume = 1;
      if (graph?.gain) {
        if (graph.ctx.state === 'suspended') {
          graph.ctx.resume().catch(() => undefined);
        }
        graph.gain.gain.setTargetAtTime(clampedVol / 100, graph.ctx.currentTime, 0.015);
      }
    }

    if (graph?.delay) {
      if (graph.ctx.state === 'suspended' && clampedDelay > 0) {
        graph.ctx.resume().catch(() => undefined);
      }
      graph.delay.delayTime.setTargetAtTime(clampedDelay, graph.ctx.currentTime, 0.015);
    }

    if (graph?.bassFilter && graph.eqFilters.length > 0) {
      if (graph.ctx.state === 'suspended' && hasCustomEq) {
        graph.ctx.resume().catch(() => undefined);
      }
      graph.bassFilter.gain.setTargetAtTime(activeDsp.bassBoostDb, graph.ctx.currentTime, 0.015);
      graph.eqFilters.forEach((filter, idx) => {
        filter.gain.setTargetAtTime(activeDsp.bands[idx] ?? 0, graph.ctx.currentTime, 0.015);
      });
    }
  }, [volumePct, audioDelaySec, activeDsp, item?.id, item?.isStream]);

  // Listen for native Picture-in-Picture state changes
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const onEnterPip = () => setIsPipActive(true);
    const onLeavePip = () => setIsPipActive(false);
    el.addEventListener('enterpictureinpicture', onEnterPip);
    el.addEventListener('leavepictureinpicture', onLeavePip);
    return () => {
      el.removeEventListener('enterpictureinpicture', onEnterPip);
      el.removeEventListener('leavepictureinpicture', onLeavePip);
    };
  }, [item?.id]);

  // Keep playbackRate synced (including long-press speed boost)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = isBoosted ? gestureSettings.longPressSpeed : playbackRate;
  }, [playbackRate, isBoosted, gestureSettings.longPressSpeed]);

  // Sleep Timer Countdown -> Fades out & pauses when timer hits 0
  useEffect(() => {
    if (sleepRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          const el = videoRef.current;
          if (el && !el.paused) {
            fadeOutAndPauseVideo(el, el.currentTime);
          }
          showNotice(t.player.sleepTimerEnded);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec > 0]);

  const activeSubtitleCue = useMemo(() => {
    if (!subtitlesEnabled) return null;
    if (subtitleCues.length > 0) {
      return getActiveCue(subtitleCues, currentTime, subtitleOffsetSec);
    }
    return null;
  }, [subtitlesEnabled, subtitleCues, currentTime, subtitleOffsetSec]);

  const subtitleDisplayText = activeSubtitleCue?.text || t.player.subtitleSampleLine;
  const subtitleDirection = detectSubtitleDirection(subtitleDisplayText);

  const currentItemBookmarks = useMemo(
    () => (item ? sortVideoBookmarks(bookmarks, item.id) : []),
    [bookmarks, item?.id]
  );

  const persistSnapshot = (
    posSec?: number,
    durSec?: number,
    rate?: number,
    subs?: boolean,
    subOffset?: number,
    audioDelay?: number
  ) => {
    if (!item) return;
    const el = videoRef.current;
    const position = posSec ?? (el ? el.currentTime : currentTime);
    const total =
      durSec ?? (el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration);
    onSaveResume({
      mediaId: item.id,
      title: item.title,
      uri: item.uri,
      folderPath: item.folderPath,
      positionSec: Math.max(0, position),
      durationSec: Math.max(1, total),
      playbackRate: rate ?? playbackRate,
      subtitlesEnabled: subs ?? subtitlesEnabled,
      subtitleOffsetSec: subOffset ?? subtitleOffsetSec,
      audioDelaySec: audioDelay ?? audioDelaySec,
      updatedAt: Date.now(),
      isStream: item.isStream,
      mimeType: item.mimeType,
    });
  };

  const fadeInAndPlayVideo = (el: HTMLVideoElement) => {
    if (fadePauseTimerRef.current !== null) {
      window.clearTimeout(fadePauseTimerRef.current);
      fadePauseTimerRef.current = null;
    }
    const graph = !item?.isStream ? ensureVideoAudioGraph(el) : null;
    if (graph?.fadeGain) {
      if (graph.ctx.state === 'suspended') {
        graph.ctx.resume().catch(() => undefined);
      }
      const now = graph.ctx.currentTime;
      graph.fadeGain.gain.cancelScheduledValues(now);
      graph.fadeGain.gain.setValueAtTime(0.001, now);
      graph.fadeGain.gain.linearRampToValueAtTime(1.0, now + AUDIO_FADE_DURATION_SEC);
    } else if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => undefined);
    }
    el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
  };

  const fadeOutAndPauseVideo = (el: HTMLVideoElement, snapshotPos?: number) => {
    if (fadePauseTimerRef.current !== null) {
      window.clearTimeout(fadePauseTimerRef.current);
      fadePauseTimerRef.current = null;
    }
    const ctx = audioCtxRef.current;
    const fadeGain = fadeGainNodeRef.current;
    if (
      connectedVideoElRef.current === el &&
      ctx &&
      fadeGain &&
      ctx.state === 'running' &&
      !el.paused
    ) {
      const now = ctx.currentTime;
      fadeGain.gain.cancelScheduledValues(now);
      fadeGain.gain.setValueAtTime(Math.max(0.001, fadeGain.gain.value), now);
      fadeGain.gain.linearRampToValueAtTime(0.0001, now + AUDIO_FADE_DURATION_SEC);
      setIsPlaying(false);
      fadePauseTimerRef.current = window.setTimeout(() => {
        fadePauseTimerRef.current = null;
        el.pause();
        if (fadeGainNodeRef.current && audioCtxRef.current) {
          fadeGainNodeRef.current.gain.setValueAtTime(1.0, audioCtxRef.current.currentTime);
        }
        persistSnapshot(snapshotPos ?? el.currentTime);
      }, Math.round(AUDIO_FADE_DURATION_SEC * 1000));
    } else {
      el.pause();
      setIsPlaying(false);
      persistSnapshot(snapshotPos ?? el.currentTime);
    }
  };

  const hasNextInPlaylist = Boolean(
    playlistQueue && playlistQueue.index + 1 < playlistQueue.items.length
  );
  const hasPrevInPlaylist = Boolean(playlistQueue && playlistQueue.index > 0);

  const handleSmartPrevious = () => {
    scheduleAutoHideHud();
    const el = videoRef.current;
    const nowSec = el ? el.currentTime : currentTime;
    const action = resolveSmartPreviousAction(nowSec, hasPrevInPlaylist);
    if (action === 'restart') {
      if (el) el.currentTime = 0;
      setCurrentTime(0);
      persistSnapshot(0);
      showTransientHud({
        type: 'seek',
        label: '00:00',
        subLabel: t.player.prevSmart,
      });
    } else if (hasPrevInPlaylist && playlistQueue && onSelectPlaylistIndex) {
      onSelectPlaylistIndex(playlistQueue.index - 1);
    }
  };

  useMediaSession({
    enabled: Boolean(item),
    activeItem: item,
    isPlaying,
    headsetPauseOnDisconnect: gestureSettings.headsetPauseOnDisconnect,
    seekStepSec: gestureSettings.doubleTapSeekSec,
    onPlay: () => {
      const el = videoRef.current;
      if (el && el.paused) {
        fadeInAndPlayVideo(el);
      }
    },
    onPause: () => {
      const el = videoRef.current;
      if (el && !el.paused) {
        fadeOutAndPauseVideo(el, el.currentTime);
      }
    },
    onSeekBy: (delta) => {
      const el = videoRef.current;
      if (!el) return;
      const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const next = Math.max(0, Math.min(maxDur, el.currentTime + delta));
      el.currentTime = next;
      setCurrentTime(next);
      persistSnapshot(next, maxDur);
    },
    onNext:
      hasNextInPlaylist && playlistQueue && onSelectPlaylistIndex
        ? () => onSelectPlaylistIndex(playlistQueue.index + 1)
        : undefined,
    onPrev: handleSmartPrevious,
    onHeadsetDisconnectPause,
  });

  if (!item) return null;

  const embedStreamUrl = item.isStream ? resolveEmbedVideoUrl(item.uri) : null;

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDuration(el.duration);
    }
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      setVideoDimensions({ w: el.videoWidth, h: el.videoHeight });
    }
    el.playbackRate = playbackRate;
    if (
      !appliedInitialSeekRef.current &&
      initialState?.positionSec &&
      initialState.positionSec > 0
    ) {
      const target = Math.min(initialState.positionSec, Math.max(0, (el.duration || 1) - 0.1));
      el.currentTime = target;
      setCurrentTime(target);
    }
    appliedInitialSeekRef.current = true;
    fadeInAndPlayVideo(el);
  };

  const handleTogglePlay = () => {
    scheduleAutoHideHud();
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      fadeInAndPlayVideo(el);
    } else {
      fadeOutAndPauseVideo(el, el.currentTime);
    }
  };

  const handleSeekBy = (delta: number) => {
    const el = videoRef.current;
    if (!el) return;
    const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const next = Math.max(0, Math.min(maxDur, el.currentTime + delta));
    el.currentTime = next;
    setCurrentTime(next);
    persistSnapshot(next, maxDur);
  };

  const handleRangeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    scheduleAutoHideHud();
    const next = Number(e.target.value);
    const el = videoRef.current;
    if (el) {
      el.currentTime = next;
    }
    setCurrentTime(next);
    persistSnapshot(next);
  };

  const handleSelectSpeed = (rate: number) => {
    setPlaybackRate(rate);
    persistSnapshot(undefined, undefined, rate);
  };

  const handleToggleSubtitles = () => {
    const nextSubs = !subtitlesEnabled;
    setSubtitlesEnabled(nextSubs);
    persistSnapshot(undefined, undefined, undefined, nextSubs);
  };

  const handleSubtitleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('utf-8').decode(buffer);
    const parsed = parseSubtitleOrLyricsFile(text, file.name);
    setSubtitleCues(parsed);
    setSubtitlesEnabled(true);
    persistSnapshot(undefined, undefined, undefined, true);
    e.target.value = '';
  };

  const handleTogglePip = async () => {
    scheduleAutoHideHud();
    const el = videoRef.current;
    if (!el || embedStreamUrl || typeof document === 'undefined') {
      showNotice(t.player.pipUnsupported);
      return;
    }
    try {
      const doc = document as Document & {
        pictureInPictureEnabled?: boolean;
        pictureInPictureElement?: Element | null;
        exitPictureInPicture?: () => Promise<void>;
      };
      if (doc.pictureInPictureElement === el && doc.exitPictureInPicture) {
        await doc.exitPictureInPicture();
        setIsPipActive(false);
        return;
      }
      const pipVideo = el as HTMLVideoElement & {
        requestPictureInPicture?: () => Promise<unknown>;
      };
      if (doc.pictureInPictureEnabled && pipVideo.requestPictureInPicture) {
        await pipVideo.requestPictureInPicture();
        setIsPipActive(true);
      } else {
        showNotice(t.player.pipUnsupported);
      }
    } catch {
      showNotice(t.player.pipUnsupported);
    }
  };

  const handleToggleOrientation = () => {
    scheduleAutoHideHud();
    const next = orientationMode === 'landscape' ? 'portrait' : 'landscape';
    setOrientationMode(next);
    showNotice(next === 'portrait' ? t.player.portraitMode : t.player.landscapeMode);
    void setNativeScreenOrientation(next);
  };

  const aspectLabels: Record<AspectRatioMode, string> = {
    fit: t.player.aspectFit,
    fill: t.player.aspectFill,
    crop: t.player.aspectCrop,
    stretch: t.player.aspectStretch,
  };

  const handleCycleAspect = () => {
    scheduleAutoHideHud();
    const next = cycleAspectMode(aspectMode);
    setAspectMode(next);
    if (next === 'fit') {
      setZoomScale(1);
      setPanOffset({ x: 0, y: 0 });
    }
    showTransientHud({
      type: 'zoom',
      label: aspectLabels[next],
      subLabel: next === 'crop' ? '125%' : undefined,
    });
  };

  const openDrawerSubModal = (target: PlayerDrawerSubModal) => {
    setControlsVisible(true);
    onChangeDrawerSubModal?.(target);
  };

  const handleOpenDeleteNextConfirm = () => {
    const el = videoRef.current;
    wasPlayingBeforeDeleteConfirmRef.current = Boolean(el && !el.paused);
    if (el && !el.paused) {
      el.pause();
      setIsPlaying(false);
    }
    openDrawerSubModal('delete_next');
  };

  const handleCancelDeleteNext = () => {
    onChangeDrawerSubModal?.('none');
    if (wasPlayingBeforeDeleteConfirmRef.current) {
      wasPlayingBeforeDeleteConfirmRef.current = false;
      const el = videoRef.current;
      if (el && el.paused) {
        fadeInAndPlayVideo(el);
      }
    }
  };

  const handleConfirmDeleteNext = () => {
    if (!item) return;
    wasPlayingBeforeDeleteConfirmRef.current = false;
    suppressControlsOnNextItemRef.current = true;
    onChangeDrawerSubModal?.('none');
    onChangePopover('none');
    setControlsVisible(false);
    void onDeleteAndNext?.(item);
  };

  const handleSaveBookmark = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!item) return;
    const el = videoRef.current;
    const pos = el ? el.currentTime : currentTime;
    const fallbackLabel = `${t.player.drawerBookmark} ${formatTimestampSec(pos)}`;
    const nextBm = createVideoBookmark(item.id, pos, bookmarkLabelInput || fallbackLabel);
    setBookmarks((prev) => [...prev, nextBm]);
    setBookmarkLabelInput('');
    showNotice(`${t.player.savedBookmarkToast} (${formatTimestampSec(nextBm.timeSec)})`);
  };

  const handleJumpToBookmark = (bm: VideoBookmark) => {
    const el = videoRef.current;
    if (el) {
      el.currentTime = bm.timeSec;
    }
    setCurrentTime(bm.timeSec);
    persistSnapshot(bm.timeSec);
    onChangeDrawerSubModal?.('none');
    onChangePopover('none');
  };

  const handleDeleteBookmark = (bmId: string) => {
    setBookmarks((prev) => removeVideoBookmark(prev, bmId));
  };

  const handleShareVideo = async () => {
    if (!item) return;
    const shareText = item.isStream ? item.uri : `${item.title} — مَدى • MADA`;
    try {
      const navWithShare = navigator as Navigator & {
        share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
      };
      if (navWithShare.share) {
        await navWithShare.share({
          title: item.title,
          text: shareText,
          url: item.isStream ? item.uri : window.location.href,
        });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.isStream ? item.uri : shareText);
      }
      showNotice(t.player.shareCopiedToast);
    } catch {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(item.isStream ? item.uri : shareText).catch(() => undefined);
      }
      showNotice(t.player.shareCopiedToast);
    }
  };

  const handleResetPlayerSettings = () => {
    const defaults = getResetPlaybackValues();
    setPlaybackRate(defaults.playbackRate);
    setZoomScale(defaults.zoomScale);
    setPanOffset(defaults.panOffset);
    setAspectMode(defaults.aspectMode);
    setSubtitleOffsetSec(defaults.subtitleOffsetSec);
    setAudioDelaySec(defaults.audioDelaySec);
    persistSnapshot(
      undefined,
      undefined,
      defaults.playbackRate,
      undefined,
      defaults.subtitleOffsetSec,
      defaults.audioDelaySec
    );
    showNotice(t.player.resetDoneToast);
  };

  const handlePlayQuickStream = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateStreamUrl(quickStreamInput);
    if (!validation.valid || !validation.normalizedUrl) {
      setQuickStreamError(t.streamModal.errors[validation.errorKey || 'malformed']);
      return;
    }
    setQuickStreamError(null);
    onChangeDrawerSubModal?.('none');
    onChangePopover('none');
    if (onPlayStreamFromPlayer) {
      onPlayStreamFromPlayer(validation.normalizedUrl);
    }
    setQuickStreamInput('');
  };

  const handleClosePlayer = () => {
    if (fadePauseTimerRef.current !== null) {
      window.clearTimeout(fadePauseTimerRef.current);
      fadePauseTimerRef.current = null;
    }
    const el = videoRef.current;
    const pos = el ? el.currentTime : currentTime;
    if (el && !el.paused) {
      el.pause();
    }
    persistSnapshot(pos);
    onClose();
  };

  const handleMinimize = () => {
    if (fadePauseTimerRef.current !== null) {
      window.clearTimeout(fadePauseTimerRef.current);
      fadePauseTimerRef.current = null;
    }
    const el = videoRef.current;
    const pos = el ? el.currentTime : currentTime;
    if (el && !el.paused) {
      el.pause();
    }
    persistSnapshot(pos);
    onChangePopover('none');
    onMinimizeToMiniPlayer(item, pos, playbackRate);
  };

  const readSafeAreaTopPx = (): number => {
    try {
      const raw = getComputedStyle(document.documentElement).getPropertyValue('--mada-sat');
      const parsed = parseFloat(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  };

  // Multi-zone gesture handlers on physical LTR video stage
  const getStageZone = (clientX: number): { zone: 'left' | 'center' | 'right'; touchHalf: 'left' | 'right' } => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return { zone: 'center', touchHalf: 'right' };
    const rel = (clientX - rect.left) / rect.width;
    const touchHalf: 'left' | 'right' = rel >= 0.5 ? 'right' : 'left';
    if (rel < 0.33) return { zone: 'left', touchHalf };
    if (rel > 0.67) return { zone: 'right', touchHalf };
    return { zone: 'center', touchHalf };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Top & bottom system edge dead-zone so Android notification shade & system gestures pass through
    if (
      isTouchInSystemEdgeDeadZone(
        e.clientY,
        typeof window !== 'undefined' ? window.innerHeight : 0,
        readSafeAreaTopPx()
      )
    ) {
      return;
    }

    if (isLocked) {
      setShowUnlockButton(true);
      if (unlockTimerRef.current !== null) window.clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = window.setTimeout(() => setShowUnlockButton(false), 3000);
      return;
    }

    setIsHudInteracting(true);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-finger pinch start
    if (activePointersRef.current.size === 2) {
      if (gestureRef.current?.longPressTimer) {
        window.clearTimeout(gestureRef.current.longPressTimer);
        gestureRef.current.longPressTimer = null;
      }
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchInitialRef.current = { dist: Math.max(10, dist), zoom: zoomScale };
      return;
    }

    hasTriggeredSpeedHapticRef.current = false;
    const { zone, touchHalf } = getStageZone(e.clientX);
    const longPressTimer = window.setTimeout(() => {
      if (gestureRef.current && gestureRef.current.mode === 'idle') {
        gestureRef.current.mode = 'boost';
        gestureRef.current.longPressTimer = null;
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        if (!hasTriggeredSpeedHapticRef.current) {
          hasTriggeredSpeedHapticRef.current = true;
          triggerSingleHaptic();
        }
        setIsBoosted(true);
        setControlsVisible(false);
        onChangePopover('none');
        onChangeDrawerSubModal?.('none');
      }
    }, 350);

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      zone,
      touchHalf,
      mode: 'idle',
      startVolume: Math.min(100, volumePct),
      startBrightness: brightnessPct,
      startTimeSec: videoRef.current?.currentTime ?? currentTime,
      startPan: { ...panOffset },
      pendingSeekSec: null,
      longPressTimer,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked) return;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch-to-Zoom (50% to 400%)
    if (activePointersRef.current.size === 2 && pinchInitialRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = Math.max(
        0.5,
        Math.min(4.0, pinchInitialRef.current.zoom * (dist / pinchInitialRef.current.dist))
      );
      setZoomScale(nextZoom);
      showTransientHud({
        type: 'zoom',
        label: `${Math.round(nextZoom * 100)}%`,
      });
      return;
    }

    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.mode === 'boost') return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dist = Math.hypot(dx, dy);

    if (g.mode === 'idle') {
      // Cancel long-press 2x immediately if pointer moves > 10px
      if (dist > GESTURE_LONG_PRESS_CANCEL_PX && g.longPressTimer !== null) {
        window.clearTimeout(g.longPressTimer);
        g.longPressTimer = null;
      }

      // Deterministic axis lock at 12px displacement
      const lockedAxis = resolveGestureAxisLock(dx, dy);
      if (!lockedAxis) return;

      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = null;

      if (zoomScale > 1.03) {
        g.mode = 'pan';
      } else if (lockedAxis === 'horizontal') {
        g.mode = 'seek';
      } else {
        if (g.touchHalf === 'right' || gestureSettings.leftDragLowersVolume) {
          g.mode = 'volume';
        } else {
          g.mode = 'brightness';
        }
      }
    }

    const stageRect = stageRef.current?.getBoundingClientRect();
    const stageH = Math.max(240, stageRect?.height || 400);
    const stageW = Math.max(300, stageRect?.width || 600);

    if (g.mode === 'pan') {
      setPanOffset({
        x: Math.max(-300, Math.min(300, g.startPan.x + dx)),
        y: Math.max(-240, Math.min(240, g.startPan.y + dy)),
      });
    } else if (g.mode === 'volume') {
      const deltaPct = Math.round((-dy / (stageH * 0.65)) * 100);
      const nextVol = Math.max(0, Math.min(100, g.startVolume + deltaPct));
      applyVolumePercent(nextVol);
      showTransientHud({
        type: 'volume',
        label: `${nextVol}`,
        displayValue: nextVol,
        valuePct: nextVol,
        edge: resolveOppositeEdgeForTouchHalf(g.touchHalf),
      });
    } else if (g.mode === 'brightness') {
      const deltaPct = Math.round((-dy / (stageH * 0.65)) * 90);
      const nextBright = Math.max(10, Math.min(100, g.startBrightness + deltaPct));
      setBrightnessPct(nextBright);
      showTransientHud({
        type: 'brightness',
        label: `${nextBright}`,
        displayValue: nextBright,
        valuePct: nextBright,
        edge: resolveOppositeEdgeForTouchHalf(g.touchHalf),
      });
    } else if (g.mode === 'seek') {
      const maxDur = Math.max(1, duration);
      const deltaSec = Math.round((dx / stageW) * Math.min(120, Math.max(20, maxDur)));
      const targetSec = Math.max(0, Math.min(maxDur, g.startTimeSec + deltaSec));
      g.pendingSeekSec = targetSec;
      setScrubPreviewTime(targetSec);
      const sign = deltaSec >= 0 ? '+' : '-';
      showTransientHud({
        type: 'seek',
        label: formatTimestampSec(targetSec),
        subLabel: `[${sign}${formatTimestampSec(Math.abs(deltaSec))}]`,
      });
    }

    g.lastX = e.clientX;
    g.lastY = e.clientY;
  };

  const handleStagePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchInitialRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setIsHudInteracting(false);
    }

    if (isLocked) return;

    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;

    if (g.longPressTimer !== null) {
      window.clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }
    hasTriggeredSpeedHapticRef.current = false;

    if (g.mode === 'boost') {
      setIsBoosted(false);
      gestureRef.current = null;
      return;
    }

    if (g.mode === 'seek') {
      const target = g.pendingSeekSec;
      setScrubPreviewTime(null);
      if (target !== null) {
        if (videoRef.current) {
          videoRef.current.currentTime = target;
        }
        setCurrentTime(target);
        persistSnapshot(target);
      }
      gestureRef.current = null;
      return;
    }

    // Tap detection: separate 240ms delayed single-tap HUD toggle from double-tap seeking
    // so double-tap seek keeps full-screen completely clean without popping up top/bottom bars.
    if (g.mode === 'idle') {
      if (openPopover !== 'none') {
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        onChangePopover('none');
        gestureRef.current = null;
        return;
      }
      const now = Date.now();
      const prevTap = lastTapRef.current;
      if (prevTap && now - prevTap.time < 240 && prevTap.zone === g.zone) {
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        const skip = gestureSettings.doubleTapSeekSec;
        if (g.zone === 'center') {
          handleTogglePlay();
          showTransientHud({
            type: 'ripple',
            label: isPlaying ? t.player.pause : t.player.play,
            zone: 'center',
          });
        } else if (g.zone === 'right') {
          handleSeekBy(skip);
          showTransientHud({
            type: 'ripple',
            label: `+${skip}s`,
            zone: 'right',
          });
        } else {
          handleSeekBy(-skip);
          showTransientHud({
            type: 'ripple',
            label: `-${skip}s`,
            zone: 'left',
          });
        }
      } else {
        lastTapRef.current = { time: now, zone: g.zone };
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
        }
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          setControlsVisible((v) => !v);
        }, 240);
      }
    }

    gestureRef.current = null;
  };

  const aspectObjectClass =
    aspectMode === 'fill' || aspectMode === 'crop'
      ? 'object-cover'
      : aspectMode === 'stretch'
        ? 'object-fill'
        : 'object-contain';

  const effectiveZoom = aspectMode === 'crop' ? Math.max(zoomScale, 1.25) : zoomScale;
  const togglePopover = (target: PlayerPopoverKind) => {
    setControlsVisible(true);
    onChangePopover(openPopover === target ? 'none' : target);
  };

  const BackArrowIcon = language === 'ar' ? ArrowRight : ArrowLeft;
  const QuickCollapseIcon = isQuickRowCollapsed
    ? language === 'ar'
      ? ChevronLeft
      : ChevronRight
    : language === 'ar'
      ? ChevronRight
      : ChevronLeft;

  const displayedTimeSec = scrubPreviewTime !== null ? scrubPreviewTime : currentTime;
  const progressPct = Math.min(
    100,
    Math.max(0, (displayedTimeSec / Math.max(1, duration)) * 100)
  );
  const hudVisible = !isLocked && controlsVisible && !isBoosted;
  const isScrubbingWithHiddenHud = !isLocked && !hudVisible && scrubPreviewTime !== null;

  return (
    <div
      ref={playerRootRef}
      data-testid="video-player-modal"
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 w-full h-[100dvh] z-50 bg-black text-white overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      <input
        ref={subInputRef}
        data-testid="input-subtitle-file"
        type="file"
        accept=".srt,.vtt,.txt"
        onChange={handleSubtitleFileUpload}
        className="hidden"
      />

      {/* 1. FULL-BLEED EDGE-TO-EDGE VIDEO & GESTURE STAGE (Physical LTR Coordinate Space) */}
      <div
        ref={stageRef}
        dir="ltr"
        data-testid="video-gesture-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUpOrCancel}
        onPointerCancel={handleStagePointerUpOrCancel}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute inset-0 w-full h-full flex items-center justify-center overflow-hidden bg-black touch-none select-none"
      >
        {embedStreamUrl ? (
          <div
            className="flex items-center justify-center transition-all duration-200 w-full h-full overflow-hidden bg-black"
            style={{
              filter: `brightness(${brightnessPct}%)`,
            }}
          >
            <iframe
              data-testid="video-embed-iframe"
              src={embedStreamUrl}
              title={item.title}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0 bg-black"
              style={{
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${effectiveZoom})`,
              }}
            />
          </div>
        ) : hasError ? (
          <div
            data-testid="player-error-panel"
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            className="px-6 text-center max-w-lg space-y-3 z-20"
          >
            <p className="text-sm text-rose-400 font-semibold">{t.player.streamError}</p>
            {videoErrorInfo?.hint && (
              <p className="text-xs text-amber-300/90 leading-relaxed">{videoErrorInfo.hint}</p>
            )}
            {isNativeAndroidOrIOS() && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="player-open-native-media3"
                  onClick={() => {
                    void openNativeVideoPlayer({
                      contentUri: item.contentUri,
                      filePath: item.filePath,
                      uri: item.uri,
                      title: item.title,
                      mimeType: item.mimeType,
                      startTimeSec: currentTime,
                      playbackRate,
                      subtitleText: item.defaultSrt,
                      trackId: item.id,
                    }).then((res) => {
                      if (res && res.closed) {
                        if (typeof res.positionSec === 'number') {
                          const nextPos = res.ended ? 0 : res.positionSec;
                          persistSnapshot(nextPos, res.durationSec, res.playbackRate);
                        }
                        onClose();
                      }
                    });
                  }}
                  className="px-4 py-2 rounded-full bg-[#10B981] text-white text-xs font-semibold hover:bg-emerald-500 transition-colors"
                >
                  {language === 'ar' ? 'تشغيل بالمشغّل الأصلي (Media3)' : 'Play in Native Media3 Player'}
                </button>
                <button
                  type="button"
                  data-testid="player-open-system-player"
                  onClick={() => {
                    void openVideoInSystemPlayer({
                      contentUri: item.contentUri,
                      filePath: item.filePath,
                      uri: item.uri,
                      mimeType: item.mimeType,
                    });
                  }}
                  className="px-4 py-2 rounded-full bg-zinc-800 border border-white/15 text-white text-xs font-semibold hover:bg-zinc-700 transition-colors"
                >
                  {language === 'ar' ? 'فتح بمشغّل النظام' : 'Open in System Player'}
                </button>
              </div>
            )}
            <div className="pt-1">
              <button
                type="button"
                data-testid="player-error-details-toggle"
                onClick={() => setShowErrorDetails((prev) => !prev)}
                className="text-[11px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2"
              >
                {showErrorDetails
                  ? language === 'ar'
                    ? 'إخفاء التفاصيل التقنية'
                    : 'Hide technical details'
                  : language === 'ar'
                    ? 'عرض تفاصيل الخطأ التقنية'
                    : 'Show technical error details'}
              </button>
              {showErrorDetails && (
                <div
                  dir="ltr"
                  data-testid="player-error-details"
                  className="mt-2 p-3 rounded-xl bg-zinc-900/95 border border-white/10 text-left text-[11px] font-mono text-zinc-300 space-y-1 break-all"
                >
                  <div>
                    <span className="text-zinc-500">code: </span>
                    <span className="text-rose-300">
                      {videoErrorInfo?.code ?? 'N/A'} ({videoErrorInfo?.codeName ?? 'UNKNOWN'})
                    </span>
                  </div>
                  {videoErrorInfo?.message && (
                    <div>
                      <span className="text-zinc-500">message: </span>
                      <span>{videoErrorInfo.message}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-zinc-500">src: </span>
                    <span>{item.uri}</span>
                  </div>
                  {item.contentUri && (
                    <div>
                      <span className="text-zinc-500">contentUri: </span>
                      <span>{item.contentUri}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            className="flex items-center justify-center transition-all duration-200 w-full h-full overflow-hidden bg-black"
            style={{
              filter: `brightness(${brightnessPct}%)`,
            }}
          >
            <video
              ref={videoRef}
              src={item.uri}
              poster={BLACK_POSTER_DATA_URI}
              playsInline
              preload="auto"
              onLoadedMetadata={handleLoadedMetadata}
              onLoadedData={() => setIsFirstFrameReady(true)}
              onPlaying={() => setIsFirstFrameReady(true)}
              onTimeUpdate={() => {
                if (videoRef.current) {
                  setCurrentTime(videoRef.current.currentTime);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => {
                setIsPlaying(false);
                if (videoRef.current) {
                  persistSnapshot(videoRef.current.currentTime);
                }
              }}
              onEnded={() => {
                setIsPlaying(false);
                persistSnapshot(0);
                if (sleepAtEndOfVideo) {
                  setSleepAtEndOfVideo(false);
                  showNotice(t.player.sleepTimerEnded);
                  return;
                }
                if (hasNextInPlaylist && playlistQueue && onSelectPlaylistIndex) {
                  onSelectPlaylistIndex(playlistQueue.index + 1);
                }
              }}
              onError={(e) => {
                const mediaErr = e.currentTarget.error;
                const code = mediaErr ? mediaErr.code : null;
                const codeName =
                  code === 1
                    ? 'MEDIA_ERR_ABORTED'
                    : code === 2
                      ? 'MEDIA_ERR_NETWORK'
                      : code === 3
                        ? 'MEDIA_ERR_DECODE'
                        : code === 4
                          ? 'MEDIA_ERR_SRC_NOT_SUPPORTED'
                          : 'UNKNOWN';
                const message = mediaErr?.message?.trim() || '';
                const isCapacitorFile = item.uri.includes('/_capacitor_file_/');
                let hint = '';
                if (isCapacitorFile && (code === 2 || code === 4 || code === null)) {
                  hint =
                    language === 'ar'
                      ? 'السبب المحتمل: قيود Scoped Storage / صلاحية EACCES على مسار _capacitor_file_ — استخدم المشغّل الأصلي (Media3) عبر content://.'
                      : 'Likely cause: Android Scoped Storage / EACCES blocking _capacitor_file_ — use Native Media3 player via content:// URI.';
                } else if (code === 3) {
                  hint =
                    language === 'ar'
                      ? 'السبب المحتمل: ترميز فيديو/صوت غير مدعوم في WebView (مثل HEVC/AC3/EAC3) — افتحه بالمشغّل الأصلي أو مشغّل النظام.'
                      : 'Likely cause: Unsupported video/audio codec in WebView (e.g. HEVC/AC3/EAC3) — open in Media3 or System Player.';
                } else if (code === 4) {
                  hint =
                    language === 'ar'
                      ? 'السبب المحتمل: الصيغة أو الرابط غير مدعوم في المتصفح الحالي (أو تعذر الوصول للملف).'
                      : 'Likely cause: Format or URI not supported by WebView (or file inaccessible).';
                } else if (code === 2) {
                  hint =
                    language === 'ar'
                      ? 'السبب المحتمل: خطأ شبكة أو انقطاع أثناء قراءة الملف.'
                      : 'Likely cause: Network or I/O error while reading media stream.';
                } else if (code === 1) {
                  hint =
                    language === 'ar'
                      ? 'السبب المحتمل: تم إلغاء تحميل الفيديو.'
                      : 'Likely cause: Playback loading was aborted.';
                }
                setVideoErrorInfo({ code, codeName, message, hint });
                setIsFirstFrameReady(true);
                setHasError(true);
              }}
              style={{
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${effectiveZoom})`,
              }}
              className={`w-full h-full ${aspectObjectClass} bg-black transition-[opacity,transform] duration-75 ${
                isFirstFrameReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>
        )}

        {/* Transient Notice Toast */}
        {noticeBanner && (
          <div
            data-testid="player-notice-toast"
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full bg-black/85 backdrop-blur-md border border-[#10B981]/50 text-xs font-semibold text-white shadow-xl whitespace-nowrap max-w-[90vw] truncate"
          >
            {noticeBanner}
          </div>
        )}

        {/* Compact Top-Left 2x Speed Badge (40% Transparent Adaptive Gray) */}
        {isBoosted && (
          <div
            data-testid="player-boost-pill"
            dir="ltr"
            className="pointer-events-none absolute z-30 px-2.5 py-1 rounded-full bg-[rgba(115,115,122,0.60)] dark:bg-[rgba(36,36,40,0.60)] backdrop-blur-[8px] border border-white/[0.14] text-[rgba(255,255,255,0.88)] text-xs font-semibold tabular-nums tracking-tight leading-none transition-all duration-150 mada-badge-enter"
            style={{
              top: 'max(1rem, env(safe-area-inset-top))',
              left: 'max(1rem, env(safe-area-inset-left))',
            }}
          >
            {gestureSettings.longPressSpeed}x
          </div>
        )}

        {/* Gesture HUD: MX-Style Opposite-Edge Volume/Brightness Pill, LTR Double-Tap Arc Ripple, Seek & Zoom */}
        {hudOverlay && (hudOverlay.type === 'volume' || hudOverlay.type === 'brightness') && (
          <div
            data-testid={`player-side-bar-${hudOverlay.type}`}
            data-edge={hudOverlay.edge || 'left'}
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 mada-badge-enter ${
              hudOverlay.edge === 'right' ? 'right-5' : 'left-5'
            }`}
          >
            <div className="w-11 h-44 rounded-full bg-black/65 backdrop-blur-md border border-white/15 py-3 px-2 flex flex-col items-center justify-between gap-2 shadow-2xl">
              <span className="tabular-nums font-mono-num text-[11px] font-bold text-white leading-none">
                {Math.round(hudOverlay.displayValue ?? hudOverlay.valuePct ?? 0)}
              </span>
              <div className="w-1.5 flex-1 rounded-full bg-white/20 overflow-hidden flex flex-col justify-end">
                <div
                  className="w-full rounded-full bg-[#10B981] transition-[height] duration-75"
                  style={{
                    height: `${Math.min(100, Math.max(0, hudOverlay.valuePct ?? 0))}%`,
                  }}
                />
              </div>
              {hudOverlay.type === 'volume' ? (
                <Volume2 className="w-4 h-4 text-[#10B981] shrink-0" />
              ) : (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              )}
            </div>
          </div>
        )}

        {hudOverlay && hudOverlay.type === 'ripple' && (
          <div
            data-testid="player-gesture-hud"
            data-zone={hudOverlay.zone || 'center'}
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 mada-badge-enter ${
              hudOverlay.zone === 'left'
                ? 'left-6'
                : hudOverlay.zone === 'right'
                  ? 'right-6'
                  : 'left-1/2 -translate-x-1/2'
            }`}
          >
            <div
              className={`px-5 py-3.5 bg-[#10B981]/20 backdrop-blur-md border border-[#10B981]/45 shadow-[0_0_28px_rgba(16,185,129,0.35)] flex items-center justify-center ${
                hudOverlay.zone === 'left'
                  ? 'rounded-r-full rounded-l-2xl'
                  : hudOverlay.zone === 'right'
                    ? 'rounded-l-full rounded-r-2xl'
                    : 'rounded-full'
              }`}
            >
              <span className="font-mono-num tabular-nums text-sm font-bold text-white tracking-tight">
                {hudOverlay.label}
              </span>
            </div>
          </div>
        )}

        {hudOverlay && (hudOverlay.type === 'seek' || hudOverlay.type === 'zoom') && (
          <div
            data-testid="player-gesture-hud"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 mada-badge-enter"
          >
            <div className="px-4 py-2.5 rounded-2xl bg-black/75 backdrop-blur-md border border-white/15 text-center shadow-2xl flex items-center gap-2">
              <span className="font-mono-num tabular-nums text-sm font-bold text-white">
                {hudOverlay.label}
              </span>
              {hudOverlay.subLabel && (
                <span className="font-mono-num tabular-nums text-xs font-semibold text-[#10B981]">
                  {hudOverlay.subLabel}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Synchronized Subtitle Overlay (Auto Arabic RTL / English LTR + Contrast Backdrop) */}
        {subtitlesEnabled && !hasError && (
          <div
            data-testid="player-subtitle-overlay"
            className={`pointer-events-none absolute inset-x-4 flex justify-center z-10 transition-[bottom] duration-300 ${
              hudVisible ? 'bottom-32' : 'bottom-6'
            }`}
          >
            <div
              dir={subtitleDirection}
              data-backdrop={subtitleBackdrop ? 'true' : 'false'}
              style={{ fontSize: `${subtitleFontSize}px` }}
              className={`px-4 py-1.5 rounded-xl text-white font-medium text-center max-w-2xl leading-relaxed transition-colors ${
                subtitleBackdrop
                  ? 'bg-black/85 border border-white/15 shadow-lg'
                  : 'bg-transparent [text-shadow:0_2px_6px_rgba(0,0,0,0.95),0_0_2px_rgba(0,0,0,1)]'
              }`}
            >
              {subtitleDisplayText}
            </div>
          </div>
        )}
      </div>

      {/* 2 & 3. TRANSLUCENT TOP OVERLAY: 1-ROW MX HEADER + COLLAPSIBLE CIRCULAR QUICK-ACTION ROW */}
      <div
        data-testid="player-top-overlay"
        aria-hidden={!hudVisible}
        onPointerDown={() => setIsHudInteracting(true)}
        onPointerUp={() => setIsHudInteracting(false)}
        onPointerCancel={() => setIsHudInteracting(false)}
        onTouchStart={() => setIsHudInteracting(true)}
        onTouchEnd={() => setIsHudInteracting(false)}
        className={`absolute top-0 inset-x-0 z-20 bg-gradient-to-b from-black/80 via-black/30 to-transparent pb-6 transition-opacity duration-150 ${
          hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Clean 1-Row Top Header Bar */}
        <div
          data-testid="player-top-hud"
          className="px-4 pt-3 pb-2 flex items-center justify-between gap-3"
        >
          {/* Start Side: Back/Close + Truncated Title & Subtle Metadata */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              data-testid="btn-close-player"
              onClick={handleClosePlayer}
              aria-label={t.player.close}
              className="w-10 h-10 rounded-full hover:bg-white/10 active:bg-white/20 flex items-center justify-center transition-colors shrink-0"
            >
              <BackArrowIcon className="w-5 h-5 text-white" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-white font-semibold text-sm sm:text-base truncate">
                {item.title}
              </h2>
              <p className="text-[11px] text-white/70 truncate">
                {playlistQueue
                  ? `${playlistQueue.playlistName} (${playlistQueue.index + 1}/${playlistQueue.items.length})`
                  : item.folderName}{' '}
                · <span className="font-mono-num">{playbackRate.toFixed(1)}x</span> ·{' '}
                <span
                  className={`font-mono-num ${volumePct > 100 ? 'text-[#10B981] font-semibold' : ''}`}
                >
                  {volumePct}%
                </span>
                {(sleepRemainingSec > 0 || sleepAtEndOfVideo) && (
                  <>
                    {' '}
                    ·{' '}
                    <span className="font-mono-num text-[#10B981]">
                      {sleepRemainingSec > 0
                        ? formatTimestampSec(sleepRemainingSec)
                        : t.player.sleepEndOfVideo}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* End Side: 3 Clean Icon-Only Action Buttons */}
          <div
            data-testid="player-top-hud-actions"
            className="flex items-center gap-1.5 shrink-0"
          >
            {/* 1. Audio & Boost (♪) */}
            <PlayerHudButton
              testId="btn-player-audio"
              label={t.player.audioBoostBtn}
              active={openPopover === 'audio' || volumePct > 100 || audioDelaySec > 0}
              onClick={() => togglePopover('audio')}
              icon={<Music className="w-4 h-4" />}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                openPopover === 'audio' || volumePct > 100 || audioDelaySec > 0
                  ? 'bg-[#10B981] text-white'
                  : 'hover:bg-white/10 text-white'
              }`}
            />

            {/* 2. Subtitles */}
            <PlayerHudButton
              testId="btn-player-subtitles"
              label={t.player.subtitleSettings}
              active={openPopover === 'subtitles' || subtitlesEnabled}
              onClick={() => togglePopover('subtitles')}
              icon={<Captions className="w-4 h-4" />}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                openPopover === 'subtitles' || subtitlesEnabled
                  ? 'bg-[#10B981] text-white'
                  : 'hover:bg-white/10 text-white'
              }`}
            />

            {/* 3. Three-Dots Frosted Side Drawer Trigger (⋮) */}
            <PlayerHudButton
              testId="btn-player-more"
              label={t.player.moreBtn}
              active={openPopover === 'more' || sleepRemainingSec > 0 || sleepAtEndOfVideo}
              onClick={() => togglePopover('more')}
              icon={<MoreVertical className="w-4 h-4" />}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                openPopover === 'more' || sleepRemainingSec > 0 || sleepAtEndOfVideo
                  ? 'bg-[#10B981] text-white'
                  : 'hover:bg-white/10 text-white'
              }`}
            />
          </div>
        </div>

        {/* Collapsible Floating Circular Quick-Action Row (toggled via Drawer "Shortcuts Bar" switch) */}
        {showShortcutsBar && (
          <div
            data-testid="player-quick-row"
            className="px-4 mt-1 flex items-center gap-2"
          >
          {!isQuickRowCollapsed && (
            <div className="flex items-center gap-2">
              {/* 1. Speed Pill (1x) */}
              <PlayerHudButton
                testId="btn-player-speed"
                label={t.player.speed}
                active={openPopover === 'speed'}
                onClick={() => togglePopover('speed')}
                icon={
                  <span className="font-mono-num text-xs font-bold leading-none">
                    {playbackRate}x
                  </span>
                }
                className={`w-10 h-10 rounded-full backdrop-blur-md border text-white flex items-center justify-center transition-all ${
                  openPopover === 'speed' || playbackRate !== 1
                    ? 'bg-[#10B981]/90 border-[#10B981]'
                    : 'bg-black/55 border-white/15 hover:bg-black/75'
                }`}
              />

              {/* 2. Background Audio */}
              <PlayerHudButton
                testId="btn-player-bg-audio"
                label={t.player.minimizeToAudio}
                onClick={handleMinimize}
                icon={<Headphones className="w-4 h-4" />}
                className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all hover:bg-black/75"
              />

              {/* 3. Manual Screen Rotation */}
              <PlayerHudButton
                testId="btn-player-rotate"
                label={t.player.rotateScreen}
                active={orientationMode === 'portrait'}
                onClick={handleToggleOrientation}
                icon={
                  <RotateCw
                    className={`w-4 h-4 transition-transform ${
                      orientationMode === 'portrait' ? 'rotate-90' : ''
                    }`}
                  />
                }
                className={`w-10 h-10 rounded-full backdrop-blur-md border text-white flex items-center justify-center transition-all ${
                  orientationMode === 'portrait'
                    ? 'bg-[#10B981]/90 border-[#10B981]'
                    : 'bg-black/55 border-white/15 hover:bg-black/75'
                }`}
              />

              {/* 4. Audio Equalizer */}
              <PlayerHudButton
                testId="btn-player-eq"
                label={t.player.eqBtn}
                active={openPopover === 'eq' || activeDsp.preset !== 'normal'}
                onClick={() => togglePopover('eq')}
                icon={<SlidersVertical className="w-4 h-4" />}
                className={`w-10 h-10 rounded-full backdrop-blur-md border text-white flex items-center justify-center transition-all ${
                  openPopover === 'eq' || activeDsp.preset !== 'normal'
                    ? 'bg-[#10B981]/90 border-[#10B981]'
                    : 'bg-black/55 border-white/15 hover:bg-black/75'
                }`}
              />
            </div>
          )}

          {/* 5. Collapse / Expand Chevron */}
          <button
            type="button"
            data-testid="btn-quick-row-toggle"
            aria-label={t.player.quickRowToggle}
            aria-expanded={!isQuickRowCollapsed}
            onClick={() => {
              scheduleAutoHideHud();
              setIsQuickRowCollapsed((c) => !c);
            }}
            className="w-7 h-7 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white/90 hover:text-white hover:bg-black/75 flex items-center justify-center transition-all shrink-0"
          >
            <QuickCollapseIcon className="w-3.5 h-3.5" />
          </button>
          </div>
        )}
      </div>

      {/* Smart Screen Lock Corner Unlock Button */}
      {isLocked && showUnlockButton && (
        <div className="absolute bottom-6 start-4 z-30 flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-player-unlock"
            onClick={() => {
              setIsLocked(false);
              setShowUnlockButton(false);
              setControlsVisible(true);
            }}
            aria-label={t.player.unlockScreen}
            className="h-10 px-4 rounded-full bg-black/65 backdrop-blur-md border border-[#10B981]/60 hover:bg-[#10B981] text-white text-xs font-bold flex items-center gap-2 shadow-xl transition-colors"
          >
            <Unlock className="w-4 h-4 text-[#10B981]" />
            <span>{t.player.unlockScreen}</span>
          </button>
        </div>
      )}

      {/* MX-STYLE THREE-DOTS (⋮) TRANSLUCENT FROSTED SIDE DRAWER */}
      {!isLocked && openPopover === 'more' && (
        <>
          <div
            data-testid="mx-more-drawer-backdrop"
            onClick={() => {
              onChangeDrawerSubModal?.('none');
              onChangePopover('none');
            }}
            className="fixed inset-0 z-40 bg-black/35 mada-sheet-backdrop"
          />
          <aside
            data-testid="mx-more-drawer"
            role="dialog"
            aria-label={t.player.drawerTitle}
            className="fixed inset-y-0 right-0 z-50 w-[300px] sm:w-[340px] bg-black/80 backdrop-blur-xl border-l border-white/10 p-5 flex flex-col justify-between text-white overflow-y-auto mada-scroll-container shadow-2xl mada-drawer-enter"
          >
            {/* Top Header & Circular 4-Column Icon Grid */}
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">{t.player.drawerTitle}</h3>
                <button
                  type="button"
                  data-testid="btn-close-more-drawer"
                  onClick={() => {
                    onChangeDrawerSubModal?.('none');
                    onChangePopover('none');
                  }}
                  aria-label={t.player.close}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-y-5 gap-x-2">
                {/* 1. Delete & Next (First Top-Right Item) */}
                {onDeleteAndNext && (
                  <button
                    type="button"
                    data-testid="drawer-item-delete-next"
                    onClick={handleOpenDeleteNextConfirm}
                    className="flex flex-col items-center focus-visible:outline-none"
                  >
                    <span className="w-12 h-12 rounded-full bg-rose-500/15 hover:bg-rose-500/30 active:scale-95 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto transition-all">
                      <Trash2 className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] text-rose-300 text-center mt-1.5 leading-tight font-medium">
                      {t.player.drawerDeleteNext}
                    </span>
                  </button>
                )}

                {/* 2. Playlists */}
                <button
                  type="button"
                  data-testid="drawer-item-playlists"
                  onClick={() => openDrawerSubModal('playlists')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span className="w-12 h-12 rounded-full bg-white/10 hover:bg-[#10B981]/25 active:scale-95 border border-white/15 flex items-center justify-center mx-auto transition-all">
                    <ListMusic className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerPlaylists}
                  </span>
                </button>

                {/* 2. Speed FF (Long-Press Boost Speed) */}
                <button
                  type="button"
                  data-testid="drawer-item-speed-ff"
                  onClick={() => openDrawerSubModal('speed_ff')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span className="relative w-12 h-12 rounded-full bg-white/10 hover:bg-[#10B981]/25 active:scale-95 border border-white/15 flex items-center justify-center mx-auto transition-all">
                    <FastForward className="w-5 h-5" />
                    <span
                      data-testid="drawer-speed-ff-badge"
                      className="absolute -top-1 -end-1 px-1.5 py-0.5 rounded-full bg-[#10B981] text-[9px] font-mono-num font-bold text-white leading-none"
                    >
                      {gestureSettings.longPressSpeed.toFixed(1)}x
                    </span>
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerSpeedFF}
                  </span>
                </button>

                {/* 3. Aspect Ratio */}
                <button
                  type="button"
                  data-testid="drawer-item-aspect"
                  onClick={() => openDrawerSubModal('aspect')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span
                    className={`w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                      aspectMode !== 'fit'
                        ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                        : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                    }`}
                  >
                    <Maximize className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerAspect}
                  </span>
                </button>

                {/* 4. Web Stream */}
                <button
                  type="button"
                  data-testid="drawer-item-stream"
                  onClick={() => openDrawerSubModal('stream')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span
                    className={`w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                      item.isStream
                        ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                        : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                    }`}
                  >
                    <Link2 className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerWebStream}
                  </span>
                </button>

                {/* 5. Bookmark */}
                <button
                  type="button"
                  data-testid="drawer-item-bookmark"
                  onClick={() => openDrawerSubModal('bookmarks')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span
                    className={`relative w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                      currentItemBookmarks.length > 0
                        ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                        : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                    }`}
                  >
                    <Bookmark className="w-5 h-5" />
                    {currentItemBookmarks.length > 0 && (
                      <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-[#10B981] text-[9px] font-mono-num font-bold text-white flex items-center justify-center">
                        {currentItemBookmarks.length}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerBookmark}
                  </span>
                </button>

                {/* 6. Sleep Timer */}
                <button
                  type="button"
                  data-testid="drawer-item-sleep"
                  onClick={() => openDrawerSubModal('sleep')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span
                    className={`relative w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                      sleepRemainingSec > 0 || sleepAtEndOfVideo
                        ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                        : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                    }`}
                  >
                    <Clock className="w-5 h-5" />
                    {(sleepRemainingSec > 0 || sleepAtEndOfVideo) && (
                      <span
                        data-testid="drawer-sleep-badge"
                        className="absolute -top-1 -end-1 px-1.5 py-0.5 rounded-full bg-[#10B981] text-[9px] font-mono-num font-bold text-white leading-none"
                      >
                        {sleepRemainingSec > 0
                          ? `${Math.ceil(sleepRemainingSec / 60)}m`
                          : 'END'}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerSleep}
                  </span>
                </button>

                {/* 7. Info */}
                <button
                  type="button"
                  data-testid="drawer-item-info"
                  onClick={() => openDrawerSubModal('info')}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span className="w-12 h-12 rounded-full bg-white/10 hover:bg-[#10B981]/25 active:scale-95 border border-white/15 flex items-center justify-center mx-auto transition-all">
                    <Info className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerInfo}
                  </span>
                </button>

                {/* 8. More > (Expandable Secondary Row) */}
                <button
                  type="button"
                  data-testid="drawer-item-more"
                  aria-expanded={drawerMoreExpanded}
                  onClick={() => setDrawerMoreExpanded((v) => !v)}
                  className="flex flex-col items-center focus-visible:outline-none"
                >
                  <span
                    className={`w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                      drawerMoreExpanded
                        ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                        : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                    }`}
                  >
                    {drawerMoreExpanded ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                  </span>
                  <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                    {t.player.drawerMore}
                  </span>
                </button>

                {/* Expanded Secondary Row inside Grid */}
                {drawerMoreExpanded && (
                  <>
                    {/* Share */}
                    <button
                      type="button"
                      data-testid="drawer-item-share"
                      onClick={handleShareVideo}
                      className="flex flex-col items-center focus-visible:outline-none"
                    >
                      <span className="w-12 h-12 rounded-full bg-white/10 hover:bg-[#10B981]/25 active:scale-95 border border-white/15 flex items-center justify-center mx-auto transition-all">
                        <Share2 className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                        {t.player.drawerShare}
                      </span>
                    </button>

                    {/* Equalizer */}
                    <button
                      type="button"
                      data-testid="drawer-item-eq"
                      onClick={() => {
                        onChangeDrawerSubModal?.('none');
                        onChangePopover('eq');
                      }}
                      className="flex flex-col items-center focus-visible:outline-none"
                    >
                      <span
                        className={`w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                          activeDsp.preset !== 'normal'
                            ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                            : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                        }`}
                      >
                        <SlidersVertical className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                        {t.player.drawerEq}
                      </span>
                    </button>

                    {/* Rotate */}
                    <button
                      type="button"
                      data-testid="drawer-item-rotate"
                      onClick={handleToggleOrientation}
                      className="flex flex-col items-center focus-visible:outline-none"
                    >
                      <span
                        className={`w-12 h-12 rounded-full active:scale-95 border flex items-center justify-center mx-auto transition-all ${
                          orientationMode === 'portrait'
                            ? 'bg-[#10B981]/25 border-[#10B981]/60 text-[#10B981]'
                            : 'bg-white/10 hover:bg-[#10B981]/25 border-white/15'
                        }`}
                      >
                        <RotateCw className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                        {t.player.drawerRotate}
                      </span>
                    </button>

                    {/* Reset */}
                    <button
                      type="button"
                      data-testid="drawer-item-reset"
                      onClick={handleResetPlayerSettings}
                      className="flex flex-col items-center focus-visible:outline-none"
                    >
                      <span className="w-12 h-12 rounded-full bg-white/10 hover:bg-[#10B981]/25 active:scale-95 border border-white/15 flex items-center justify-center mx-auto transition-all">
                        <RotateCcw className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] text-white/85 text-center mt-1.5 leading-tight">
                        {t.player.drawerReset}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Bottom Section: 2 Clean Emerald Toggle Switches */}
            <div className="border-t border-white/10 pt-4 mt-5 space-y-3">
              {/* 1. Shortcuts Bar Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={showShortcutsBar}
                data-testid="drawer-toggle-shortcuts"
                onClick={() => setShowShortcutsBar((prev) => !prev)}
                className="w-full min-h-[44px] px-1 flex items-center justify-between gap-3 text-start"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-white/90">
                  <Zap className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>{t.player.shortcutsBarLabel}</span>
                </span>
                <span
                  dir="ltr"
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    showShortcutsBar ? 'bg-[#10B981]' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      showShortcutsBar ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>

              {/* 2. Keep Screen On (Wake Lock) Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={keepScreenOn}
                data-testid="drawer-toggle-keep-awake"
                onClick={() => setKeepScreenOn((prev) => !prev)}
                className="w-full min-h-[44px] px-1 flex items-center justify-between gap-3 text-start"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-white/90">
                  <Smartphone className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>{t.player.keepScreenOnLabel}</span>
                </span>
                <span
                  dir="ltr"
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    keepScreenOn ? 'bg-[#10B981]' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      keepScreenOn ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Custom MIRVA In-Player Popovers (Audio / Subtitles / Speed / EQ / Gestures) */}
      {!isLocked && openPopover !== 'none' && openPopover !== 'more' && (
        <div
          data-testid={`player-drawer-${openPopover}`}
          className="absolute top-[64px] end-4 z-30 w-[calc(100%-2rem)] max-w-sm max-h-[70vh] overflow-y-auto rounded-2xl bg-zinc-950/95 border border-white/15 backdrop-blur-md p-4 space-y-3.5 shadow-2xl"
        >
          {/* Audio Boost (200%) & ±0.1s Sync Delay */}
          {openPopover === 'audio' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-zinc-200">{t.player.audioBoostBtn}</p>
                <button
                  type="button"
                  onClick={() => onChangePopover('none')}
                  aria-label={t.player.close}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">{t.player.audioBoostTitle}</span>
                  <span
                    data-testid="audio-boost-value"
                    className="font-mono-num font-bold text-[#10B981]"
                  >
                    {volumePct}%
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="audio-boost-slider"
                  min={0}
                  max={200}
                  step={5}
                  value={volumePct}
                  onChange={(e) => applyVolumePercent(Number(e.target.value))}
                  aria-label={t.player.audioBoostTitle}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div dir="ltr" className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
                  {[100, 150, 200].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyVolumePercent(pct)}
                      className={`h-8 rounded-lg border font-semibold ${
                        volumePct === pct
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-semibold">{t.player.audioDelayLabel}</span>
                  <button
                    type="button"
                    data-testid="btn-audio-delay-reset"
                    onClick={() => {
                      setAudioDelaySec(0);
                      persistSnapshot(undefined, undefined, undefined, undefined, undefined, 0);
                    }}
                    className="text-[11px] font-semibold text-[#10B981] hover:underline"
                  >
                    {t.player.resetOffset}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  {t.player.audioDelayHint}
                </p>
                <div dir="ltr" className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="btn-audio-delay-minus"
                    disabled={audioDelaySec <= 0}
                    onClick={() => {
                      const next = stepPrecisionSync(audioDelaySec, -0.1, 0, 2.0);
                      setAudioDelaySec(next);
                      persistSnapshot(undefined, undefined, undefined, undefined, undefined, next);
                    }}
                    className="flex-1 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 font-mono-num text-xs font-bold"
                  >
                    -0.1s
                  </button>
                  <span
                    data-testid="audio-delay-value"
                    className="font-mono-num text-xs font-bold w-16 text-center text-[#10B981]"
                  >
                    +{audioDelaySec.toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    data-testid="btn-audio-delay-plus"
                    disabled={audioDelaySec >= 2.0}
                    onClick={() => {
                      const next = stepPrecisionSync(audioDelaySec, 0.1, 0, 2.0);
                      setAudioDelaySec(next);
                      persistSnapshot(undefined, undefined, undefined, undefined, undefined, next);
                    }}
                    className="flex-1 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 font-mono-num text-xs font-bold"
                  >
                    +0.1s
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Subtitles Loader + ±0.1s Sync + Font Size + Contrast Backdrop */}
          {openPopover === 'subtitles' && (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-zinc-200">{t.player.subtitleSettings}</p>
                <button
                  type="button"
                  onClick={() => onChangePopover('none')}
                  aria-label={t.player.close}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="btn-toggle-subtitles-switch"
                  onClick={handleToggleSubtitles}
                  className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                    subtitlesEnabled
                      ? 'bg-[#10B981] text-white'
                      : 'bg-white/10 text-zinc-300'
                  }`}
                >
                  {subtitlesEnabled ? t.player.subtitlesOn : t.player.subtitlesOff}
                </button>
                <button
                  type="button"
                  data-testid="btn-load-subtitle-file"
                  onClick={() => subInputRef.current?.click()}
                  className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>{t.player.loadSubtitleFile}</span>
                </button>
              </div>

              {subtitleCues.length > 0 && (
                <p className="text-[11px] text-[#10B981] font-medium">
                  {t.player.subtitleLoaded(subtitleCues.length)}
                </p>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">{t.player.subtitleOffset}</span>
                  <button
                    type="button"
                    data-testid="btn-sub-offset-reset"
                    onClick={() => {
                      setSubtitleOffsetSec(0);
                      persistSnapshot(undefined, undefined, undefined, undefined, 0);
                    }}
                    className="text-[11px] font-semibold text-[#10B981] hover:underline"
                  >
                    {t.player.resetOffset}
                  </button>
                </div>
                <div dir="ltr" className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="btn-sub-offset-minus"
                    onClick={() => {
                      const next = stepPrecisionSync(subtitleOffsetSec, -0.1, -30, 30);
                      setSubtitleOffsetSec(next);
                      persistSnapshot(undefined, undefined, undefined, undefined, next);
                    }}
                    className="flex-1 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-mono-num text-xs font-bold"
                  >
                    -0.1s
                  </button>
                  <span
                    data-testid="sub-offset-value"
                    className="font-mono-num text-xs font-bold w-16 text-center text-[#10B981]"
                  >
                    {subtitleOffsetSec > 0
                      ? `+${subtitleOffsetSec.toFixed(1)}`
                      : subtitleOffsetSec.toFixed(1)}
                    s
                  </span>
                  <button
                    type="button"
                    data-testid="btn-sub-offset-plus"
                    onClick={() => {
                      const next = stepPrecisionSync(subtitleOffsetSec, 0.1, -30, 30);
                      setSubtitleOffsetSec(next);
                      persistSnapshot(undefined, undefined, undefined, undefined, next);
                    }}
                    className="flex-1 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-mono-num text-xs font-bold"
                  >
                    +0.1s
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-300">{t.player.subtitleFontSize}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="btn-sub-font-minus"
                    onClick={() => setSubtitleFontSize((s) => Math.max(12, s - 2))}
                    className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-bold"
                  >
                    A-
                  </button>
                  <span className="font-mono-num w-10 text-center">{subtitleFontSize}px</span>
                  <button
                    type="button"
                    data-testid="btn-sub-font-plus"
                    onClick={() => setSubtitleFontSize((s) => Math.min(28, s + 2))}
                    className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 font-bold"
                  >
                    A+
                  </button>
                </div>
              </div>

              <button
                type="button"
                data-testid="btn-sub-backdrop-toggle"
                onClick={() => setSubtitleBackdrop((b) => !b)}
                className={`w-full min-h-[40px] px-3 rounded-xl border flex items-center justify-between text-xs font-semibold transition-colors ${
                  subtitleBackdrop
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/10 bg-white/5 text-zinc-300'
                }`}
              >
                <span>{t.player.subtitleBackdropLabel}</span>
                <span>
                  {subtitleBackdrop ? t.settings.values.enabled : t.settings.values.disabled}
                </span>
              </button>
            </>
          )}

          {/* Audio, Subtitles, Speed, EQ, Gestures popovers end here */}

          {/* Speed Pills (0.5x – 3.0x) */}
          {openPopover === 'speed' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-zinc-200">{t.player.speedTitle}</p>
                <button
                  type="button"
                  onClick={() => onChangePopover('none')}
                  aria-label={t.player.close}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div dir="ltr" className="grid grid-cols-4 gap-2">
                {PLAYBACK_SPEED_PILLS.map((rate) => {
                  const active = playbackRate === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      data-testid={`speed-pill-${rate}`}
                      onClick={() => handleSelectSpeed(rate)}
                      className={`min-h-[40px] rounded-xl font-mono-num text-xs font-bold border transition-colors ${
                        active
                          ? 'border-emerald-500 bg-[#10B981] text-white'
                          : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      {rate}x
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>{t.player.longPressBoostHint(gestureSettings.longPressSpeed)}</span>
              </p>
            </div>
          )}

          {/* 5-Band Equalizer & Presets */}
          {openPopover === 'eq' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-zinc-200">{t.player.eqBtn}</p>
                <button
                  type="button"
                  onClick={() => onChangePopover('none')}
                  aria-label={t.player.close}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {EQ_PRESET_IDS.map((presetId) => {
                  const active = activeDsp.preset === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      data-testid={`video-eq-preset-${presetId}`}
                      onClick={() => updateDsp(applyEqPreset(presetId, activeDsp.stereoPan))}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-emerald-500 bg-[#10B981] text-white'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/15'
                      }`}
                    >
                      {t.music.studio.presets[presetId]}
                    </button>
                  );
                })}
              </div>

              <div dir="ltr" className="grid grid-cols-5 gap-2 pt-1">
                {EQ_BAND_FREQUENCIES.map((freq, idx) => {
                  const gainDb = activeDsp.bands[idx] ?? 0;
                  return (
                    <div key={freq} className="flex flex-col items-center gap-1.5">
                      <span className="font-mono-num text-[10px] text-[#10B981] font-bold">
                        {gainDb > 0 ? `+${gainDb}` : gainDb}
                      </span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={1}
                        value={gainDb}
                        aria-label={`${freq}Hz`}
                        onChange={(e) => {
                          const nextBands = [...activeDsp.bands] as [
                            number,
                            number,
                            number,
                            number,
                            number,
                          ];
                          nextBands[idx] = Number(e.target.value);
                          updateDsp({ ...activeDsp, preset: 'custom', bands: nextBands });
                        }}
                        className="h-20 [writing-mode:vertical-lr] [direction:rtl] accent-emerald-500 cursor-pointer"
                      />
                      <span className="font-mono-num text-[10px] text-zinc-400">
                        {freq >= 1000 ? `${freq / 1000}k` : freq}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Player Gestures Config */}
          {openPopover === 'gestures' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-zinc-200">{t.player.gestureSettingsBtn}</p>
                <button
                  type="button"
                  onClick={() => onChangePopover('none')}
                  aria-label={t.player.close}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                <p className="text-zinc-300 font-semibold">{t.settings.rows.longPressSpeed}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {BOOST_OPTIONS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() =>
                        onUpdateGestureSettings({ ...gestureSettings, longPressSpeed: spd })
                      }
                      className={`h-9 rounded-lg font-mono-num font-semibold border ${
                        gestureSettings.longPressSpeed === spd
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/10 bg-white/5 text-zinc-300'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-zinc-300 font-semibold">{t.settings.rows.doubleTapSkip}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {SKIP_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() =>
                        onUpdateGestureSettings({ ...gestureSettings, doubleTapSeekSec: sec })
                      }
                      className={`h-9 rounded-lg font-mono-num font-semibold border ${
                        gestureSettings.doubleTapSeekSec === sec
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/10 bg-white/5 text-zinc-300'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateGestureSettings({
                    ...gestureSettings,
                    leftDragLowersVolume: !gestureSettings.leftDragLowersVolume,
                  })
                }
                className={`w-full min-h-[40px] px-3 rounded-xl border flex items-center justify-between font-semibold ${
                  gestureSettings.leftDragLowersVolume
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/10 bg-white/5 text-zinc-300'
                }`}
              >
                <span>
                  {t.settings.rows.leftScreenDrag}: {t.settings.values.lowerVolume}
                </span>
                <span>{gestureSettings.leftDragLowersVolume ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* MIRVA DRAWER SUB-MODALS (Delete & Next, Playlists, Speed FF, Aspect, Web Stream, Bookmarks, Sleep Timer, Info) */}
      {!isLocked && drawerSubModal !== 'none' && (
        <div
          data-testid={`player-submodal-${drawerSubModal}`}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm mada-sheet-backdrop"
          onClick={() => {
            if (drawerSubModal === 'delete_next') {
              handleCancelDeleteNext();
            } else {
              onChangeDrawerSubModal?.('none');
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[82vh] overflow-y-auto mada-scroll-container rounded-2xl bg-zinc-950/95 border border-white/15 p-5 space-y-4 text-white shadow-2xl mada-dialog-enter"
          >
            {/* 0. Delete & Next Confirmation Dialog */}
            {drawerSubModal === 'delete_next' && (
              <div data-testid="delete-next-confirm-dialog" className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold flex items-center gap-2 text-rose-400">
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{t.player.drawerDeleteNext}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={handleCancelDeleteNext}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-white/95 line-clamp-2 leading-relaxed">
                    {item.title}
                  </p>
                </div>

                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                  {t.player.deleteNextConfirmPrompt}
                </p>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    data-testid="btn-confirm-delete-next"
                    onClick={handleConfirmDeleteNext}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.98] text-white text-sm font-bold transition-all"
                  >
                    {t.player.confirmYes}
                  </button>
                  <button
                    type="button"
                    data-testid="btn-cancel-delete-next"
                    onClick={handleCancelDeleteNext}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition-colors"
                  >
                    {t.player.confirmNo}
                  </button>
                </div>
              </div>
            )}

            {/* 1. Playlists Modal */}
            {drawerSubModal === 'playlists' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <ListMusic className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.drawerPlaylists}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {onCreatePlaylistAndAdd && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = newPlaylistNameInput.trim();
                      if (!clean) return;
                      onCreatePlaylistAndAdd(clean, [item.id]);
                      setNewPlaylistNameInput('');
                      showNotice(clean);
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      autoComplete="off"
                      value={newPlaylistNameInput}
                      onChange={(e) => setNewPlaylistNameInput(e.target.value)}
                      placeholder={t.playlists.newPlaylistPlaceholder}
                      className="flex-1 h-10 px-3 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10B981]"
                    />
                    <button
                      type="submit"
                      data-testid="submodal-create-playlist-btn"
                      className="h-10 px-3.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.playlists.createAndAdd}</span>
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  {playlists.length === 0 ? (
                    <p className="text-xs text-zinc-400 text-center py-4">{t.playlists.emptyPlaylists}</p>
                  ) : (
                    playlists.map((pl) => {
                      const alreadyIn = pl.videoIds.includes(item.id);
                      return (
                        <div
                          key={pl.id}
                          className="rounded-xl bg-white/5 border border-white/10 p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{pl.name}</p>
                            <p className="text-[11px] text-zinc-400 font-mono-num">
                              {t.playlists.itemsCount(pl.videoIds.length)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onAddToExistingPlaylist && (
                              <button
                                type="button"
                                onClick={() => {
                                  onAddToExistingPlaylist(pl.id, [item.id]);
                                  showNotice(pl.name);
                                }}
                                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 ${
                                  alreadyIn
                                    ? 'bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/40'
                                    : 'bg-white/10 hover:bg-[#10B981] text-white'
                                }`}
                              >
                                {alreadyIn ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                <span>{alreadyIn ? t.settings.values.enabled : t.playlists.addToPlaylist}</span>
                              </button>
                            )}
                            {onPlayPlaylist && pl.videoIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onChangeDrawerSubModal?.('none');
                                  onChangePopover('none');
                                  onPlayPlaylist(pl, 0);
                                }}
                                aria-label={t.player.play}
                                className="w-8 h-8 rounded-lg bg-[#10B981] hover:bg-emerald-400 text-white flex items-center justify-center"
                              >
                                <Play className="w-3.5 h-3.5 fill-white" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* 2. Speed FF Modal (Custom Long-Press Hold Speed) */}
            {drawerSubModal === 'speed_ff' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <FastForward className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.drawerSpeedFF}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-zinc-400">
                  {t.player.longPressBoostHint(gestureSettings.longPressSpeed)}
                </p>
                <div dir="ltr" className="grid grid-cols-4 gap-2">
                  {BOOST_OPTIONS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      data-testid={`speed-ff-option-${spd}`}
                      onClick={() =>
                        onUpdateGestureSettings({ ...gestureSettings, longPressSpeed: spd })
                      }
                      className={`min-h-[44px] rounded-xl font-mono-num text-xs font-bold border transition-colors ${
                        gestureSettings.longPressSpeed === spd
                          ? 'border-[#10B981] bg-[#10B981] text-white'
                          : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      {spd.toFixed(1)}x
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 3. Aspect Ratio Picker Modal (resets zoom to 100%) */}
            {drawerSubModal === 'aspect' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Maximize className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.drawerAspect}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {ASPECT_CYCLE_ORDER.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`aspect-mode-${mode}`}
                      onClick={() => {
                        setAspectMode(mode);
                        setZoomScale(1);
                        setPanOffset({ x: 0, y: 0 });
                        showTransientHud({
                          type: 'zoom',
                          label: aspectLabels[mode],
                          subLabel: mode === 'crop' ? '125%' : '100%',
                        });
                      }}
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        aspectMode === mode
                          ? 'border-[#10B981] bg-[#10B981] text-white'
                          : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      {aspectLabels[mode]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Web Stream URL Modal inside Player */}
            {drawerSubModal === 'stream' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.openStreamQuick}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <form onSubmit={handlePlayQuickStream} className="space-y-3">
                  <input
                    type="url"
                    dir="ltr"
                    autoComplete="off"
                    value={quickStreamInput}
                    onChange={(e) => {
                      setQuickStreamInput(e.target.value);
                      if (quickStreamError) setQuickStreamError(null);
                    }}
                    placeholder={t.streamModal.urlPlaceholder}
                    className="w-full h-11 px-3 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10B981]"
                  />
                  {quickStreamError && (
                    <p className="text-xs text-rose-400">{quickStreamError}</p>
                  )}
                  <button
                    type="submit"
                    data-testid="submodal-play-stream-btn"
                    className="w-full min-h-[44px] rounded-xl bg-[#10B981] hover:bg-emerald-400 text-white text-xs font-bold"
                  >
                    {t.streamModal.playNow}
                  </button>
                </form>
              </div>
            )}

            {/* 5. Bookmarks Modal */}
            {drawerSubModal === 'bookmarks' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.bookmarkTitle}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveBookmark} className="flex items-center gap-2">
                  <input
                    type="text"
                    autoComplete="off"
                    value={bookmarkLabelInput}
                    onChange={(e) => setBookmarkLabelInput(e.target.value)}
                    placeholder={t.player.bookmarkPlaceholder}
                    className="flex-1 h-10 px-3 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10B981]"
                  />
                  <button
                    type="submit"
                    data-testid="btn-save-bookmark"
                    className="h-10 px-3.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-white text-xs font-bold shrink-0"
                  >
                    {t.player.addBookmarkBtn}
                  </button>
                </form>

                <div className="space-y-2">
                  {currentItemBookmarks.length === 0 ? (
                    <p className="text-xs text-zinc-400 text-center py-4">
                      {t.player.noBookmarks}
                    </p>
                  ) : (
                    currentItemBookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="rounded-xl bg-white/5 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          data-testid={`jump-bookmark-${bm.id}`}
                          onClick={() => handleJumpToBookmark(bm)}
                          className="flex-1 flex items-center justify-between gap-2 text-start min-w-0"
                        >
                          <span className="text-xs font-semibold truncate">{bm.label}</span>
                          <span className="font-mono-num text-xs font-bold text-[#10B981] shrink-0">
                            {formatTimestampSec(bm.timeSec)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBookmark(bm.id)}
                          aria-label={t.player.close}
                          className="w-8 h-8 rounded-lg hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 6. Sleep Timer Modal (Off, 15m, 30m, 45m, 60m, End of Video) */}
            {drawerSubModal === 'sleep' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.sleepTimer}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {SLEEP_TIMER_OPTIONS.map((mins) => {
                    const isOffActive = mins === 0 && sleepRemainingSec === 0 && !sleepAtEndOfVideo;
                    const isMinActive =
                      mins > 0 &&
                      sleepRemainingSec > (mins - 15) * 60 &&
                      sleepRemainingSec <= mins * 60;
                    return (
                      <button
                        key={mins}
                        type="button"
                        data-testid={`sleep-timer-${mins}`}
                        onClick={() => {
                          setSleepAtEndOfVideo(false);
                          setSleepRemainingSec(mins * 60);
                        }}
                        className={`min-h-[44px] rounded-xl border text-xs font-bold font-mono-num ${
                          isOffActive || isMinActive
                            ? 'border-[#10B981] bg-[#10B981] text-white'
                            : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15'
                        }`}
                      >
                        {mins === 0 ? t.player.sleepTimerOff : t.player.sleepTimerMins(mins)}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    data-testid="sleep-timer-end-video"
                    onClick={() => {
                      setSleepRemainingSec(0);
                      setSleepAtEndOfVideo(true);
                    }}
                    className={`min-h-[44px] px-2 rounded-xl border text-xs font-bold ${
                      sleepAtEndOfVideo
                        ? 'border-[#10B981] bg-[#10B981] text-white'
                        : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {t.player.sleepEndOfVideo}
                  </button>
                </div>
              </div>
            )}

            {/* 7. Clean File & Playback Info Modal */}
            {drawerSubModal === 'info' && (
              <div data-testid="player-playback-info-card" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Info className="w-4 h-4 text-[#10B981]" />
                    <span>{t.player.playbackInfo}</span>
                  </h4>
                  <button
                    type="button"
                    data-testid="btn-close-submodal"
                    onClick={() => onChangeDrawerSubModal?.('none')}
                    aria-label={t.player.close}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-xl bg-black/50 border border-white/10 p-3.5 space-y-2.5 text-xs">
                  <div>
                    <span className="text-zinc-400 block text-[11px]">{item.folderName}</span>
                    <p className="font-bold text-white break-words">{item.title}</p>
                  </div>
                  <div className="flex justify-between gap-2 pt-2 border-t border-white/10">
                    <span className="text-zinc-400">{t.player.folderPathLabel}</span>
                    <span dir="ltr" className="font-mono-num text-zinc-200 truncate max-w-[65%]">
                      {item.folderPath}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">{t.player.resolutionLabel}</span>
                    <span className="font-mono-num text-white">
                      {videoDimensions ? `${videoDimensions.w} × ${videoDimensions.h}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">{t.sortModal.fields.duration}</span>
                    <span className="font-mono-num text-[#10B981]">
                      {formatTimestampSec(duration)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">{t.player.sizeLabel}</span>
                    <span className="font-mono-num text-white">
                      {formatBytes(item.sizeBytes, language)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">{t.player.formatLabel}</span>
                    <span dir="ltr" className="font-mono-num text-zinc-200">
                      {item.mimeType || (item.isStream ? 'STREAM' : 'VIDEO')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 pt-2 border-t border-white/10">
                    <span className="text-zinc-400">{t.player.activeTrackLabel}</span>
                    <span className="font-mono-num text-[#10B981]">
                      {playbackRate.toFixed(1)}x · {volumePct}% ·{' '}
                      {subtitlesEnabled ? t.player.subtitlesOn : t.player.subtitlesOff}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Temporary MX-Style Bottom Scrub Progress Bar when horizontal scrubbing with hidden HUD */}
      {isScrubbingWithHiddenHud && (
        <div
          data-testid="player-live-scrub-bar"
          dir="ltr"
          className="pointer-events-none absolute bottom-0 inset-x-0 z-20 px-4 pb-5 pt-6 bg-gradient-to-t from-black/80 via-black/30 to-transparent mada-badge-enter"
        >
          <div className="flex items-center gap-3">
            <span className="tabular-nums text-xs text-white/95 w-12 text-start font-mono-num font-semibold">
              {formatTimestampSec(displayedTimeSec)}
            </span>
            <div className="relative flex-1 h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-[#10B981] rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div
                className="absolute w-3.5 h-3.5 rounded-full bg-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.9)] -translate-x-1/2"
                style={{ left: `${progressPct}%` }}
              />
            </div>
            <span className="tabular-nums text-xs text-white/90 w-12 text-end font-mono-num">
              {formatTimestampSec(duration)}
            </span>
          </div>
        </div>
      )}

      {/* 4. ERGONOMIC BOTTOM CONTROL DECK (SCRUBBER + 3-ZONE CORNER ANCHORS) */}
      <div
        data-testid="player-bottom-hud"
        dir="ltr"
        aria-hidden={!hudVisible}
        onPointerDown={() => setIsHudInteracting(true)}
        onPointerUp={() => setIsHudInteracting(false)}
        onPointerCancel={() => setIsHudInteracting(false)}
        onTouchStart={() => setIsHudInteracting(true)}
        onTouchEnd={() => setIsHudInteracting(false)}
        className={`absolute bottom-0 inset-x-0 z-20 px-4 pb-4 pt-6 flex flex-col gap-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent transition-opacity duration-150 ${
          hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Row 1 — Sleek Scrubber Timeline */}
        <div className="flex items-center gap-3">
          <span className="tabular-nums text-xs text-white/90 w-12 text-start font-mono-num">
            {formatTimestampSec(displayedTimeSec)}
          </span>
          <div className="relative flex-1 h-5 flex items-center group cursor-pointer">
            <div className="w-full h-1 group-hover:h-1.5 rounded-full bg-white/25 overflow-hidden transition-[height] duration-150">
              <div
                className="h-full bg-[#10B981] rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute w-3.5 h-3.5 rounded-full bg-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.9)] -translate-x-1/2"
              style={{ left: `${progressPct}%` }}
            />
            <input
              type="range"
              data-testid="player-seek-slider"
              min={0}
              max={Math.max(1, duration)}
              step={0.1}
              value={Math.min(displayedTimeSec, Math.max(1, duration))}
              onPointerDown={() => setIsHudInteracting(true)}
              onPointerUp={() => setIsHudInteracting(false)}
              onPointerCancel={() => setIsHudInteracting(false)}
              onTouchStart={() => setIsHudInteracting(true)}
              onTouchEnd={() => setIsHudInteracting(false)}
              onChange={handleRangeChange}
              aria-label="Seek timeline"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
          <span className="tabular-nums text-xs text-white/90 w-12 text-end font-mono-num">
            {formatTimestampSec(duration)}
          </span>
        </div>

        {/* Row 2 — Symmetric 3-Column Grid locking Play/Pause to exact 50% horizontal center */}
        <div
          data-testid="player-bottom-transport-grid"
          className="grid grid-cols-[1fr_auto_1fr] items-center w-full gap-2"
        >
          {/* Left Cell: Smart Screen Lock */}
          <div className="flex items-center gap-2 justify-self-start">
            <button
              type="button"
              data-testid="btn-player-lock"
              onClick={() => {
                setIsLocked(true);
                onChangePopover('none');
                setShowUnlockButton(true);
                if (unlockTimerRef.current !== null) window.clearTimeout(unlockTimerRef.current);
                unlockTimerRef.current = window.setTimeout(() => setShowUnlockButton(false), 2600);
              }}
              aria-label={t.player.lockScreen}
              className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md border border-white/15 hover:bg-black/75 flex items-center justify-center transition-colors"
            >
              <Lock className="w-4 h-4 text-white" />
            </button>
          </div>

          {/* Center Cell: Perfectly Centered Transport Cluster with Generous Spacing */}
          <div className="flex items-center justify-center gap-8 sm:gap-11 justify-self-center">
            <button
              type="button"
              disabled={!hasPrevInPlaylist && currentTime <= 3}
              data-testid="btn-playlist-prev"
              aria-label={t.player.prevSmart}
              onClick={handleSmartPrevious}
              className="w-11 h-11 rounded-full hover:bg-white/15 active:bg-white/20 disabled:opacity-30 flex items-center justify-center transition-colors"
            >
              <SkipBack className="w-5 h-5 text-white" />
            </button>

            <button
              type="button"
              data-testid="btn-player-play-toggle"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? t.player.pause : t.player.play}
              className="w-12 h-12 rounded-full bg-[#10B981] hover:bg-emerald-400 text-white shadow-lg shadow-[#10B981]/30 flex items-center justify-center transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-white text-white" />
              ) : (
                <Play className="w-5 h-5 fill-white text-white ms-0.5" />
              )}
            </button>

            <button
              type="button"
              disabled={!hasNextInPlaylist}
              data-testid="btn-playlist-next"
              aria-label={t.player.nextItem}
              onClick={() => {
                scheduleAutoHideHud();
                if (hasNextInPlaylist && playlistQueue && onSelectPlaylistIndex) {
                  onSelectPlaylistIndex(playlistQueue.index + 1);
                }
              }}
              className="w-11 h-11 rounded-full hover:bg-white/15 active:bg-white/20 disabled:opacity-30 flex items-center justify-center transition-colors"
            >
              <SkipForward className="w-5 h-5 text-white" />
            </button>
          </div>

          {/* Right Cell: Aspect Cycle + PiP */}
          <div className="flex items-center gap-2 justify-self-end">
            <button
              type="button"
              data-testid="btn-player-aspect"
              onClick={handleCycleAspect}
              aria-label={`${t.player.aspectFit} (${aspectLabels[aspectMode]})`}
              className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                aspectMode !== 'fit'
                  ? 'bg-[#10B981]/90 border-[#10B981] text-white'
                  : 'bg-black/50 border-white/15 hover:bg-black/75 text-white'
              }`}
            >
              <Maximize className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-testid="btn-player-pip"
              onClick={handleTogglePip}
              aria-label={isPipActive ? t.player.pipExit : t.player.pipStart}
              className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                isPipActive
                  ? 'bg-[#10B981]/90 border-[#10B981] text-white'
                  : 'bg-black/50 border-white/15 hover:bg-black/75 text-white'
              }`}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
