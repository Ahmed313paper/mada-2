import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  CheckCheck,
  Download,
  Film,
  FolderSearch,
  Link2,
  Moon,
  Music,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  AppLanguage,
  AppTab,
  AppTheme,
  AudioDspState,
  AudioRepeatMode,
  MediaItem,
  MiniPlayerState,
  PinAccentColor,
  PinnedFolderMap,
  PlayerGestureSettings,
  ResumePlaybackState,
  SortConfig,
  VideoPlaylist,
} from './types/media';
import { getTranslations } from './utils/i18n';
import {
  filterValidMediaDuration,
  groupVideosIntoFolders,
  sortFolders,
  sortVideos,
} from './utils/mediaLogic';
import {
  addVideosToPlaylist,
  createVideoPlaylist,
  filterVisibleMediaItems,
  removeVideoFromPlaylist,
  renameVideoPlaylist,
  reorderPlaylistVideo,
  resolvePlaylistVideos,
} from './utils/libraryFilters';
import { filterAudioTracks, sortAudioTracks } from './utils/musicGrouping';
import {
  buildMusicPlayQueue,
  cycleRepeatMode,
  resolveNextTrackInQueue,
  resolvePrevTrackInQueue,
} from './utils/musicPlayback';
import { LONG_PRESS_POST_TRIGGER_GRACE_MS } from './utils/longPressSelection';
import {
  buildCopyFolderTarget,
  copyMediaItemsToFolder,
  deleteMediaItemsById,
  moveMediaItemsToFolder,
  renameMediaFolder,
  renameMediaItem,
} from './utils/fileManager';
import { DEFAULT_AUDIO_DSP_STATE } from './utils/audioWavTrimmer';
import { parseMadaBackup, serializeMadaBackup } from './utils/settingsBackup';
import {
  MadaUpdateInfo,
  checkForMadaUpdate,
  loadCachedMadaUpdate,
} from './utils/appUpdater';
import {
  TrashedMediaItem,
  createTrashedMediaItem,
  isItemTrashed,
  loadTrashedItems,
  partitionExpiredTrashItems,
  saveTrashedItems,
} from './utils/trashStorage';
import { audioPlaybackBus, subscribeNativeAudioState } from './utils/playbackTimeBus';
import {
  buildPlaylistIdsMap,
  deleteMediaFromStore,
  duplicateMediaInStore,
  loadAllMediaFromStore,
  refreshSavedResumeUris,
  updateMediaRecordsInStore,
} from './utils/persistentMediaStore';
import { Capacitor } from '@capacitor/core';
import {
  ExternalMediaPayload,
  clearNativeMusicMediaSession,
  consumePendingExternalMedia,
  convertExternalUriToPlayableSrc,
  copyNativeMediaFiles,
  deleteNativeMediaFiles,
  exitNativeApp,
  finishNativeActivity,
  hasNativeAllFilesAccess,
  isNativeAndroidOrIOS,
  moveNativeMediaFiles,
  moveNativeMediaToTrash,
  nativeAudioLoadAndPlay,
  nativeAudioPause,
  nativeAudioResume,
  nativeAudioSeek,
  nativeAudioSetRate,
  nativeAudioStop,
  openNativeVideoPlayer,
  permanentlyDeleteNativeMedia,
  renameNativeMediaFile,
  requestNativeAllFilesAccess,
  requestNativeNotificationPermission,
  restoreNativeMediaFromTrash,
  scanDeviceMedia,
  setNativeImmersiveMode,
  setNativeScreenOrientation,
  subscribeNativeMusicMediaActions,
  updateNativeMusicMediaSession,
} from './native/mediaScanner';
import { useBackGuard } from './hooks/useBackGuard';
import { useAudioDsp } from './hooks/useAudioDsp';
import { useMediaSession } from './hooks/useMediaSession';
import { usePWAInstall } from './hooks/usePWAInstall';
import { MadaSplashScreen } from './components/MadaSplashScreen';
import { HeaderActionButton } from './components/HeaderActionButton';
import {
  VideoFileModalKind,
  VideoSelectionState,
  VideoTab,
} from './components/VideoTab';
import {
  MusicFileModalKind,
  MusicSelectionState,
  MusicTab,
} from './components/MusicTab';
import {
  SettingsSheetKind,
  SettingsSubPage,
  SettingsTab,
} from './components/SettingsTab';
import { SmartDownloadModal } from './components/SmartDownloadModal';
import {
  ActivePlaylistQueue,
  PlayerDrawerSubModal,
  PlayerPopoverKind,
  VideoPlayerModal,
} from './components/VideoPlayerModal';
import {
  AudioStudioSheetTab,
  MusicStudioModal,
  NowPlayingSheetKind,
} from './components/MusicStudioModal';
import { FloatingResumePill } from './components/FloatingResumePill';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import {
  ImportScanModal,
  SortModal,
  StreamUrlModal,
} from './components/ActionModals';

const STORAGE_KEYS = {
  theme: 'mada_theme_v1',
  lang: 'mada_lang_v1',
  pinned: 'mada_pinned_folders_v1',
  sort: 'mada_sort_config_v1',
  resume: 'mada_resume_state_v1',
  gestures: 'mada_player_gestures_v2',
  favorites: 'mada_audio_favorites_v2',
  dsp: 'mada_audio_dsp_v2',
  hiddenFolders: 'mada_hidden_folders_v1',
  playlists: 'mada_video_playlists_v1',
  perFileResume: 'mada_per_file_resume_v1',
  lastWatched: 'mada_last_watched_folder_v1',
};

const DEFAULT_GESTURE_SETTINGS: PlayerGestureSettings = {
  leftDragLowersVolume: false,
  longPressSpeed: 2.0,
  doubleTapSeekSec: 10,
  autoResumeEnabled: true,
  headsetPauseOnDisconnect: true,
  showHiddenAndNomedia: false,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const autostartSkip = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const [showSplash, setShowSplash] = useState(!autostartSkip);
  const [activeTab, setActiveTab] = useState<AppTab>('video');

  const [theme, setTheme] = useState<AppTheme>(() =>
    loadJson<AppTheme>(STORAGE_KEYS.theme, 'oled')
  );
  const [language, setLanguage] = useState<AppLanguage>(() =>
    loadJson<AppLanguage>(STORAGE_KEYS.lang, 'ar')
  );
  const [pinnedMap, setPinnedMap] = useState<PinnedFolderMap>(() =>
    loadJson<PinnedFolderMap>(STORAGE_KEYS.pinned, {})
  );
  const [sortConfig, setSortConfig] = useState<SortConfig>(() =>
    loadJson<SortConfig>(STORAGE_KEYS.sort, { field: 'date', direction: 'desc' })
  );
  const [resumeState, setResumeState] = useState<ResumePlaybackState | null>(() => {
    const loaded = loadJson<ResumePlaybackState | null>(STORAGE_KEYS.resume, null);
    if (loaded?.mediaId?.startsWith('sample-')) return null;
    return loaded;
  });
  const [gestureSettings, setGestureSettings] = useState<PlayerGestureSettings>(() => {
    const loaded = loadJson<Partial<PlayerGestureSettings>>(
      STORAGE_KEYS.gestures,
      DEFAULT_GESTURE_SETTINGS
    );
    return {
      ...DEFAULT_GESTURE_SETTINGS,
      ...loaded,
      autoResumeEnabled: loaded.autoResumeEnabled !== false,
      headsetPauseOnDisconnect: loaded.headsetPauseOnDisconnect !== false,
      showHiddenAndNomedia: Boolean(loaded.showHiddenAndNomedia),
    };
  });
  const [favoriteIdsList, setFavoriteIdsList] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.favorites, []).filter((id) => !id.startsWith('sample-'))
  );
  const [dspState, setDspState] = useState<AudioDspState>(() =>
    loadJson<AudioDspState>(STORAGE_KEYS.dsp, DEFAULT_AUDIO_DSP_STATE)
  );
  const [hiddenFolderPaths, setHiddenFolderPaths] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.hiddenFolders, [])
  );
  const [videoPlaylists, setVideoPlaylists] = useState<VideoPlaylist[]>(() =>
    loadJson<VideoPlaylist[]>(STORAGE_KEYS.playlists, [])
  );
  const [perFileResumeMap, setPerFileResumeMap] = useState<Record<string, ResumePlaybackState>>(
    () => loadJson<Record<string, ResumePlaybackState>>(STORAGE_KEYS.perFileResume, {})
  );
  const [lastWatchedByFolder, setLastWatchedByFolder] = useState<Record<string, string>>(() =>
    loadJson<Record<string, string>>(STORAGE_KEYS.lastWatched, {})
  );
  const [trashItems, setTrashItems] = useState<TrashedMediaItem[]>(() => loadTrashedItems());
  const trashItemsRef = useRef<TrashedMediaItem[]>(trashItems);
  trashItemsRef.current = trashItems;

  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [selectedFolderPath, setSelectedFolderPath] = useState<string | null>(null);
  const [videoSelection, setVideoSelection] = useState<VideoSelectionState>({
    mode: null,
    keys: [],
  });
  const [videoFileModal, setVideoFileModal] = useState<VideoFileModalKind>(null);
  const [musicSelection, setMusicSelection] = useState<MusicSelectionState>({
    mode: null,
    keys: [],
  });
  const [musicFileModal, setMusicFileModal] = useState<MusicFileModalKind>(null);
  const [musicMenuTrackId, setMusicMenuTrackId] = useState<string | null>(null);
  const [expandedMusicGroupId, setExpandedMusicGroupId] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [clipboardItems, setClipboardItems] = useState<MediaItem[]>([]);

  const [activeVideo, setActiveVideo] = useState<MediaItem | null>(null);
  const [activeVideoInitial, setActiveVideoInitial] = useState<Partial<ResumePlaybackState> | null>(null);
  const [activePlaylistQueue, setActivePlaylistQueue] = useState<ActivePlaylistQueue | null>(null);
  const [videoPlayerPopover, setVideoPlayerPopover] = useState<PlayerPopoverKind>('none');
  const [videoDrawerSubModal, setVideoDrawerSubModal] = useState<PlayerDrawerSubModal>('none');
  const [miniPlayer, setMiniPlayer] = useState<MiniPlayerState | null>(null);
  const [musicStudioOpen, setMusicStudioOpen] = useState(false);
  const [nowPlayingSheet, setNowPlayingSheet] = useState<NowPlayingSheetKind>('none');
  const [nowPlayingStudioTab, setNowPlayingStudioTab] = useState<AudioStudioSheetTab>('eq');
  const [musicQueueIds, setMusicQueueIds] = useState<string[]>([]);
  const [musicShuffle, setMusicShuffle] = useState(false);
  const [musicRepeatMode, setMusicRepeatMode] = useState<AudioRepeatMode>('off');
  const [audioSleepRemainingSec, setAudioSleepRemainingSec] = useState(0);
  const [audioSleepAtEndOfTrack, setAudioSleepAtEndOfTrack] = useState(false);

  // A-B Repeat Loop state for Audio Studio
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);

  // Headset Auto-Pause & Import Success Emerald Toasts
  const [headsetToastVisible, setHeadsetToastVisible] = useState(false);
  const headsetToastTimerRef = useRef<number | null>(null);
  const [importToastMessage, setImportToastMessage] = useState<string | null>(null);
  const importToastTimerRef = useRef<number | null>(null);
  const lastLongPressTriggeredAtRef = useRef(0);
  const hasRequestedNotificationPermRef = useRef(false);
  const nativeLoadedTrackIdRef = useRef<string | null>(null);
  const lastNativePlayingStateRef = useRef<boolean>(false);
  const lastNativeRateRef = useRef<number>(1);
  const lastHandledExternalMediaKeyRef = useRef<string | null>(null);
  const externalReturnSourceAppRef = useRef<string | null>(null);

  const [allFilesAccessGranted, setAllFilesAccessGranted] = useState<boolean>(
    () => !isNativeAndroidOrIOS()
  );
  const [updateInfo, setUpdateInfo] = useState<MadaUpdateInfo | null>(() =>
    loadCachedMadaUpdate()
  );
  const [pendingAllFilesDelete, setPendingAllFilesDelete] = useState<
    | null
    | { kind: 'videos'; videos: MediaItem[]; showToast?: boolean }
    | { kind: 'delete_next'; video: MediaItem }
  >(null);

  const [sortModalOpen, setSortModalOpen] = useState(false);
  const [streamModalOpen, setStreamModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [headerDownloadOpen, setHeaderDownloadOpen] = useState(false);
  const [settingsSubPage, setSettingsSubPage] = useState<SettingsSubPage>(null);
  const [settingsSheet, setSettingsSheet] = useState<SettingsSheetKind>(null);
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const exitToastTimerRef = useRef<number | null>(null);

  const isNativeAudioEngineActive =
    isNativeAndroidOrIOS() &&
    !activeVideo &&
    Boolean(miniPlayer) &&
    miniPlayer?.mode === 'audio' &&
    miniPlayer?.item.kind === 'audio' &&
    !miniPlayer?.item.uri.startsWith('blob:');

  // Shared Audio + Web Audio DSP Engine for Web/PWA MiniPlayer & Music Studio
  // (Kept idle on Native Android where MadaAudioService runs native MediaPlayer + PARTIAL_WAKE_LOCK)
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const { fadeInAndPlay, fadeOutAndPause } = useAudioDsp(
    audioElRef,
    dspState,
    Boolean(miniPlayer) && !isNativeAudioEngineActive
  );
  const { isInstalled } = usePWAInstall();

  const triggerHeadsetToast = useCallback(() => {
    setHeadsetToastVisible(true);
    if (headsetToastTimerRef.current !== null) {
      window.clearTimeout(headsetToastTimerRef.current);
    }
    headsetToastTimerRef.current = window.setTimeout(() => {
      setHeadsetToastVisible(false);
    }, 3200);
  }, []);

  const triggerImportToast = useCallback((message: string) => {
    setImportToastMessage(message);
    if (importToastTimerRef.current !== null) {
      window.clearTimeout(importToastTimerRef.current);
    }
    importToastTimerRef.current = window.setTimeout(() => {
      setImportToastMessage(null);
    }, 3400);
  }, []);

  const triggerExitToast = useCallback(() => {
    setExitToastVisible(true);
    if (exitToastTimerRef.current !== null) {
      window.clearTimeout(exitToastTimerRef.current);
    }
    exitToastTimerRef.current = window.setTimeout(() => {
      setExitToastVisible(false);
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (headsetToastTimerRef.current !== null) {
        window.clearTimeout(headsetToastTimerRef.current);
      }
      if (importToastTimerRef.current !== null) {
        window.clearTimeout(importToastTimerRef.current);
      }
      if (exitToastTimerRef.current !== null) {
        window.clearTimeout(exitToastTimerRef.current);
      }
    };
  }, []);

  const t = getTranslations(language);
  const favoriteSet = useMemo(() => new Set(favoriteIdsList), [favoriteIdsList]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = language === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(language));
  }, [language]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.pinned, JSON.stringify(pinnedMap));
  }, [pinnedMap]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.sort, JSON.stringify(sortConfig));
  }, [sortConfig]);

  useEffect(() => {
    if (resumeState) {
      localStorage.setItem(STORAGE_KEYS.resume, JSON.stringify(resumeState));
    } else {
      localStorage.removeItem(STORAGE_KEYS.resume);
    }
  }, [resumeState]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.gestures, JSON.stringify(gestureSettings));
  }, [gestureSettings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteIdsList));
  }, [favoriteIdsList]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.dsp, JSON.stringify(dspState));
  }, [dspState]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.hiddenFolders, JSON.stringify(hiddenFolderPaths));
  }, [hiddenFolderPaths]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(videoPlaylists));
  }, [videoPlaylists]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.perFileResume, JSON.stringify(perFileResumeMap));
  }, [perFileResumeMap]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.lastWatched, JSON.stringify(lastWatchedByFolder));
  }, [lastWatchedByFolder]);

  useEffect(() => {
    saveTrashedItems(trashItems);
  }, [trashItems]);

  // Silent 24-hour Recycle Bin auto-purge
  const purgeExpiredTrash = useCallback(async () => {
    const current = trashItemsRef.current;
    if (current.length === 0) return;

    const { active, expired } = partitionExpiredTrashItems(current, Date.now());
    if (expired.length === 0) return;

    setTrashItems(active);
    saveTrashedItems(active);

    const expiredIds = new Set(expired.map((e) => e.id));
    setMediaItems((prev) => prev.filter((m) => !expiredIds.has(m.id)));
    void deleteMediaFromStore(Array.from(expiredIds));

    for (const entry of expired) {
      if (entry.uri.startsWith('blob:')) {
        URL.revokeObjectURL(entry.uri);
      }
      if (entry.originalItem.uri.startsWith('blob:') && entry.originalItem.uri !== entry.uri) {
        URL.revokeObjectURL(entry.originalItem.uri);
      }
      await permanentlyDeleteNativeMedia({
        trashPath: entry.trashPath,
        originalPath: entry.originalPath,
        uri: entry.uri,
        contentUri: entry.contentUri || entry.originalItem.contentUri,
      });
    }
  }, []);

  useEffect(() => {
    void purgeExpiredTrash();
  }, [purgeExpiredTrash]);

  useEffect(() => {
    if (activeTab === 'settings' || settingsSubPage === 'recycle_bin') {
      void purgeExpiredTrash();
    }
  }, [activeTab, settingsSubPage, purgeExpiredTrash]);

  // Sync shared HTML5 <audio> element with miniPlayer state
  // (Completely bypassed & unloaded on Native Android where Media3 ExoPlayer owns playback)
  useEffect(() => {
    const el = audioElRef.current;
    if (!el) return;

    if (!miniPlayer || isNativeAudioEngineActive || (isNativeAndroidOrIOS() && miniPlayer.mode === 'audio')) {
      el.pause();
      el.muted = true;
      el.currentTime = 0;
      if (el.hasAttribute('src')) {
        el.removeAttribute('src');
        el.load();
      }
      return;
    }

    el.muted = false;
    const targetHref = new URL(miniPlayer.item.uri, window.location.origin).href;
    if (el.src !== targetHref) {
      el.src = miniPlayer.item.uri;
      el.currentTime = miniPlayer.positionSec || 0;
    }

    el.playbackRate = miniPlayer.playbackRate || 1;
    (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;

    if (miniPlayer.isPlaying) {
      fadeInAndPlay(el).catch(() => {
        setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: false } : null));
      });
    } else {
      fadeOutAndPause(el);
    }
  }, [
    isNativeAudioEngineActive,
    miniPlayer?.item.id,
    miniPlayer?.item.uri,
    miniPlayer?.mode,
    miniPlayer?.isPlaying,
    miniPlayer?.playbackRate,
    fadeInAndPlay,
    fadeOutAndPause,
  ]);

  const performScan = useCallback(async () => {
    const [res, persisted] = await Promise.all([
      scanDeviceMedia(),
      loadAllMediaFromStore(),
    ]);

    setMediaItems((prev) => {
      const mergedById = new Map<string, MediaItem>();
      for (const item of persisted.items) {
        mergedById.set(item.id, item);
      }
      for (const item of prev) {
        if (
          !item.isSample &&
          (item.id.startsWith('local-') ||
            item.id.startsWith('stream-') ||
            item.id.startsWith('copy-'))
        ) {
          if (!mergedById.has(item.id)) {
            mergedById.set(item.id, item);
          }
        }
      }
      for (const item of res.items) {
        mergedById.set(item.id, item);
      }
      return filterValidMediaDuration(Array.from(mergedById.values()));
    });

    if (Object.keys(persisted.restoredPins).length > 0) {
      setPinnedMap((prev) => ({ ...persisted.restoredPins, ...prev }));
    }

    if (persisted.items.length > 0) {
      setResumeState((prevResume) => {
        const refreshed = refreshSavedResumeUris(
          persisted.items,
          prevResume,
          {},
          persisted.restoredPositions
        );
        return refreshed.resumeState;
      });
      setPerFileResumeMap((prevMap) => {
        const refreshed = refreshSavedResumeUris(
          persisted.items,
          null,
          prevMap,
          persisted.restoredPositions
        );
        return refreshed.perFileResumeMap;
      });
    }

    return res.items.length + persisted.items.length;
  }, []);

  const handleRefreshUpdateCheck = useCallback(async () => {
    const info = await checkForMadaUpdate();
    setUpdateInfo(info);
    return info;
  }, []);

  // SnapTube-style background update checker (~2 seconds after app launch)
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void checkForMadaUpdate().then((info) => {
        if (active) {
          setUpdateInfo(info);
        }
      });
    }, 2000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const refreshAllFilesAccessStatus = useCallback(async () => {
    if (!isNativeAndroidOrIOS()) {
      setAllFilesAccessGranted(true);
      return true;
    }
    const granted = await hasNativeAllFilesAccess();
    setAllFilesAccessGranted(granted);
    return granted;
  }, []);

  const handleRequestAllFilesAccessFromSettings = useCallback(async () => {
    const granted = await requestNativeAllFilesAccess();
    setAllFilesAccessGranted(granted);
    if (granted) {
      triggerImportToast(t.trash.allFilesDialog.enabledToast);
    } else {
      triggerImportToast(t.trash.allFilesDialog.stillDisabledToast);
    }
    return granted;
  }, [
    t.trash.allFilesDialog.enabledToast,
    t.trash.allFilesDialog.stillDisabledToast,
    triggerImportToast,
  ]);

  useEffect(() => {
    let active = true;
    void performScan().then(async () => {
      if (!active || !isNativeAndroidOrIOS()) return;
      const granted = await hasNativeAllFilesAccess();
      if (active) {
        setAllFilesAccessGranted(granted);
      }
    });

    if (!isNativeAndroidOrIOS()) {
      return () => {
        active = false;
      };
    }

    let appResumeCleanup: (() => void) | null = null;
    void import('@capacitor/app')
      .then(async (mod) => {
        if (!active || typeof mod.App?.addListener !== 'function') return;
        const handle = await mod.App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) {
            void refreshAllFilesAccessStatus();
            void performScan();
          }
        });
        if (!active) {
          void handle.remove();
        } else {
          appResumeCleanup = () => {
            void handle.remove();
          };
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
      appResumeCleanup?.();
    };
  }, [performScan, refreshAllFilesAccessStatus]);

  const isVideoSelectionMode =
    activeTab === 'video' &&
    videoSelection.mode !== null &&
    videoSelection.keys.length > 0;

  const isMusicSelectionMode =
    activeTab === 'music' &&
    musicSelection.mode !== null &&
    musicSelection.keys.length > 0;

  const isAnySelectionMode = isVideoSelectionMode || isMusicSelectionMode;

  const getCapacitorApp = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return null;
    try {
      const mod = await import('@capacitor/app');
      return mod.App;
    } catch {
      return null;
    }
  }, []);

  // Deterministic 8-level Back Navigation State Machine (lowest index -> highest priority)
  // Priority on Back:
  // 1. Active Modals / Drawers (Delete Confirm, Item Options, Popovers, QR/Update/About)
  // 2. Full-Screen Video Player (closes player + restores portrait & non-immersive mode)
  // 3. Full-Screen Audio Player / MusicStudioModal (minimizes back to Music tab)
  // 4. Multi-Select Mode (clears selection & restores Bottom Nav)
  // 5. Settings Sub-Page (returns to Settings root & restores Bottom Nav)
  // 6. Opened Folder / Playlist / Artist View (returns to tab root list)
  // 7. Non-Primary Root Tab (music / settings -> video root)
  // 8. Root Video Screen (1st back -> 2s toast, 2nd back within 2s -> exitNativeApp())
  useBackGuard(
    [
      // Level 7: Non-Primary Root Tab
      {
        id: 'non-video-tab',
        active: activeTab !== 'video',
        onBack: () => {
          setVideoSelection({ mode: null, keys: [] });
          setVideoFileModal(null);
          setMusicSelection({ mode: null, keys: [] });
          setMusicFileModal(null);
          setMusicMenuTrackId(null);
          setExpandedMusicGroupId(null);
          setSelectedPlaylistId(null);
          setSettingsSheet(null);
          setSettingsSubPage(null);
          setActiveTab('video');
        },
      },
      // Level 6: Opened Folder / Music Group View
      {
        id: 'folder-view',
        active: activeTab === 'video' && selectedFolderPath !== null,
        onBack: () => {
          setVideoSelection({ mode: null, keys: [] });
          setSelectedFolderPath(null);
        },
      },
      {
        id: 'music-expanded-group',
        active: activeTab === 'music' && expandedMusicGroupId !== null,
        onBack: () => {
          setMusicSelection({ mode: null, keys: [] });
          setExpandedMusicGroupId(null);
        },
      },
      // Level 5: Settings Sub-Page
      {
        id: 'settings-subpage',
        active: activeTab === 'settings' && settingsSubPage !== null,
        onBack: () => {
          setSettingsSheet(null);
          setSettingsSubPage(null);
        },
      },
      // Level 4: Multi-Select Mode
      {
        id: 'video-selection',
        active: isVideoSelectionMode,
        onBack: () => setVideoSelection({ mode: null, keys: [] }),
      },
      {
        id: 'music-selection',
        active: isMusicSelectionMode,
        onBack: () => setMusicSelection({ mode: null, keys: [] }),
      },
      // Level 3: Full-Screen Audio Player / Music Studio
      {
        id: 'music-studio',
        active: musicStudioOpen,
        onBack: () => {
          setNowPlayingSheet('none');
          setMusicStudioOpen(false);
          if (
            externalReturnSourceAppRef.current === 'rasid' &&
            miniPlayer?.item.id.startsWith('external-audio-')
          ) {
            externalReturnSourceAppRef.current = null;
            nativeLoadedTrackIdRef.current = null;
            lastNativePlayingStateRef.current = false;
            void nativeAudioStop();
            void clearNativeMusicMediaSession();
            setMiniPlayer(null);
            void finishNativeActivity();
          }
        },
      },
      // Level 2: Full-Screen Video Player
      {
        id: 'video-player',
        active: activeVideo !== null,
        onBack: () => {
          const shouldReturnToRasid =
            externalReturnSourceAppRef.current === 'rasid' &&
            activeVideo?.id.startsWith('external-video-');
          setVideoDrawerSubModal('none');
          setVideoPlayerPopover('none');
          setActiveVideo(null);
          setActivePlaylistQueue(null);
          void setNativeImmersiveMode(false);
          void setNativeScreenOrientation('portrait');
          if (shouldReturnToRasid) {
            externalReturnSourceAppRef.current = null;
            void finishNativeActivity();
          }
        },
      },
      // Level 1 (Highest Priority): Active Modals, Sheets & Drawers
      {
        id: 'settings-sheet',
        active: activeTab === 'settings' && settingsSheet !== null,
        onBack: () => setSettingsSheet(null),
      },
      {
        id: 'video-file-modal',
        active: activeTab === 'video' && videoFileModal !== null,
        onBack: () => {
          setSelectedPlaylistId(null);
          setVideoFileModal(null);
        },
      },
      {
        id: 'music-file-modal',
        active: activeTab === 'music' && musicFileModal !== null,
        onBack: () => setMusicFileModal(null),
      },
      {
        id: 'music-track-options-sheet',
        active: activeTab === 'music' && musicMenuTrackId !== null,
        onBack: () => setMusicMenuTrackId(null),
      },
      {
        id: 'playlist-detail-view',
        active:
          activeTab === 'video' &&
          videoFileModal === 'playlists_manager' &&
          selectedPlaylistId !== null,
        onBack: () => setSelectedPlaylistId(null),
      },
      {
        id: 'sort-modal',
        active: sortModalOpen,
        onBack: () => setSortModalOpen(false),
      },
      {
        id: 'stream-modal',
        active: streamModalOpen,
        onBack: () => setStreamModalOpen(false),
      },
      {
        id: 'import-modal',
        active: importModalOpen,
        onBack: () => setImportModalOpen(false),
      },
      {
        id: 'header-download-center',
        active: headerDownloadOpen,
        onBack: () => setHeaderDownloadOpen(false),
      },
      {
        id: 'now-playing-sheet',
        active: musicStudioOpen && nowPlayingSheet !== 'none',
        onBack: () => setNowPlayingSheet('none'),
      },
      {
        id: 'video-player-popover',
        active: activeVideo !== null && videoPlayerPopover !== 'none',
        onBack: () => {
          setVideoDrawerSubModal('none');
          setVideoPlayerPopover('none');
        },
      },
      {
        id: 'video-player-submodal',
        active: activeVideo !== null && videoDrawerSubModal !== 'none',
        onBack: () => setVideoDrawerSubModal('none'),
      },
      {
        id: 'all-files-permission-dialog',
        active: pendingAllFilesDelete !== null,
        onBack: () => setPendingAllFilesDelete(null),
      },
    ],
    {
      getCapacitorApp,
      onRootBackPrompt: triggerExitToast,
      onRootExit: exitNativeApp,
      exitWindowMs: 2000,
    }
  );

  const nonTrashedMediaItems = useMemo(
    () => mediaItems.filter((item) => !isItemTrashed(item, trashItems)),
    [mediaItems, trashItems]
  );

  const visibleMediaItems = useMemo(
    () =>
      filterVisibleMediaItems(
        nonTrashedMediaItems,
        hiddenFolderPaths,
        gestureSettings.showHiddenAndNomedia
      ),
    [nonTrashedMediaItems, hiddenFolderPaths, gestureSettings.showHiddenAndNomedia]
  );

  const sortedFolders = useMemo(() => {
    const grouped = groupVideosIntoFolders(visibleMediaItems);
    return sortFolders(grouped, sortConfig, pinnedMap, language);
  }, [visibleMediaItems, sortConfig, pinnedMap, language]);

  useEffect(() => {
    if (selectedFolderPath && !sortedFolders.some((f) => f.folderPath === selectedFolderPath)) {
      setSelectedFolderPath(null);
    }
  }, [selectedFolderPath, sortedFolders]);

  const handleToggleHiddenFolder = (folderPath: string) => {
    setHiddenFolderPaths((prev) =>
      prev.includes(folderPath)
        ? prev.filter((p) => p !== folderPath)
        : [...prev, folderPath]
    );
  };

  const handlePinFolder = (folderPath: string, color: PinAccentColor | null) => {
    setPinnedMap((prev) => {
      const next = { ...prev };
      if (color === null) {
        delete next[folderPath];
      } else {
        next[folderPath] = color;
      }
      return next;
    });
    const folderUpdates = mediaItems
      .filter((m) => m.folderPath === folderPath)
      .map((m) => ({ id: m.id, patch: { pinnedColor: color } }));
    if (folderUpdates.length > 0) {
      void updateMediaRecordsInStore(folderUpdates);
    }
  };

  const handleRenameFolder = (oldFolderPath: string, newName: string) => {
    const res = renameMediaFolder({
      items: mediaItems,
      pinnedMap,
      resumeState,
      oldFolderPath,
      newName,
    });
    setMediaItems(res.items);
    setPinnedMap(res.pinnedMap);
    setResumeState(res.resumeState);
    if (res.nextFolderPath !== oldFolderPath) {
      const renamedUpdates = res.items
        .filter((m) => m.kind === 'video' && m.folderPath === res.nextFolderPath)
        .map((m) => ({
          id: m.id,
          patch: {
            folderName: m.folderName,
            folderPath: m.folderPath,
            album: m.album,
          },
        }));
      if (renamedUpdates.length > 0) {
        void updateMediaRecordsInStore(renamedUpdates);
      }
    }
    setHiddenFolderPaths((prev) =>
      prev.map((p) => (p === oldFolderPath ? res.nextFolderPath : p))
    );
    setLastWatchedByFolder((prev) => {
      if (!prev[oldFolderPath]) return prev;
      const next = { ...prev };
      next[res.nextFolderPath] = next[oldFolderPath];
      delete next[oldFolderPath];
      return next;
    });
    setPerFileResumeMap((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [id, entry] of Object.entries(next)) {
        if (entry.folderPath === oldFolderPath) {
          next[id] = { ...entry, folderPath: res.nextFolderPath };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    if (selectedFolderPath === oldFolderPath) {
      setSelectedFolderPath(res.nextFolderPath);
    }
  };

  const handleRenameVideo = (itemId: string, newTitle: string) => {
    const target = mediaItems.find((m) => m.id === itemId);
    const res = renameMediaItem({
      items: mediaItems,
      resumeState,
      itemId,
      newTitle,
    });
    setMediaItems(res.items);
    setResumeState(res.resumeState);
    const updatedItem = res.items.find((m) => m.id === itemId);
    if (updatedItem) {
      void updateMediaRecordsInStore([
        { id: itemId, patch: { title: updatedItem.title } },
      ]);
    }
    setPerFileResumeMap((prev) =>
      prev[itemId] ? { ...prev, [itemId]: { ...prev[itemId], title: newTitle.trim() || prev[itemId].title } } : prev
    );
    if (target) {
      void renameNativeMediaFile({ filePath: target.filePath, uri: target.uri }, newTitle);
    }
  };

  const handleMoveItems = (
    itemIds: Set<string>,
    targetFolderName: string,
    targetFolderPath?: string
  ) => {
    const movedTargets = mediaItems
      .filter((m) => itemIds.has(m.id))
      .map((m) => ({ filePath: m.filePath, uri: m.uri }));

    const res = moveMediaItemsToFolder({
      items: mediaItems,
      pinnedMap,
      resumeState,
      targetItemIds: itemIds,
      targetFolderName,
      targetFolderPath,
    });
    setMediaItems(res.items);
    setPinnedMap(res.pinnedMap);
    setResumeState(res.resumeState);
    const movedUpdates = res.items
      .filter((m) => itemIds.has(m.id))
      .map((m) => ({
        id: m.id,
        patch: {
          folderName: m.folderName,
          folderPath: m.folderPath,
          album: m.album,
        },
      }));
    if (movedUpdates.length > 0) {
      void updateMediaRecordsInStore(movedUpdates);
    }
    if (movedTargets.length > 0) {
      void moveNativeMediaFiles(movedTargets, res.resolvedFolderPath);
    }

    if (selectedFolderPath) {
      const stillHasVideosInCurrent = res.items.some(
        (m) => m.kind === 'video' && m.folderPath === selectedFolderPath
      );
      if (!stillHasVideosInCurrent) {
        setSelectedFolderPath(null);
      }
    }
  };

  const handlePasteItems = (
    targetFolder: { folderName: string; folderPath: string } | null
  ) => {
    if (clipboardItems.length === 0) return;

    const copiedTargets = clipboardItems.map((m) => ({
      filePath: m.filePath,
      uri: m.uri,
    }));
    const existingPaths = new Set(sortedFolders.map((f) => f.folderPath));
    const destination =
      targetFolder ||
      buildCopyFolderTarget(clipboardItems, existingPaths, t.fileManager.copySuffix);

    const res = copyMediaItemsToFolder({
      items: mediaItems,
      sourceItems: clipboardItems,
      targetFolderName: destination.folderName,
      targetFolderPath: destination.folderPath,
    });
    const newClones = res.items.slice(0, res.copiedCount);
    const copyPairs = newClones.map((clone, idx) => ({
      sourceId: clipboardItems[idx]?.id || '',
      newItem: clone,
    })).filter((p) => Boolean(p.sourceId));
    if (copyPairs.length > 0) {
      void duplicateMediaInStore(copyPairs);
    }
    setMediaItems(res.items);
    setClipboardItems([]);
    if (copiedTargets.length > 0) {
      void copyNativeMediaFiles(copiedTargets, destination.folderPath);
    }
  };

  const moveVideosToTrash = useCallback(
    async (videos: MediaItem[], options?: { showToast?: boolean }) => {
      if (videos.length === 0) return;

      if (isNativeAndroidOrIOS()) {
        const hasNativeTargets = videos.some((v) => !v.uri.startsWith('blob:'));
        if (hasNativeTargets) {
          const granted = await refreshAllFilesAccessStatus();
          if (!granted) {
            setPendingAllFilesDelete({
              kind: 'videos',
              videos,
              showToast: options?.showToast,
            });
            return;
          }
        }
      }

      const now = Date.now();
      const initialEntries = videos.map((v, idx) =>
        createTrashedMediaItem(v, undefined, now + idx)
      );
      const trashedIdSet = new Set(videos.map((v) => v.id));

      setTrashItems((prev) => [
        ...initialEntries,
        ...prev.filter((entry) => !trashedIdSet.has(entry.id)),
      ]);

      setResumeState((prev) => (prev && trashedIdSet.has(prev.mediaId) ? null : prev));
      setLastWatchedByFolder((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [folder, mediaId] of Object.entries(next)) {
          if (trashedIdSet.has(mediaId)) {
            delete next[folder];
            changed = true;
          }
        }
        return changed ? next : prev;
      });

      if (miniPlayer && trashedIdSet.has(miniPlayer.item.id)) {
        setMiniPlayer(null);
        setMusicStudioOpen(false);
        audioPlaybackBus.reset();
        nativeLoadedTrackIdRef.current = null;
        void nativeAudioStop();
        void clearNativeMusicMediaSession();
      }

      if (options?.showToast) {
        triggerImportToast(t.trash.movedToTrashToast(videos.length));
      }

      // Filesystem-first atomic move into mada_trash (zero Android system delete dialog)
      for (let i = 0; i < videos.length; i++) {
        const video = videos[i];
        const initial = initialEntries[i];
        const displayName = video.filePath
          ? video.filePath.split(/[/\\]/).pop()
          : `${video.title}.mp4`;
        const nativeMove = await moveNativeMediaToTrash({
          id: video.id,
          filePath: video.filePath,
          uri: video.uri,
          contentUri: video.contentUri,
          displayName,
        });

        if (nativeMove.needsAllFilesPermission) {
          setAllFilesAccessGranted(false);
          setTrashItems((prev) => prev.filter((entry) => !trashedIdSet.has(entry.id)));
          setPendingAllFilesDelete({
            kind: 'videos',
            videos: videos.slice(i),
            showToast: options?.showToast,
          });
          return;
        }

        if (nativeMove.cancelled) {
          setTrashItems((prev) => prev.filter((entry) => entry.id !== video.id));
          continue;
        }

        if (nativeMove.moved || nativeMove.trashPath) {
          const finalized = createTrashedMediaItem(video, nativeMove, initial.trashedAt);
          setTrashItems((prev) =>
            prev.map((entry) => (entry.id === video.id ? finalized : entry))
          );
          if (!video.uri.startsWith('blob:')) {
            setMediaItems((prev) => prev.filter((m) => m.id !== video.id));
            void deleteMediaFromStore([video.id]);
          }
        }
      }
    },
    [miniPlayer, refreshAllFilesAccessStatus, t.trash, triggerImportToast]
  );

  const handleDeleteItems = (itemIds: Set<string>) => {
    const matchedItems = mediaItems.filter((m) => itemIds.has(m.id));
    const videoTargets = matchedItems.filter((m) => m.kind === 'video');
    const audioTargets = matchedItems.filter((m) => m.kind !== 'video');

    if (videoTargets.length > 0) {
      void moveVideosToTrash(videoTargets, { showToast: true });
    }

    if (audioTargets.length === 0) {
      if (selectedFolderPath && allFilesAccessGranted) {
        const trashedVideoIds = new Set(videoTargets.map((v) => v.id));
        const stillHasVideosInCurrent = visibleMediaItems.some(
          (m) =>
            m.kind === 'video' &&
            m.folderPath === selectedFolderPath &&
            !trashedVideoIds.has(m.id)
        );
        if (!stillHasVideosInCurrent) {
          setSelectedFolderPath(null);
        }
      }
      return;
    }

    const audioIdSet = new Set(audioTargets.map((a) => a.id));
    const deletedTargets = audioTargets.map((m) => ({ filePath: m.filePath, uri: m.uri }));

    const res = deleteMediaItemsById({
      items: mediaItems,
      pinnedMap,
      favoriteIds: favoriteIdsList,
      resumeState,
      idsToDelete: audioIdSet,
    });

    setMediaItems(res.items);
    setPinnedMap(res.pinnedMap);
    setFavoriteIdsList(res.favoriteIds);
    setResumeState(res.resumeState);
    void deleteMediaFromStore(Array.from(audioIdSet));
    setPerFileResumeMap((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const id of audioIdSet) {
        if (next[id]) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setVideoPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        videoIds: pl.videoIds.filter((id) => !audioIdSet.has(id)),
      }))
    );

    if (miniPlayer && audioIdSet.has(miniPlayer.item.id)) {
      setMiniPlayer(null);
      setMusicStudioOpen(false);
      nativeLoadedTrackIdRef.current = null;
      lastNativePlayingStateRef.current = false;
      audioPlaybackBus.reset();
      void nativeAudioStop();
      void clearNativeMusicMediaSession();
    }

    for (const blobUri of res.orphanBlobUris) {
      URL.revokeObjectURL(blobUri);
    }
    if (deletedTargets.length > 0) {
      void deleteNativeMediaFiles(deletedTargets);
    }
  };

  const handleSelectAllInCurrentTab = () => {
    if (activeTab === 'music') {
      const allAudio = sortAudioTracks(
        filterAudioTracks(visibleMediaItems, 'all', favoriteSet),
        sortConfig,
        language
      );
      if (musicSelection.mode === 'folder') {
        const folderKeys = Array.from(new Set(allAudio.map((a) => a.folderPath || '/Music')));
        setMusicSelection({ mode: 'folder', keys: folderKeys });
      } else {
        setMusicSelection({ mode: 'audio', keys: allAudio.map((a) => a.id) });
      }
      return;
    }

    if (selectedFolderPath) {
      const folder = sortedFolders.find((f) => f.folderPath === selectedFolderPath);
      if (!folder) return;
      const allIds = sortVideos(folder.items, sortConfig, language).map((v) => v.id);
      setVideoSelection({ mode: 'video', keys: allIds });
    } else {
      const allFolderPaths = sortedFolders.map((f) => f.folderPath);
      setVideoSelection({ mode: 'folder', keys: allFolderPaths });
    }
  };

  const handleToggleFavorite = (trackId: string) => {
    setFavoriteIdsList((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const handlePlayVideo = (
    item: MediaItem,
    resumeOverride?: Partial<ResumePlaybackState> | null,
    playlistQueueOverride?: ActivePlaylistQueue | null
  ) => {
    nativeLoadedTrackIdRef.current = null;
    lastNativePlayingStateRef.current = false;
    void nativeAudioStop();
    void clearNativeMusicMediaSession();
    audioPlaybackBus.reset();
    setMiniPlayer(null);
    setMusicStudioOpen(false);
    setVideoDrawerSubModal('none');
    setVideoPlayerPopover('none');
    if (playlistQueueOverride !== undefined) {
      setActivePlaylistQueue(playlistQueueOverride);
    } else {
      const folder = sortedFolders.find((f) => f.folderPath === item.folderPath);
      if (folder && folder.items.length > 0) {
        const ordered = sortVideos(folder.items, sortConfig, language);
        const idx = ordered.findIndex((v) => v.id === item.id);
        setActivePlaylistQueue(
          idx >= 0
            ? { playlistName: folder.folderName, items: ordered, index: idx }
            : null
        );
      } else {
        setActivePlaylistQueue(null);
      }
    }
    setLastWatchedByFolder((prev) => ({
      ...prev,
      [item.folderPath]: item.id,
    }));
    let resolvedInitial: Partial<ResumePlaybackState> | null = null;
    if (resumeOverride) {
      resolvedInitial = resumeOverride;
    } else if (gestureSettings.autoResumeEnabled) {
      const perFileSaved = perFileResumeMap[item.id];
      if (perFileSaved) {
        resolvedInitial = perFileSaved;
      } else if (resumeState && resumeState.mediaId === item.id) {
        resolvedInitial = resumeState;
      }
    }

    const isLocalNativeVideo =
      isNativeAndroidOrIOS() &&
      !item.isStream &&
      item.kind === 'video' &&
      Boolean(item.contentUri || item.filePath || item.uri.includes('/_capacitor_file_/'));

    if (isLocalNativeVideo) {
      const shouldReturnToRasid =
        externalReturnSourceAppRef.current === 'rasid' &&
        item.id.startsWith('external-video-');
      void openNativeVideoPlayer({
        contentUri: item.contentUri,
        filePath: item.filePath,
        uri: item.uri,
        title: item.title,
        mimeType: item.mimeType,
        startTimeSec: resolvedInitial?.positionSec ?? 0,
        playbackRate: resolvedInitial?.playbackRate ?? 1,
        subtitleText: item.defaultSrt,
        trackId: item.id,
      }).then((res) => {
        if (!res) {
          // Fallback to WebView player if native activity is unavailable
          setActiveVideoInitial(resolvedInitial);
          setActiveVideo(item);
          return;
        }
        if (typeof res.positionSec === 'number') {
          const nextPos = res.ended ? 0 : Math.max(0, res.positionSec);
          const nextDur = Math.max(
            1,
            res.durationSec && res.durationSec > 0
              ? res.durationSec
              : item.durationMs / 1000
          );
          const savedState: ResumePlaybackState = {
            mediaId: item.id,
            title: item.title,
            folderPath: item.folderPath,
            uri: item.uri,
            positionSec: nextPos,
            durationSec: nextDur,
            playbackRate: res.playbackRate ?? resolvedInitial?.playbackRate ?? 1,
            subtitlesEnabled: resolvedInitial?.subtitlesEnabled ?? false,
            subtitleOffsetSec: resolvedInitial?.subtitleOffsetSec ?? 0,
            audioDelaySec: resolvedInitial?.audioDelaySec ?? 0,
            updatedAt: Date.now(),
          };
          if (gestureSettings.autoResumeEnabled) {
            setResumeState(savedState);
            setPerFileResumeMap((prev) => ({
              ...prev,
              [savedState.mediaId]: savedState,
            }));
            void updateMediaRecordsInStore([
              { id: savedState.mediaId, patch: { lastPosition: savedState.positionSec } },
            ]);
          }
        }
        if (shouldReturnToRasid) {
          externalReturnSourceAppRef.current = null;
          void finishNativeActivity();
        }
      });
      return;
    }

    setActiveVideoInitial(resolvedInitial);
    setActiveVideo(item);
  };

  const handleDeleteAndNext = useCallback(
    async (targetVideo: MediaItem) => {
      if (isNativeAndroidOrIOS() && !targetVideo.uri.startsWith('blob:')) {
        const granted = await refreshAllFilesAccessStatus();
        if (!granted) {
          setPendingAllFilesDelete({ kind: 'delete_next', video: targetVideo });
          return;
        }
      }

      const initialEntry = createTrashedMediaItem(targetVideo);

      setTrashItems((prev) => [
        initialEntry,
        ...prev.filter((entry) => entry.id !== targetVideo.id),
      ]);

      setResumeState((prev) => (prev?.mediaId === targetVideo.id ? null : prev));
      setLastWatchedByFolder((prev) => {
        if (prev[targetVideo.folderPath] !== targetVideo.id) return prev;
        const next = { ...prev };
        delete next[targetVideo.folderPath];
        return next;
      });

      const queueItems = activePlaylistQueue?.items || [];
      const currentIdx = activePlaylistQueue?.index ?? 0;
      const remainingItems = queueItems.filter(
        (v) => v.id !== targetVideo.id && !isItemTrashed(v, trashItemsRef.current)
      );

      if (remainingItems.length > 0 && activePlaylistQueue) {
        const nextIndex = currentIdx < remainingItems.length ? currentIdx : 0;
        const nextVideo = remainingItems[nextIndex];
        setActivePlaylistQueue({
          ...activePlaylistQueue,
          items: remainingItems,
          index: nextIndex,
        });
        setLastWatchedByFolder((prev) => ({
          ...prev,
          [nextVideo.folderPath]: nextVideo.id,
        }));
        if (gestureSettings.autoResumeEnabled) {
          const perFileSaved = perFileResumeMap[nextVideo.id];
          setActiveVideoInitial(perFileSaved || null);
        } else {
          setActiveVideoInitial(null);
        }
        setActiveVideo(nextVideo);
      } else {
        setVideoDrawerSubModal('none');
        setVideoPlayerPopover('none');
        setActiveVideo(null);
        setActivePlaylistQueue(null);
        triggerImportToast(t.trash.movedLastVideoToast);
      }

      // Filesystem-first atomic move into mada_trash (zero Android system delete dialog)
      const displayName = targetVideo.filePath
        ? targetVideo.filePath.split(/[/\\]/).pop()
        : `${targetVideo.title}.mp4`;
      const nativeMove = await moveNativeMediaToTrash({
        id: targetVideo.id,
        filePath: targetVideo.filePath,
        uri: targetVideo.uri,
        contentUri: targetVideo.contentUri,
        displayName,
      });

      if (nativeMove.needsAllFilesPermission) {
        setAllFilesAccessGranted(false);
        setTrashItems((prev) => prev.filter((entry) => entry.id !== targetVideo.id));
        setPendingAllFilesDelete({ kind: 'delete_next', video: targetVideo });
        return;
      }

      if (nativeMove.cancelled) {
        setTrashItems((prev) => prev.filter((entry) => entry.id !== targetVideo.id));
        return;
      }

      if (nativeMove.moved || nativeMove.trashPath) {
        const finalizedEntry = createTrashedMediaItem(
          targetVideo,
          nativeMove,
          initialEntry.trashedAt
        );
        setTrashItems((prev) =>
          prev.map((entry) => (entry.id === targetVideo.id ? finalizedEntry : entry))
        );
        if (!targetVideo.uri.startsWith('blob:')) {
          setMediaItems((prev) => prev.filter((m) => m.id !== targetVideo.id));
          void deleteMediaFromStore([targetVideo.id]);
        }
      }
    },
    [
      activePlaylistQueue,
      gestureSettings.autoResumeEnabled,
      perFileResumeMap,
      refreshAllFilesAccessStatus,
      t.trash.movedLastVideoToast,
      triggerImportToast,
    ]
  );

  const handleConfirmOpenAllFilesSettings = useCallback(async () => {
    const pending = pendingAllFilesDelete;
    const granted = await requestNativeAllFilesAccess();
    setAllFilesAccessGranted(granted);

    if (!granted) {
      triggerImportToast(t.trash.allFilesDialog.stillDisabledToast);
      return;
    }

    setPendingAllFilesDelete(null);
    triggerImportToast(t.trash.allFilesDialog.enabledToast);

    if (!pending) return;
    if (pending.kind === 'videos') {
      await moveVideosToTrash(pending.videos, { showToast: pending.showToast });
    } else if (pending.kind === 'delete_next') {
      await handleDeleteAndNext(pending.video);
    }
  }, [
    handleDeleteAndNext,
    moveVideosToTrash,
    pendingAllFilesDelete,
    t.trash.allFilesDialog.enabledToast,
    t.trash.allFilesDialog.stillDisabledToast,
    triggerImportToast,
  ]);

  const handleRestoreTrashItem = useCallback(
    async (entry: TrashedMediaItem) => {
      const restored = await restoreNativeMediaFromTrash({
        trashPath: entry.trashPath,
        originalPath: entry.originalPath,
      });

      setTrashItems((prev) => prev.filter((item) => item.id !== entry.id));

      const restoredMediaItem: MediaItem = {
        ...entry.originalItem,
        filePath: restored.filePath || entry.originalItem.filePath,
        uri: restored.uri || entry.originalItem.uri,
        contentUri: restored.contentUri || entry.contentUri || entry.originalItem.contentUri,
      };

      setMediaItems((prev) => {
        const exists = prev.some((m) => m.id === restoredMediaItem.id);
        if (exists) {
          return prev.map((m) =>
            m.id === restoredMediaItem.id
              ? {
                  ...m,
                  ...restoredMediaItem,
                  uri: restored.uri || m.uri || restoredMediaItem.uri,
                }
              : m
          );
        }
        return [restoredMediaItem, ...prev];
      });

      triggerImportToast(t.trash.restoredToast);
    },
    [t.trash.restoredToast, triggerImportToast]
  );

  const handlePermanentlyDeleteTrashItem = useCallback(
    async (entry: TrashedMediaItem) => {
      setTrashItems((prev) => prev.filter((item) => item.id !== entry.id));
      setMediaItems((prev) => prev.filter((m) => m.id !== entry.id));
      setVideoPlaylists((prev) =>
        prev.map((pl) => ({
          ...pl,
          videoIds: pl.videoIds.filter((id) => id !== entry.id),
        }))
      );
      void deleteMediaFromStore([entry.id]);

      if (entry.uri.startsWith('blob:')) {
        URL.revokeObjectURL(entry.uri);
      }
      if (entry.originalItem.uri.startsWith('blob:') && entry.originalItem.uri !== entry.uri) {
        URL.revokeObjectURL(entry.originalItem.uri);
      }

      await permanentlyDeleteNativeMedia({
        trashPath: entry.trashPath,
        originalPath: entry.originalPath,
        uri: entry.uri,
        contentUri: entry.contentUri || entry.originalItem.contentUri,
      });

      triggerImportToast(t.trash.permanentlyDeletedToast);
    },
    [t.trash.permanentlyDeletedToast, triggerImportToast]
  );

  const handleEmptyTrash = useCallback(async () => {
    const snapshot = [...trashItemsRef.current];
    if (snapshot.length === 0) return;

    const idsToRemove = new Set(snapshot.map((e) => e.id));
    setTrashItems([]);
    setMediaItems((prev) => prev.filter((m) => !idsToRemove.has(m.id)));
    setVideoPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        videoIds: pl.videoIds.filter((id) => !idsToRemove.has(id)),
      }))
    );
    void deleteMediaFromStore(Array.from(idsToRemove));

    for (const entry of snapshot) {
      if (entry.uri.startsWith('blob:')) {
        URL.revokeObjectURL(entry.uri);
      }
      if (entry.originalItem.uri.startsWith('blob:') && entry.originalItem.uri !== entry.uri) {
        URL.revokeObjectURL(entry.originalItem.uri);
      }
      await permanentlyDeleteNativeMedia({
        trashPath: entry.trashPath,
        originalPath: entry.originalPath,
        uri: entry.uri,
        contentUri: entry.contentUri || entry.originalItem.contentUri,
      });
    }

    triggerImportToast(t.trash.emptiedTrashToast);
  }, [t.trash.emptiedTrashToast, triggerImportToast]);

  const syncPlaylistIdsToStore = useCallback(
    (nextPlaylists: VideoPlaylist[]) => {
      const map = buildPlaylistIdsMap(nextPlaylists);
      const updates = mediaItems
        .filter((m) => !m.isStream && !m.isSample)
        .map((m) => ({
          id: m.id,
          patch: { playlistIds: map.get(m.id) ?? [] },
        }));
      if (updates.length > 0) {
        void updateMediaRecordsInStore(updates);
      }
    },
    [mediaItems]
  );

  const handleAddToExistingPlaylist = (playlistId: string, videoIds: string[]) => {
    setVideoPlaylists((prev) => {
      const next = addVideosToPlaylist(prev, playlistId, videoIds);
      syncPlaylistIdsToStore(next);
      return next;
    });
  };

  const handleCreatePlaylistAndAdd = (playlistName: string, videoIds: string[]) => {
    const created = createVideoPlaylist(playlistName, videoIds);
    setVideoPlaylists((prev) => {
      const next = [created, ...prev];
      syncPlaylistIdsToStore(next);
      return next;
    });
  };

  const handleCreateEmptyPlaylist = (playlistName: string) => {
    const created = createVideoPlaylist(playlistName, []);
    setVideoPlaylists((prev) => [created, ...prev]);
  };

  const handleRenamePlaylist = (playlistId: string, newName: string) => {
    setVideoPlaylists((prev) => renameVideoPlaylist(prev, playlistId, newName));
  };

  const handleDeletePlaylist = (playlistId: string) => {
    setVideoPlaylists((prev) => {
      const next = prev.filter((pl) => pl.id !== playlistId);
      syncPlaylistIdsToStore(next);
      return next;
    });
  };

  const handleReorderPlaylistVideo = (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => {
    setVideoPlaylists((prev) => reorderPlaylistVideo(prev, playlistId, fromIndex, toIndex));
  };

  const handleRemovePlaylistVideo = (playlistId: string, videoId: string) => {
    setVideoPlaylists((prev) => {
      const next = removeVideoFromPlaylist(prev, playlistId, videoId);
      syncPlaylistIdsToStore(next);
      return next;
    });
  };

  const handlePlayPlaylist = (playlist: VideoPlaylist, startIndex: number) => {
    const resolved = resolvePlaylistVideos(playlist, visibleMediaItems);
    if (resolved.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(resolved.length - 1, startIndex));
    setVideoFileModal(null);
    handlePlayVideo(resolved[clampedIdx], null, {
      playlistName: playlist.name,
      items: resolved,
      index: clampedIdx,
    });
  };

  const handleResumeFromPill = (saved: ResumePlaybackState) => {
    const existing = mediaItems.find((m) => m.id === saved.mediaId);
    const targetItem: MediaItem = existing || {
      id: saved.mediaId,
      title: saved.title,
      artist: 'MIRVA',
      album: 'Resumed',
      folderName: saved.folderPath.split('/').filter(Boolean).pop() || 'Media',
      folderPath: saved.folderPath,
      durationMs: Math.round(saved.durationSec * 1000),
      sizeBytes: 0,
      dateAdded: Math.floor(saved.updatedAt / 1000),
      uri: saved.uri,
      mimeType: saved.mimeType || 'video/mp4',
      kind: 'video',
      isStream: saved.isStream,
    };
    handlePlayVideo(targetItem, saved);
  };

  const orderedAudioTracks = useMemo(
    () =>
      sortAudioTracks(
        filterAudioTracks(visibleMediaItems, 'all', favoriteSet),
        sortConfig,
        language
      ),
    [visibleMediaItems, favoriteSet, sortConfig, language]
  );

  const audioById = useMemo(
    () => new Map(orderedAudioTracks.map((tr) => [tr.id, tr])),
    [orderedAudioTracks]
  );

  const activeQueueTracks = useMemo(() => {
    if (musicQueueIds.length === 0) return orderedAudioTracks;
    const resolved = musicQueueIds
      .map((id) => audioById.get(id))
      .filter((tr): tr is MediaItem => Boolean(tr));
    return resolved.length > 0 ? resolved : orderedAudioTracks;
  }, [musicQueueIds, audioById, orderedAudioTracks]);

  const activeQueueIds = useMemo(
    () => activeQueueTracks.map((tr) => tr.id),
    [activeQueueTracks]
  );

  const handlePlayAudioTrack = (
    track: MediaItem,
    openStudio = false,
    queueContext?: MediaItem[]
  ) => {
    setLoopA(null);
    setLoopB(null);
    if (queueContext && queueContext.length > 0) {
      setMusicQueueIds(buildMusicPlayQueue(queueContext, track.id, musicShuffle));
    } else if (!activeQueueIds.includes(track.id)) {
      setMusicQueueIds(buildMusicPlayQueue(orderedAudioTracks, track.id, musicShuffle));
    }

    setMiniPlayer((prev) => {
      if (prev && prev.item.id === track.id) {
        if (openStudio) {
          setMusicStudioOpen(true);
          return { ...prev, isPlaying: true };
        }
        return { ...prev, isPlaying: !prev.isPlaying };
      }
      if (openStudio) {
        setMusicStudioOpen(true);
      }
      return {
        item: track,
        isPlaying: true,
        positionSec: 0,
        durationSec: Math.max(0.2, track.durationMs / 1000),
        playbackRate: 1,
        mode: 'audio',
      };
    });
  };

  const handlePlayAllMusic = (tracksToPlay: MediaItem[], shuffle: boolean) => {
    if (tracksToPlay.length === 0) return;
    const nextIds = buildMusicPlayQueue(
      tracksToPlay,
      shuffle ? undefined : tracksToPlay[0].id,
      shuffle
    );
    const firstTrack = tracksToPlay.find((tr) => tr.id === nextIds[0]) || tracksToPlay[0];
    setMusicShuffle(shuffle);
    setMusicQueueIds(nextIds);
    setLoopA(null);
    setLoopB(null);
    setMiniPlayer({
      item: firstTrack,
      isPlaying: true,
      positionSec: 0,
      durationSec: Math.max(0.2, firstTrack.durationMs / 1000),
      playbackRate: 1,
      mode: 'audio',
    });
  };

  const handleOpenTrimmerForTrack = (track: MediaItem) => {
    setLoopA(null);
    setLoopB(null);
    if (!activeQueueIds.includes(track.id)) {
      setMusicQueueIds(buildMusicPlayQueue(orderedAudioTracks, track.id, musicShuffle));
    }
    setMiniPlayer((prev) =>
      prev && prev.item.id === track.id
        ? prev
        : {
            item: track,
            isPlaying: false,
            positionSec: 0,
            durationSec: Math.max(0.2, track.durationMs / 1000),
            playbackRate: 1,
            mode: 'audio',
          }
    );
    setNowPlayingStudioTab('trimmer');
    setNowPlayingSheet('studio');
    setMusicStudioOpen(true);
  };

  const handleSeekAudio = (sec: number) => {
    const clamped = Math.max(0, sec);
    if (isNativeAudioEngineActive) {
      void nativeAudioSeek(clamped);
      const snap = audioPlaybackBus.getSnapshot();
      const dur = snap.durationSec > 0 ? snap.durationSec : miniPlayer?.durationSec || 1;
      audioPlaybackBus.publish(miniPlayer?.item.id ?? null, clamped, dur);
      setMiniPlayer((prev) => (prev ? { ...prev, positionSec: clamped } : null));
      return;
    }
    const el = audioElRef.current;
    if (el) {
      el.currentTime = clamped;
    }
    const dur =
      el && Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : miniPlayer?.durationSec || 1;
    audioPlaybackBus.publish(miniPlayer?.item.id ?? null, clamped, dur);
    setMiniPlayer((prev) => (prev ? { ...prev, positionSec: clamped } : null));
  };

  const handleCloseMiniPlayer = () => {
    const el = audioElRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    nativeLoadedTrackIdRef.current = null;
    lastNativePlayingStateRef.current = false;
    audioPlaybackBus.reset();
    void nativeAudioStop();
    void clearNativeMusicMediaSession();
    setLoopA(null);
    setLoopB(null);
    setAudioSleepRemainingSec(0);
    setAudioSleepAtEndOfTrack(false);
    setNowPlayingSheet('none');
    setMusicStudioOpen(false);
    setMiniPlayer(null);
  };

  const currentAudioIndex = useMemo(() => {
    if (!miniPlayer || miniPlayer.item.kind !== 'audio') return -1;
    return activeQueueIds.indexOf(miniPlayer.item.id);
  }, [miniPlayer, activeQueueIds]);

  const hasPrevAudioTrack =
    currentAudioIndex > 0 || (musicRepeatMode === 'all' && activeQueueIds.length > 1);
  const hasNextAudioTrack =
    currentAudioIndex >= 0 &&
    (currentAudioIndex + 1 < activeQueueIds.length ||
      (musicRepeatMode !== 'off' && activeQueueIds.length > 0));

  const handleAudioPrev = () => {
    if (!miniPlayer) return;
    const snap = audioPlaybackBus.getSnapshot();
    const el = audioElRef.current;
    const pos = isNativeAudioEngineActive
      ? snap.trackId === miniPlayer.item.id
        ? snap.positionSec
        : miniPlayer.positionSec
      : el
        ? el.currentTime
        : miniPlayer.positionSec;
    const res = resolvePrevTrackInQueue(
      activeQueueIds,
      miniPlayer.item.id,
      pos,
      musicRepeatMode
    );
    if (res.restartCurrent) {
      handleSeekAudio(0);
    } else if (res.prevId) {
      const prevTrack = audioById.get(res.prevId);
      if (prevTrack) handlePlayAudioTrack(prevTrack, false);
    }
  };

  const handleAudioNext = () => {
    if (!miniPlayer) return;
    const res = resolveNextTrackInQueue(
      activeQueueIds,
      miniPlayer.item.id,
      musicRepeatMode
    );
    if (res.restartCurrent) {
      handleSeekAudio(0);
      setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: true } : null));
    } else if (res.nextId) {
      const nextTrack = audioById.get(res.nextId);
      if (nextTrack) handlePlayAudioTrack(nextTrack, false);
    }
  };

  const handleToggleShuffle = () => {
    const nextShuffle = !musicShuffle;
    setMusicShuffle(nextShuffle);
    const base = activeQueueTracks.length > 0 ? activeQueueTracks : orderedAudioTracks;
    setMusicQueueIds(buildMusicPlayQueue(base, miniPlayer?.item.id, nextShuffle));
  };

  const handleCycleRepeat = () => {
    setMusicRepeatMode((prev) => cycleRepeatMode(prev));
  };

  const handleSetAudioSleepTimer = (minutes: number | null, endOfTrack = false) => {
    if (endOfTrack) {
      setAudioSleepAtEndOfTrack(true);
      setAudioSleepRemainingSec(0);
    } else if (minutes && minutes > 0) {
      setAudioSleepAtEndOfTrack(false);
      setAudioSleepRemainingSec(minutes * 60);
    } else {
      setAudioSleepAtEndOfTrack(false);
      setAudioSleepRemainingSec(0);
    }
  };

  useEffect(() => {
    if (audioSleepRemainingSec <= 0 || !miniPlayer?.isPlaying) return;
    const timer = window.setInterval(() => {
      setAudioSleepRemainingSec((prev) => {
        if (prev <= 1) {
          setMiniPlayer((mp) => (mp ? { ...mp, isPlaying: false } : null));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [audioSleepRemainingSec, miniPlayer?.isPlaying]);

  const isMusicSessionActive =
    !activeVideo &&
    Boolean(miniPlayer) &&
    miniPlayer?.mode === 'audio' &&
    miniPlayer?.item.kind === 'audio';

  useMediaSession({
    enabled: isMusicSessionActive && !isNativeAudioEngineActive,
    activeItem: isMusicSessionActive && !isNativeAudioEngineActive && miniPlayer ? miniPlayer.item : null,
    isPlaying: Boolean(isMusicSessionActive && !isNativeAudioEngineActive && miniPlayer?.isPlaying),
    headsetPauseOnDisconnect: gestureSettings.headsetPauseOnDisconnect,
    seekStepSec: gestureSettings.doubleTapSeekSec,
    onPlay: () =>
      setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: true } : null)),
    onPause: () =>
      setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: false } : null)),
    onSeekBy: (deltaSec) => {
      const el = audioElRef.current;
      if (!el) return;
      const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (miniPlayer?.durationSec || 0);
      const next = Math.max(0, Math.min(maxDur, el.currentTime + deltaSec));
      handleSeekAudio(next);
    },
    onPrev: isMusicSessionActive ? handleAudioPrev : undefined,
    onNext:
      isMusicSessionActive && hasNextAudioTrack
        ? handleAudioNext
        : undefined,
    onHeadsetDisconnectPause: triggerHeadsetToast,
  });

  // Native Android Background Audio Engine (MadaAudioService MediaPlayer + PARTIAL_WAKE_LOCK)
  const nativeAudioStateHandlerRef = useRef((_detail: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    trackId: string;
    ended: boolean;
  }) => {});
  nativeAudioStateHandlerRef.current = (detail) => {
    if (!miniPlayer || detail.trackId !== miniPlayer.item.id) return;

    lastNativePlayingStateRef.current = detail.isPlaying;

    if (
      !detail.ended &&
      loopA !== null &&
      loopB !== null &&
      loopB > loopA + 0.1 &&
      detail.currentTime >= loopB
    ) {
      void nativeAudioSeek(loopA);
      return;
    }

    if (detail.ended) {
      nativeLoadedTrackIdRef.current = null;
      if (audioSleepAtEndOfTrack) {
        setAudioSleepAtEndOfTrack(false);
        setMiniPlayer((prev) =>
          prev ? { ...prev, isPlaying: false, positionSec: 0 } : null
        );
        return;
      }
      const res = resolveNextTrackInQueue(
        activeQueueIds,
        miniPlayer.item.id,
        musicRepeatMode
      );
      if (res.restartCurrent) {
        const track = miniPlayer.item;
        nativeLoadedTrackIdRef.current = track.id;
        lastNativePlayingStateRef.current = true;
        void nativeAudioLoadAndPlay({
          trackId: track.id,
          path: track.filePath,
          contentUri: track.contentUri,
          uri: track.uri,
          title: track.title,
          artist: track.artist || 'MIRVA',
          album: track.album || track.folderName || 'MADA',
          artworkUri: track.artworkFilePath || track.artworkUri || '',
          startTime: 0,
          duration: miniPlayer.durationSec || Math.max(0.2, track.durationMs / 1000),
          playbackRate: miniPlayer.playbackRate || 1,
          hasNext: hasNextAudioTrack,
          hasPrev: hasPrevAudioTrack,
        });
        setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: true, positionSec: 0 } : null));
        return;
      }
      if (res.nextId) {
        const nextTrack = audioById.get(res.nextId);
        if (nextTrack) {
          handlePlayAudioTrack(nextTrack, false);
          return;
        }
      }
      setMiniPlayer((prev) =>
        prev ? { ...prev, isPlaying: false, positionSec: 0 } : null
      );
      return;
    }

    setMiniPlayer((prev) => {
      if (!prev || prev.item.id !== detail.trackId) return prev;
      const nextDuration =
        detail.duration > 0 && Math.abs(prev.durationSec - detail.duration) > 0.25
          ? detail.duration
          : prev.durationSec;
      if (prev.isPlaying === detail.isPlaying && nextDuration === prev.durationSec) {
        return prev;
      }
      return {
        ...prev,
        isPlaying: detail.isPlaying,
        durationSec: nextDuration,
      };
    });
  };

  useEffect(() => {
    if (!isNativeAndroidOrIOS()) return;
    return subscribeNativeAudioState((detail) => {
      nativeAudioStateHandlerRef.current(detail);
    });
  }, []);

  // External ACTION_VIEW Default-App Video/Audio Handler (Cold-start + Warm-start)
  const openExternalMediaRef = useRef((_payload: ExternalMediaPayload) => {});
  openExternalMediaRef.current = (payload: ExternalMediaPayload) => {
    const rawUri = (payload.uri || '').trim();
    if (!rawUri) return;

    const dedupeKey = `${rawUri}|${payload.receivedAt ?? 0}`;
    if (lastHandledExternalMediaKeyRef.current === dedupeKey) {
      return;
    }
    lastHandledExternalMediaKeyRef.current = dedupeKey;

    // Bypass splash immediately and close any open selection/menus
    setShowSplash(false);
    setVideoSelection({ mode: null, keys: [] });
    setMusicSelection({ mode: null, keys: [] });
    setVideoFileModal(null);
    setMusicFileModal(null);
    setMusicMenuTrackId(null);
    setSettingsSheet(null);
    setSettingsSubPage(null);
    setPendingAllFilesDelete(null);

    const displayName = (payload.displayName || payload.title || 'Media').trim();
    const cleanTitle =
      (payload.title || displayName.replace(/\.[^/.]+$/, '')).trim() || 'Media';
    const sourceApp = (payload.sourceApp || '').trim().toLowerCase();
    externalReturnSourceAppRef.current = sourceApp === 'rasid' ? 'rasid' : null;
    const resolvedArtist =
      (payload.artist || payload.channel || '').trim() ||
      (sourceApp === 'rasid' ? 'RASID' : 'MIRVA');
    const parentFolder = payload.filePath
      ? payload.filePath.replace(/[/\\][^/\\]+$/, '') || '/External'
      : sourceApp === 'rasid'
        ? '/RASID'
        : '/External';
    const folderLabel =
      parentFolder.split(/[/\\]/).filter(Boolean).pop() ||
      (sourceApp === 'rasid' ? 'RASID' : 'External');
    const contentUri =
      payload.contentUri || (rawUri.startsWith('content://') ? rawUri : undefined);
    const playableSrc = convertExternalUriToPlayableSrc(payload.playableUri || rawUri);
    const resolvedDurationMs =
      typeof payload.durationMs === 'number' && payload.durationMs > 0
        ? Math.round(payload.durationMs)
        : 1000;
    const resolvedThumbSrc = payload.thumbnailUri
      ? convertExternalUriToPlayableSrc(payload.thumbnailUri)
      : undefined;
    const resolvedLyrics = payload.lyricsText?.trim() || undefined;
    const resolvedSubtitles = payload.subtitleText?.trim() || undefined;

    if (payload.mediaType === 'audio') {
      setVideoDrawerSubModal('none');
      setVideoPlayerPopover('none');
      setActiveVideo(null);
      setActivePlaylistQueue(null);
      setLoopA(null);
      setLoopB(null);
      nativeLoadedTrackIdRef.current = null;

      const extAudio: MediaItem = {
        id: `external-audio-${payload.receivedAt || Date.now()}`,
        title: cleanTitle,
        artist: resolvedArtist,
        album: folderLabel,
        folderName: folderLabel,
        folderPath: parentFolder,
        filePath: payload.filePath || undefined,
        contentUri,
        durationMs: resolvedDurationMs,
        sizeBytes: Number(payload.sizeBytes) || 0,
        dateAdded: Math.floor(Date.now() / 1000),
        uri: playableSrc,
        artworkUri: resolvedThumbSrc,
        thumbnailUri: resolvedThumbSrc,
        defaultLrc: resolvedLyrics,
        defaultSrt: resolvedSubtitles,
        mimeType: payload.mimeType || 'audio/mpeg',
        kind: 'audio',
      };

      setActiveTab('music');
      setNowPlayingSheet('none');
      setMusicStudioOpen(true);
      setMiniPlayer({
        item: extAudio,
        isPlaying: true,
        positionSec: 0,
        durationSec: Math.max(1, resolvedDurationMs / 1000),
        playbackRate: 1,
        mode: 'audio',
      });
      return;
    }

    const extVideo: MediaItem = {
      id: `external-video-${payload.receivedAt || Date.now()}`,
      title: cleanTitle,
      artist: resolvedArtist,
      album: folderLabel,
      folderName: folderLabel,
      folderPath: parentFolder,
      filePath: payload.filePath || undefined,
      contentUri,
      durationMs: resolvedDurationMs,
      sizeBytes: Number(payload.sizeBytes) || 0,
      dateAdded: Math.floor(Date.now() / 1000),
      uri: playableSrc,
      thumbnailUri: resolvedThumbSrc,
      defaultSrt: resolvedSubtitles,
      defaultLrc: resolvedLyrics,
      mimeType: payload.mimeType || 'video/mp4',
      kind: 'video',
      posterGradient: 'from-emerald-950 via-zinc-900 to-black',
    };

    setActiveTab('video');
    handlePlayVideo(
      extVideo,
      resolvedSubtitles
        ? {
            mediaId: extVideo.id,
            title: extVideo.title,
            uri: extVideo.uri,
            folderPath: extVideo.folderPath,
            positionSec: 0,
            durationSec: Math.max(1, resolvedDurationMs / 1000),
            playbackRate: 1,
            subtitlesEnabled: true,
          }
        : null,
      null
    );
  };

  useEffect(() => {
    if (!isNativeAndroidOrIOS()) return;
    let active = true;

    void consumePendingExternalMedia().then((pending) => {
      if (active && pending) {
        openExternalMediaRef.current(pending);
      }
    });

    const handleWarmExternalMedia = (event: Event) => {
      const detail = (event as CustomEvent<ExternalMediaPayload>).detail;
      if (!detail || typeof detail.uri !== 'string' || !detail.uri) return;
      void consumePendingExternalMedia();
      openExternalMediaRef.current(detail);
    };

    const handleMediaAddedBroadcast = () => {
      void performScan();
    };

    window.addEventListener('mada:openExternalMedia', handleWarmExternalMedia);
    window.addEventListener('mada:mediaAddedBroadcast', handleMediaAddedBroadcast);
    return () => {
      active = false;
      window.removeEventListener('mada:openExternalMedia', handleWarmExternalMedia);
      window.removeEventListener('mada:mediaAddedBroadcast', handleMediaAddedBroadcast);
    };
  }, [performScan]);

  useEffect(() => {
    if (!isNativeAudioEngineActive || !miniPlayer) {
      if (nativeLoadedTrackIdRef.current !== null) {
        nativeLoadedTrackIdRef.current = null;
        lastNativePlayingStateRef.current = false;
        void nativeAudioStop();
      }
      return;
    }

    const syncNativeEngine = async () => {
      const track = miniPlayer.item;
      const targetRate = miniPlayer.playbackRate || 1;

      if (nativeLoadedTrackIdRef.current !== track.id) {
        if (!miniPlayer.isPlaying) {
          return;
        }
        if (!hasRequestedNotificationPermRef.current) {
          hasRequestedNotificationPermRef.current = true;
          await requestNativeNotificationPermission();
        }
        nativeLoadedTrackIdRef.current = track.id;
        lastNativePlayingStateRef.current = true;
        lastNativeRateRef.current = targetRate;

        await nativeAudioLoadAndPlay({
          trackId: track.id,
          path: track.filePath,
          contentUri: track.contentUri,
          uri: track.uri,
          title: track.title,
          artist: track.artist || 'MIRVA',
          album: track.album || track.folderName || 'MADA',
          artworkUri: track.artworkFilePath || track.artworkUri || '',
          startTime: miniPlayer.positionSec || 0,
          duration: miniPlayer.durationSec || Math.max(0.2, track.durationMs / 1000),
          playbackRate: targetRate,
          hasNext: hasNextAudioTrack,
          hasPrev: hasPrevAudioTrack,
        });
        return;
      }

      if (miniPlayer.isPlaying !== lastNativePlayingStateRef.current) {
        lastNativePlayingStateRef.current = miniPlayer.isPlaying;
        if (miniPlayer.isPlaying) {
          await nativeAudioResume();
        } else {
          await nativeAudioPause();
        }
      }

      if (Math.abs(targetRate - lastNativeRateRef.current) > 0.001) {
        lastNativeRateRef.current = targetRate;
        await nativeAudioSetRate(targetRate);
      }
    };

    void syncNativeEngine();
  }, [
    isNativeAudioEngineActive,
    miniPlayer?.item.id,
    miniPlayer?.isPlaying,
    miniPlayer?.playbackRate,
    hasNextAudioTrack,
    hasPrevAudioTrack,
  ]);

  // Native Android MediaSessionCompat + Foreground Service + Dynamic Island / Dynamic Port (STRICTLY Music-Only)
  const nativeMusicCallbacksRef = useRef({
    onPlay: () => {},
    onPause: () => {},
    onNext: () => {},
    onPrev: () => {},
    onSeekTo: (_sec: number) => {},
    onStop: () => {},
  });
  nativeMusicCallbacksRef.current = {
    onPlay: () => {
      if (isNativeAudioEngineActive) {
        lastNativePlayingStateRef.current = true;
      }
      setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: true } : null));
    },
    onPause: () => {
      if (isNativeAudioEngineActive) {
        lastNativePlayingStateRef.current = false;
      }
      setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: false } : null));
    },
    onNext: handleAudioNext,
    onPrev: handleAudioPrev,
    onSeekTo: (sec: number) => {
      if (isNativeAudioEngineActive) {
        const snap = audioPlaybackBus.getSnapshot();
        const dur = snap.durationSec > 0 ? snap.durationSec : miniPlayer?.durationSec || 1;
        audioPlaybackBus.publish(miniPlayer?.item.id ?? null, sec, dur);
        setMiniPlayer((prev) => (prev ? { ...prev, positionSec: sec } : null));
        return;
      }
      handleSeekAudio(sec);
    },
    onStop: handleCloseMiniPlayer,
  };

  useEffect(() => {
    return subscribeNativeMusicMediaActions((event) => {
      switch (event.action) {
        case 'play':
          nativeMusicCallbacksRef.current.onPlay();
          break;
        case 'pause':
          nativeMusicCallbacksRef.current.onPause();
          break;
        case 'next':
          nativeMusicCallbacksRef.current.onNext();
          break;
        case 'previous':
          nativeMusicCallbacksRef.current.onPrev();
          break;
        case 'seekto':
          if (typeof event.positionMs === 'number') {
            nativeMusicCallbacksRef.current.onSeekTo(event.positionMs / 1000);
          }
          break;
        case 'stop':
          nativeMusicCallbacksRef.current.onStop();
          break;
      }
    });
  }, []);

  useEffect(() => {
    if (isNativeAudioEngineActive) {
      // MadaAudioService drives MediaSessionCompat + Foreground Notification directly from native MediaPlayer
      return;
    }
    if (!isMusicSessionActive || !miniPlayer) {
      void clearNativeMusicMediaSession();
      return;
    }

    const syncNativeSession = async () => {
      if (miniPlayer.isPlaying && !hasRequestedNotificationPermRef.current) {
        hasRequestedNotificationPermRef.current = true;
        await requestNativeNotificationPermission();
      }

      const el = audioElRef.current;
      const livePosSec =
        el && Number.isFinite(el.currentTime) ? el.currentTime : miniPlayer.positionSec;
      const liveDurSec =
        el && Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : miniPlayer.durationSec;

      await updateNativeMusicMediaSession({
        title: miniPlayer.item.title,
        artist: miniPlayer.item.artist || 'MIRVA',
        album: miniPlayer.item.album || miniPlayer.item.folderName || 'MADA',
        durationMs: Math.round(Math.max(0, liveDurSec) * 1000),
        positionMs: Math.round(Math.max(0, livePosSec) * 1000),
        isPlaying: miniPlayer.isPlaying,
        speed: miniPlayer.playbackRate || 1,
        artworkPath: miniPlayer.item.artworkFilePath || '',
        hasNext: hasNextAudioTrack,
        hasPrev: hasPrevAudioTrack,
      });
    };

    void syncNativeSession();
  }, [
    isNativeAudioEngineActive,
    isMusicSessionActive,
    miniPlayer?.item.id,
    miniPlayer?.item.title,
    miniPlayer?.item.artist,
    miniPlayer?.item.album,
    miniPlayer?.item.artworkFilePath,
    miniPlayer?.isPlaying,
    miniPlayer?.playbackRate,
    miniPlayer?.durationSec,
    miniPlayer?.positionSec,
    hasNextAudioTrack,
    hasPrevAudioTrack,
  ]);

  const handleImportItems = (items: MediaItem[]) => {
    if (items.length === 0) return;
    setMediaItems((prev) => filterValidMediaDuration([...items, ...prev]));
    setImportModalOpen(false);
    setVideoSelection({ mode: null, keys: [] });
    setVideoFileModal(null);
    setSelectedPlaylistId(null);

    const hasVideo = items.some((i) => i.kind === 'video');
    const hasAudio = items.some((i) => i.kind === 'audio');
    if (hasVideo) {
      setActiveTab('video');
      setSelectedFolderPath(null);
    } else if (hasAudio) {
      setActiveTab('music');
    }

    triggerImportToast(t.importModal.scanSuccess(items.length));
  };

  const handleExportBackup = () => {
    const json = serializeMadaBackup({
      theme,
      language,
      pinnedFolders: pinnedMap,
      sortConfig,
      gestureSettings,
      favoriteIds: favoriteIdsList,
      dspState,
      hiddenFolderPaths,
      videoPlaylists,
      resumeState,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mada-mirva-backup-v1.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportBackupText = (rawText: string): boolean => {
    const parsed = parseMadaBackup(rawText);
    if (!parsed.valid || !parsed.data) return false;
    const d = parsed.data;
    setTheme(d.theme);
    setLanguage(d.language);
    setPinnedMap(d.pinnedFolders);
    setSortConfig(d.sortConfig);
    setGestureSettings(d.gestureSettings);
    setFavoriteIdsList(d.favoriteIds);
    setDspState(d.dspState);
    if (d.hiddenFolderPaths) setHiddenFolderPaths(d.hiddenFolderPaths);
    if (d.videoPlaylists) setVideoPlaylists(d.videoPlaylists);
    setResumeState(d.resumeState);
    return true;
  };

  const handleQuickToggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'oled' : 'light'));
  };

  const isInSettingsSubPage = activeTab === 'settings' && settingsSubPage !== null;

  const activeSettingsSubPageTitle = useMemo(() => {
    switch (settingsSubPage) {
      case 'playback':
        return t.settings.categories.playback;
      case 'recycle_bin':
        return t.settings.categories.recycleBin;
      case 'appearance':
        return t.settings.categories.appearance;
      case 'data':
        return t.settings.categories.data;
      case 'about':
        return t.settings.categories.about;
      default:
        return '';
    }
  }, [settingsSubPage, t.settings.categories]);

  const hideBottomNav =
    isAnySelectionMode ||
    isInSettingsSubPage ||
    videoFileModal !== null ||
    musicFileModal !== null ||
    musicMenuTrackId !== null ||
    settingsSheet !== null ||
    pendingAllFilesDelete !== null ||
    sortModalOpen ||
    streamModalOpen ||
    importModalOpen ||
    headerDownloadOpen;

  const showMiniPlayerBar =
    activeTab === 'music' &&
    Boolean(miniPlayer) &&
    !musicStudioOpen &&
    !isAnySelectionMode &&
    musicMenuTrackId === null &&
    musicFileModal === null;

  const showResumePill =
    activeTab === 'video' &&
    !activeVideo &&
    !isAnySelectionMode &&
    gestureSettings.autoResumeEnabled &&
    Boolean(resumeState) &&
    (!miniPlayer || miniPlayer.item.id !== resumeState?.mediaId);

  const mainBottomPadding = isInSettingsSubPage
    ? 'pb-10'
    : isAnySelectionMode
      ? 'pb-44'
      : showMiniPlayerBar
        ? 'pb-44'
        : showResumePill
          ? 'pb-36'
          : 'pb-28';

  const activeSelectionCount = isVideoSelectionMode
    ? videoSelection.keys.length
    : musicSelection.keys.length;

  return (
    <div
      data-testid="mada-app-shell"
      className="h-[100dvh] flex flex-col overflow-hidden bg-[var(--mada-bg)] text-[var(--mada-text)] transition-colors duration-200"
    >
      {/* Shared Hidden Audio Element (Web/PWA & background-video only; unmounted on Native Android Music so Chromium never opens an AudioTrack) */}
      {(!isNativeAndroidOrIOS() || miniPlayer?.mode === 'background-video') && (
      <audio
        ref={audioElRef}
        preload="metadata"
        onLoadedMetadata={() => {
          if (isNativeAudioEngineActive) return;
          const el = audioElRef.current;
          if (!el) return;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setMiniPlayer((prev) => (prev ? { ...prev, durationSec: el.duration } : null));
          }
          if (
            miniPlayer &&
            miniPlayer.positionSec > 0 &&
            Math.abs(el.currentTime - miniPlayer.positionSec) > 0.5
          ) {
            el.currentTime = Math.min(miniPlayer.positionSec, el.duration || miniPlayer.positionSec);
          }
          audioPlaybackBus.publish(
            miniPlayer?.item.id ?? null,
            el.currentTime,
            Number.isFinite(el.duration) && el.duration > 0
              ? el.duration
              : miniPlayer?.durationSec || 1
          );
        }}
        onTimeUpdate={() => {
          if (isNativeAudioEngineActive) return;
          const el = audioElRef.current;
          if (!el) return;
          if (
            loopA !== null &&
            loopB !== null &&
            loopB > loopA + 0.1 &&
            el.currentTime >= loopB
          ) {
            el.currentTime = loopA;
          }
          audioPlaybackBus.publish(
            miniPlayer?.item.id ?? null,
            el.currentTime,
            Number.isFinite(el.duration) && el.duration > 0
              ? el.duration
              : miniPlayer?.durationSec || 1
          );
        }}
        onEnded={() => {
          if (isNativeAudioEngineActive) return;
          if (audioSleepAtEndOfTrack) {
            setAudioSleepAtEndOfTrack(false);
            setMiniPlayer((prev) =>
              prev ? { ...prev, isPlaying: false, positionSec: 0 } : null
            );
            return;
          }
          if (miniPlayer?.item.kind === 'audio') {
            const res = resolveNextTrackInQueue(
              activeQueueIds,
              miniPlayer.item.id,
              musicRepeatMode
            );
            if (res.restartCurrent) {
              handleSeekAudio(0);
              setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: true } : null));
              return;
            }
            if (res.nextId) {
              const nextTrack = audioById.get(res.nextId);
              if (nextTrack) {
                handlePlayAudioTrack(nextTrack, false);
                return;
              }
            }
          }
          setMiniPlayer((prev) =>
            prev ? { ...prev, isPlaying: false, positionSec: 0 } : null
          );
        }}
      />
      )}

      <MadaSplashScreen
        visible={showSplash}
        onDismiss={() => setShowSplash(false)}
      />

      {/* Sticky Top Header (transforms into Settings Sub-Page Header or Contextual Selection Bar) */}
      {isInSettingsSubPage ? (
        <header
          data-testid="settings-subpage-header"
          dir="ltr"
          className="fixed top-0 inset-x-0 z-30 mada-header pt-[env(safe-area-inset-top)]"
        >
          <div className="h-[58px] px-3 md:px-6 flex items-center justify-between gap-3">
            <button
              type="button"
              data-testid="btn-settings-subpage-back"
              onClick={() => {
                setSettingsSheet(null);
                setSettingsSubPage(null);
              }}
              aria-label={t.settings.backToSettings}
              className="min-w-[44px] min-h-[44px] rounded-xl mada-elevated hover:border-emerald-500/45 flex items-center justify-center text-[var(--mada-text)] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              className="text-base md:text-lg font-bold tracking-tight text-[var(--mada-text)] truncate text-right"
            >
              {activeSettingsSubPageTitle}
            </h1>
          </div>
        </header>
      ) : (
      <header className="shrink-0 z-30 mada-header h-[58px] px-3 md:px-6 flex items-center justify-between gap-2">
        {isAnySelectionMode ? (
          <div
            data-testid="contextual-selection-header"
            className="w-full flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-400 tabular-nums whitespace-nowrap">
                {t.fileManager.selectedCount(activeSelectionCount)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-select-all"
                onClick={handleSelectAllInCurrentTab}
                className="min-h-[40px] px-3 rounded-xl mada-elevated hover:border-emerald-500/50 text-xs font-semibold text-[var(--mada-text)] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-4 h-4 text-emerald-500" />
                <span>{t.fileManager.selectAll}</span>
              </button>
              <button
                type="button"
                data-testid="btn-cancel-selection"
                onClick={() => {
                  if (
                    Date.now() - lastLongPressTriggeredAtRef.current <
                    LONG_PRESS_POST_TRIGGER_GRACE_MS
                  ) {
                    return;
                  }
                  setVideoSelection({ mode: null, keys: [] });
                  setMusicSelection({ mode: null, keys: [] });
                }}
                className="min-h-[40px] px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-400 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>{t.fileManager.cancel}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="text-base md:text-lg font-bold tracking-tight text-[var(--mada-text)] whitespace-nowrap shrink-0">
                {t.appBrand}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
              {activeTab === 'video' && (
                <HeaderActionButton
                  testId="btn-web-stream"
                  label={t.headerActions.webStream}
                  onClick={() => setStreamModalOpen(true)}
                  icon={<Link2 className="w-4 h-4 text-emerald-500" />}
                />
              )}

              {(activeTab === 'video' || activeTab === 'music') && (
                <>
                  <HeaderActionButton
                    testId="btn-sort"
                    label={t.headerActions.sort}
                    onClick={() => setSortModalOpen(true)}
                    icon={<ArrowDownUp className="w-4 h-4 text-emerald-500" />}
                  />
                  <HeaderActionButton
                    testId="btn-scan-import"
                    label={t.headerActions.scanImport}
                    onClick={() => setImportModalOpen(true)}
                    icon={<FolderSearch className="w-4 h-4 text-emerald-500" />}
                  />
                </>
              )}

              {activeTab === 'settings' && (
                <HeaderActionButton
                  testId="btn-theme-quick-toggle"
                  label={t.settings.quickThemeToggle}
                  onClick={handleQuickToggleTheme}
                  icon={
                    theme === 'light' ? (
                      <Moon className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Sun className="w-4 h-4 text-emerald-500" />
                    )
                  }
                />
              )}

              {/* Download/Install Header Icon — Visible in browser mode, auto-hides when installed */}
              {!isInstalled && (
                <HeaderActionButton
                  testId="btn-header-install-center"
                  label={t.headerActions.installCenter}
                  highlight
                  onClick={() => setHeaderDownloadOpen(true)}
                  icon={<Download className="w-4 h-4 text-emerald-400" />}
                />
              )}
            </div>
          </>
        )}
      </header>
      )}

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'video' && (
          <VideoTab
            folders={sortedFolders}
            allMediaItems={visibleMediaItems}
            pinnedMap={pinnedMap}
            sortConfig={sortConfig}
            language={language}
            showScrollbar={!showSplash}
            bottomPaddingClass={mainBottomPadding}
            layoutKey={`${showResumePill}-${hideBottomNav}`}
            selectedFolderPath={selectedFolderPath}
            selection={videoSelection}
            clipboardItems={clipboardItems}
            activeFileModal={videoFileModal}
            lastWatchedByFolder={lastWatchedByFolder}
            playlists={videoPlaylists}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylistId={setSelectedPlaylistId}
            onSetActiveFileModal={setVideoFileModal}
            onChangeSelection={setVideoSelection}
            onLongPressSelectionActivated={(ts) => {
              lastLongPressTriggeredAtRef.current = ts;
            }}
            onSelectFolder={setSelectedFolderPath}
            onPinFolder={handlePinFolder}
            onRenameFolder={handleRenameFolder}
            onRenameVideo={handleRenameVideo}
            onMoveItems={handleMoveItems}
            onCopyItems={(itemsToCopy) => setClipboardItems(itemsToCopy)}
            onPasteItems={handlePasteItems}
            onClearClipboard={() => setClipboardItems([])}
            onDeleteItems={handleDeleteItems}
            onAddToExistingPlaylist={handleAddToExistingPlaylist}
            onCreatePlaylistAndAdd={handleCreatePlaylistAndAdd}
            onCreateEmptyPlaylist={handleCreateEmptyPlaylist}
            onRenamePlaylist={handleRenamePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onReorderPlaylistVideo={handleReorderPlaylistVideo}
            onRemovePlaylistVideo={handleRemovePlaylistVideo}
            onPlayPlaylist={handlePlayPlaylist}
            onPlayVideo={(item) => handlePlayVideo(item)}
            onOpenImportModal={() => setImportModalOpen(true)}
            onOpenStreamModal={() => setStreamModalOpen(true)}
          />
        )}

        {activeTab === 'music' && (
          <div key="tab-music" className="flex-1 min-h-0 flex flex-col overflow-hidden mada-tab-enter">
            <MusicTab
              tracks={visibleMediaItems}
              activeTrackId={miniPlayer?.item.id}
              isPlaying={Boolean(miniPlayer?.isPlaying)}
              favoriteIds={favoriteSet}
              playlists={videoPlaylists}
              sortConfig={sortConfig}
              language={language}
              showScrollbar={!showSplash}
              bottomPaddingClass={mainBottomPadding}
              layoutKey={`${showMiniPlayerBar}-${hideBottomNav}`}
              expandedGroupId={expandedMusicGroupId}
              selection={musicSelection}
              activeFileModal={musicFileModal}
              menuTrackId={musicMenuTrackId}
              onSelectMenuTrackId={setMusicMenuTrackId}
              onSelectExpandedGroupId={setExpandedMusicGroupId}
              onChangeSelection={setMusicSelection}
              onSetActiveFileModal={setMusicFileModal}
              onLongPressSelectionActivated={(ts) => {
                lastLongPressTriggeredAtRef.current = ts;
              }}
              onPlayTrack={handlePlayAudioTrack}
              onPlayAll={handlePlayAllMusic}
              onOpenTrimmerForTrack={handleOpenTrimmerForTrack}
              onToggleFavorite={handleToggleFavorite}
              onRenameFolder={handleRenameFolder}
              onRenameTrack={handleRenameVideo}
              onDeleteItems={handleDeleteItems}
              onAddToExistingPlaylist={handleAddToExistingPlaylist}
              onCreatePlaylistAndAdd={handleCreatePlaylistAndAdd}
              onCreateEmptyPlaylist={handleCreateEmptyPlaylist}
              onOpenImportModal={() => setImportModalOpen(true)}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <div
            key={`tab-settings-${settingsSubPage || 'root'}`}
            className="flex-1 min-h-0 w-full overflow-y-auto mada-scroll-container mada-tab-enter"
          >
            <div
              className={`w-full max-w-6xl mx-auto px-4 md:px-6 ${
                isInSettingsSubPage
                  ? 'pt-[calc(4.75rem+env(safe-area-inset-top))]'
                  : 'pt-5'
              } ${mainBottomPadding}`}
            >
              <SettingsTab
                theme={theme}
                language={language}
                gestureSettings={gestureSettings}
                hiddenFolderPaths={hiddenFolderPaths}
                mediaItems={nonTrashedMediaItems}
                trashItems={trashItems}
                activeSubPage={settingsSubPage}
                activeSheet={settingsSheet}
                allFilesAccessGranted={allFilesAccessGranted}
                updateInfo={updateInfo}
                onCheckForUpdate={handleRefreshUpdateCheck}
                onRequestAllFilesAccess={handleRequestAllFilesAccessFromSettings}
                onRefreshAllFilesAccess={async () => {
                  await refreshAllFilesAccessStatus();
                }}
                onSelectSubPage={(page) => {
                  if (page === 'recycle_bin') {
                    void purgeExpiredTrash();
                  }
                  setSettingsSheet(null);
                  setSettingsSubPage(page);
                }}
                onSetActiveSheet={setSettingsSheet}
                onRestoreTrashItem={handleRestoreTrashItem}
                onPermanentlyDeleteTrashItem={handlePermanentlyDeleteTrashItem}
                onEmptyTrash={handleEmptyTrash}
                onChangeTheme={setTheme}
                onChangeLanguage={setLanguage}
                onChangeGestureSettings={setGestureSettings}
                onToggleHiddenFolder={handleToggleHiddenFolder}
                onRescanDevice={performScan}
                onExportBackup={handleExportBackup}
                onImportBackupText={handleImportBackupText}
              />
            </div>
          </div>
        )}
      </main>

      {/* Floating Resume Pill (hidden when MiniPlayer is active or during selection) */}
      {showResumePill && (
        <FloatingResumePill
          resumeState={resumeState}
          language={language}
          hasMiniPlayer={false}
          onResume={handleResumeFromPill}
          onDismiss={() => setResumeState(null)}
        />
      )}

      {/* Music Mini-Player strictly restricted to Music tab and hidden while Now Playing or Selection is open */}
      {showMiniPlayerBar && (
        <MiniPlayerBar
          state={miniPlayer}
          language={language}
          hasNextTrack={miniPlayer?.item.kind === 'audio' ? hasNextAudioTrack : false}
          onTogglePlay={() =>
            setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: !prev.isPlaying } : null))
          }
          onNextTrack={miniPlayer?.item.kind === 'audio' ? handleAudioNext : undefined}
          onClose={handleCloseMiniPlayer}
          onExpand={(mini) => {
            if (mini.item.kind === 'video') {
              const livePos = audioElRef.current?.currentTime ?? mini.positionSec;
              setMiniPlayer(null);
              handlePlayVideo(mini.item, {
                mediaId: mini.item.id,
                title: mini.item.title,
                uri: mini.item.uri,
                folderPath: mini.item.folderPath,
                positionSec: livePos,
                durationSec: mini.durationSec,
                playbackRate: mini.playbackRate,
                subtitlesEnabled:
                  resumeState?.mediaId === mini.item.id ? resumeState.subtitlesEnabled : false,
              });
            } else {
              setNowPlayingSheet('none');
              setMusicStudioOpen(true);
            }
          }}
        />
      )}

      {/* 3-Tab Bottom Navigation Bar (auto-hidden during Selection Mode, Settings sub-pages, and open modals) */}
      {!hideBottomNav && (
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 inset-x-0 z-40 mada-nav h-[64px]"
      >
        <div className="max-w-xl mx-auto h-full grid grid-cols-3 items-center px-2">
          {(
            [
              { id: 'video' as AppTab, label: t.tabs.video, icon: Film },
              { id: 'music' as AppTab, label: t.tabs.music, icon: Music },
              { id: 'settings' as AppTab, label: t.tabs.settings, icon: Settings },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`nav-tab-${tab.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setVideoSelection({ mode: null, keys: [] });
                  setVideoFileModal(null);
                  setMusicSelection({ mode: null, keys: [] });
                  setMusicFileModal(null);
                  setMusicMenuTrackId(null);
                  setSelectedPlaylistId(null);
                  setSettingsSheet(null);
                  setSettingsSubPage(null);
                  setActiveTab(tab.id);
                }}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                  active
                    ? 'text-emerald-500 font-bold'
                    : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)] font-medium'
                }`}
              >
                <span className="relative inline-flex">
                  <Icon className="w-5 h-5" />
                  {tab.id === 'settings' && updateInfo?.hasUpdate && (
                    <span
                      data-testid="nav-settings-update-dot"
                      className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-black animate-pulse"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
      )}

      {/* Modals & Full-Screen Studios */}
      <SortModal
        open={sortModalOpen}
        onClose={() => setSortModalOpen(false)}
        sortConfig={sortConfig}
        language={language}
        onChangeSort={setSortConfig}
      />

      <StreamUrlModal
        open={streamModalOpen}
        onClose={() => setStreamModalOpen(false)}
        language={language}
        onPlayStream={(streamItem) => {
          setMediaItems((prev) => [streamItem, ...prev]);
          handlePlayVideo(streamItem);
        }}
      />

      <ImportScanModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        language={language}
        onRescan={performScan}
        onImportItems={handleImportItems}
      />

      <SmartDownloadModal
        open={headerDownloadOpen}
        onClose={() => setHeaderDownloadOpen(false)}
        language={language}
        updateInfo={updateInfo}
        onCheckForUpdate={handleRefreshUpdateCheck}
      />

      <VideoPlayerModal
        item={activeVideo}
        initialState={activeVideoInitial}
        playlistQueue={activePlaylistQueue}
        playlists={videoPlaylists}
        openPopover={videoPlayerPopover}
        drawerSubModal={videoDrawerSubModal}
        language={language}
        gestureSettings={gestureSettings}
        dspState={dspState}
        onChangeDsp={setDspState}
        onChangePopover={setVideoPlayerPopover}
        onChangeDrawerSubModal={setVideoDrawerSubModal}
        onUpdateGestureSettings={setGestureSettings}
        onAddToExistingPlaylist={handleAddToExistingPlaylist}
        onCreatePlaylistAndAdd={handleCreatePlaylistAndAdd}
        onPlayPlaylist={handlePlayPlaylist}
        onSaveResume={(state) => {
          setLastWatchedByFolder((prev) => ({
            ...prev,
            [state.folderPath]: state.mediaId,
          }));
          if (gestureSettings.autoResumeEnabled) {
            setResumeState(state);
            setPerFileResumeMap((prev) => ({
              ...prev,
              [state.mediaId]: state,
            }));
            void updateMediaRecordsInStore([
              { id: state.mediaId, patch: { lastPosition: state.positionSec } },
            ]);
          }
        }}
        onPlayStreamFromPlayer={(url, title) => {
          const streamItem: MediaItem = {
            id: `stream-${Date.now()}`,
            title: title?.trim() || url,
            artist: 'Web Stream',
            album: 'Streams',
            folderName: 'Web Streams',
            folderPath: '/Streams',
            durationMs: 60000,
            sizeBytes: 0,
            dateAdded: Math.floor(Date.now() / 1000),
            uri: url,
            mimeType: 'video/mp4',
            kind: 'video',
            isStream: true,
            posterGradient: 'from-emerald-950 via-zinc-900 to-black',
          };
          setMediaItems((prev) => [streamItem, ...prev]);
          handlePlayVideo(streamItem);
        }}
        onSelectPlaylistIndex={(nextIndex) => {
          if (!activePlaylistQueue) return;
          const clamped = Math.max(0, Math.min(activePlaylistQueue.items.length - 1, nextIndex));
          const nextItem = activePlaylistQueue.items[clamped];
          if (!nextItem) return;
          handlePlayVideo(nextItem, null, {
            ...activePlaylistQueue,
            index: clamped,
          });
        }}
        onMinimizeToMiniPlayer={(item, currentTime, rate) => {
          setVideoDrawerSubModal('none');
          setVideoPlayerPopover('none');
          setActiveVideo(null);
          setActivePlaylistQueue(null);
          setMiniPlayer({
            item,
            isPlaying: true,
            positionSec: currentTime,
            durationSec: Math.max(1, item.durationMs / 1000),
            playbackRate: rate,
            mode: 'background-video',
          });
        }}
        onDeleteAndNext={handleDeleteAndNext}
        onHeadsetDisconnectPause={triggerHeadsetToast}
        onClose={() => {
          const shouldReturnToRasid =
            externalReturnSourceAppRef.current === 'rasid' &&
            activeVideo?.id.startsWith('external-video-');
          setVideoDrawerSubModal('none');
          setVideoPlayerPopover('none');
          setActiveVideo(null);
          setActivePlaylistQueue(null);
          void setNativeImmersiveMode(false);
          void setNativeScreenOrientation('portrait');
          if (shouldReturnToRasid) {
            externalReturnSourceAppRef.current = null;
            void finishNativeActivity();
          }
        }}
      />

      <MusicStudioModal
        open={musicStudioOpen}
        track={miniPlayer?.item.kind === 'audio' ? miniPlayer.item : null}
        queueTracks={activeQueueTracks}
        isPlaying={Boolean(miniPlayer?.isPlaying)}
        positionSec={miniPlayer?.positionSec || 0}
        durationSec={miniPlayer?.durationSec || 1}
        playbackRate={miniPlayer?.playbackRate || 1}
        isFavorite={Boolean(miniPlayer && favoriteSet.has(miniPlayer.item.id))}
        shuffleEnabled={musicShuffle}
        repeatMode={musicRepeatMode}
        sleepRemainingSec={audioSleepRemainingSec}
        sleepAtEndOfTrack={audioSleepAtEndOfTrack}
        hasPrevTrack={hasPrevAudioTrack}
        hasNextTrack={hasNextAudioTrack}
        dspState={dspState}
        loopA={loopA}
        loopB={loopB}
        playlists={videoPlaylists}
        activeSheet={nowPlayingSheet}
        activeStudioTab={nowPlayingStudioTab}
        language={language}
        onChangeSheet={setNowPlayingSheet}
        onChangeStudioTab={setNowPlayingStudioTab}
        onClose={() => {
          const shouldReturnToRasid =
            externalReturnSourceAppRef.current === 'rasid' &&
            miniPlayer?.item.id.startsWith('external-audio-');
          setNowPlayingSheet('none');
          setMusicStudioOpen(false);
          if (shouldReturnToRasid) {
            externalReturnSourceAppRef.current = null;
            nativeLoadedTrackIdRef.current = null;
            lastNativePlayingStateRef.current = false;
            void nativeAudioStop();
            void clearNativeMusicMediaSession();
            setMiniPlayer(null);
            void finishNativeActivity();
          }
        }}
        onTogglePlay={() =>
          setMiniPlayer((prev) => (prev ? { ...prev, isPlaying: !prev.isPlaying } : null))
        }
        onPrevTrack={handleAudioPrev}
        onNextTrack={handleAudioNext}
        onSelectQueueTrack={(tr) => handlePlayAudioTrack(tr, false)}
        onSeekTo={handleSeekAudio}
        onChangeRate={(rate) =>
          setMiniPlayer((prev) => (prev ? { ...prev, playbackRate: rate } : null))
        }
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeat}
        onSetSleepTimerMinutes={handleSetAudioSleepTimer}
        onToggleFavorite={handleToggleFavorite}
        onChangeDsp={setDspState}
        onSetLoopA={setLoopA}
        onSetLoopB={setLoopB}
        onAddToExistingPlaylist={handleAddToExistingPlaylist}
        onCreatePlaylistAndAdd={handleCreatePlaylistAndAdd}
      />

      {/* Emerald Toast for Automatic Headset Disconnect Pause */}
      {headsetToastVisible && (
        <div
          data-testid="headset-pause-toast"
          role="status"
          aria-live="polite"
          className="fixed top-16 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-emerald-600/95 text-white text-xs font-bold shadow-2xl border border-emerald-300/40 backdrop-blur-md whitespace-nowrap max-w-[92vw] truncate"
        >
          {t.player.headsetPausedToast}
        </div>
      )}

      {/* Emerald Toast for Instant Media Import Success */}
      {importToastMessage && (
        <div
          data-testid="import-success-toast"
          role="status"
          aria-live="polite"
          className="fixed top-16 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-emerald-600/95 text-white text-xs font-bold shadow-2xl border border-emerald-300/40 backdrop-blur-md whitespace-nowrap max-w-[92vw] truncate"
        >
          {importToastMessage}
        </div>
      )}

      {/* One-Time All-Files Access Dialog for Silent Direct Trash (Centered z-[110] MIRVA Modal) */}
      {pendingAllFilesDelete && (
        <div
          data-testid="all-files-permission-modal"
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] mada-fade-enter"
          role="dialog"
          aria-modal="true"
          aria-label={t.trash.allFilesDialog.title}
          onClick={() => setPendingAllFilesDelete(null)}
        >
          <div
            className="relative z-[110] w-full max-w-sm rounded-3xl mada-card border border-[var(--mada-border)] p-5 shadow-2xl space-y-4 mada-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <h2 className="text-base font-bold text-[var(--mada-text)] leading-snug">
                  {t.trash.allFilesDialog.title}
                </h2>
                <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
                  {t.trash.allFilesDialog.body}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                data-testid="btn-open-all-files-settings"
                onClick={() => void handleConfirmOpenAllFilesSettings()}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-emerald-600/20"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t.trash.allFilesDialog.openSettingsBtn}</span>
              </button>
              <button
                type="button"
                data-testid="btn-cancel-all-files-dialog"
                onClick={() => setPendingAllFilesDelete(null)}
                className="w-full min-h-[44px] px-4 rounded-2xl mada-elevated hover:border-emerald-500/40 text-[var(--mada-text)] text-xs font-semibold transition-colors"
              >
                {t.trash.allFilesDialog.cancelBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-intrusive Double-Back Exit Toast at Root Video Tab */}
      {exitToastVisible && (
        <div
          data-testid="root-exit-toast"
          role="status"
          aria-live="polite"
          className="fixed bottom-[82px] start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-[90] px-4 py-2 rounded-full bg-zinc-900/95 text-white text-xs font-semibold shadow-2xl border border-white/15 backdrop-blur-md whitespace-nowrap max-w-[90vw] truncate pointer-events-none mada-badge-enter"
        >
          {t.settings.backExitToast}
        </div>
      )}
    </div>
  );
}
