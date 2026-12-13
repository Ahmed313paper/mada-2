import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  Download,
  ExternalLink,
  EyeOff,
  FastForward,
  FileJson,
  FolderCheck,
  Forward,
  Globe,
  HardDrive,
  Headphones,
  Info,
  Package,
  Palette,
  PlayCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AppLanguage,
  AppTheme,
  DoubleTapSeekSec,
  LongPressBoostSpeed,
  MediaItem,
  PlayerGestureSettings,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes } from '../utils/mediaLogic';
import { listAllScannedFolders } from '../utils/libraryFilters';
import {
  MADA_PACKAGE_ID,
  MIRVA_ECOSYSTEM_URL,
  computeLocalLibraryStats,
} from '../utils/settingsBackup';
import {
  APP_CURRENT_VERSION,
  MADA_PUBLIC_URL,
  MadaUpdateInfo,
  checkForMadaUpdate,
} from '../utils/appUpdater';
import {
  ApkDownloadProgressEvent,
  downloadAndInstallNativeApk,
  subscribeApkDownloadProgress,
} from '../native/mediaScanner';
import { TrashedMediaItem, computeTrashStats } from '../utils/trashStorage';
import { RecycleBinView } from './RecycleBinModal';
import { SmartDownloadModal } from './SmartDownloadModal';
import { AboutMadaModal, QrShareModal } from './SettingsModals';

export type SettingsSubPage =
  | null
  | 'playback'
  | 'recycle_bin'
  | 'appearance'
  | 'data'
  | 'about';

export type SettingsSheetKind = null | 'download_center' | 'qr' | 'about';

interface SettingsTabProps {
  theme: AppTheme;
  language: AppLanguage;
  gestureSettings: PlayerGestureSettings;
  hiddenFolderPaths: string[];
  mediaItems: MediaItem[];
  trashItems: TrashedMediaItem[];
  activeSubPage: SettingsSubPage;
  activeSheet: SettingsSheetKind;
  allFilesAccessGranted?: boolean;
  updateInfo?: MadaUpdateInfo | null;
  onCheckForUpdate?: () => Promise<MadaUpdateInfo>;
  onRequestAllFilesAccess?: () => Promise<boolean> | void;
  onRefreshAllFilesAccess?: () => Promise<void> | void;
  onSelectSubPage: (page: SettingsSubPage) => void;
  onSetActiveSheet: (sheet: SettingsSheetKind) => void;
  onRestoreTrashItem: (entry: TrashedMediaItem) => Promise<void> | void;
  onPermanentlyDeleteTrashItem: (entry: TrashedMediaItem) => Promise<void> | void;
  onEmptyTrash: () => Promise<void> | void;
  onChangeTheme: (theme: AppTheme) => void;
  onChangeLanguage: (lang: AppLanguage) => void;
  onChangeGestureSettings: (next: PlayerGestureSettings) => void;
  onToggleHiddenFolder: (folderPath: string) => void;
  onRescanDevice: () => Promise<number>;
  onExportBackup: () => void;
  onImportBackupText: (rawText: string) => boolean;
}

const BOOST_SPEEDS: LongPressBoostSpeed[] = [1.5, 2.0, 2.5, 3.0];
const SKIP_INTERVALS: DoubleTapSeekSec[] = [5, 10, 15, 30];

export const SettingsTab: React.FC<SettingsTabProps> = React.memo(
  ({
    theme,
    language,
    gestureSettings,
    hiddenFolderPaths,
    mediaItems,
    trashItems,
    activeSubPage,
    activeSheet,
    allFilesAccessGranted = true,
    updateInfo: externalUpdateInfo,
    onCheckForUpdate,
    onRequestAllFilesAccess,
    onRefreshAllFilesAccess,
    onSelectSubPage,
    onSetActiveSheet,
    onRestoreTrashItem,
    onPermanentlyDeleteTrashItem,
    onEmptyTrash,
    onChangeTheme,
    onChangeLanguage,
    onChangeGestureSettings,
    onToggleHiddenFolder,
    onRescanDevice,
    onExportBackup,
    onImportBackupText,
  }) => {
    const t = getTranslations(language);
    const ChevronIcon = language === 'ar' ? ChevronLeft : ChevronRight;

    const [rescanStatus, setRescanStatus] = useState<'idle' | 'scanning' | number>('idle');
    const [swStatus, setSwStatus] = useState<'idle' | 'updating' | 'done'>('idle');
    const [checkingNativeUpdate, setCheckingNativeUpdate] = useState(false);
    const [localUpdateInfo, setLocalUpdateInfo] = useState<MadaUpdateInfo | null>(null);
    const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgressEvent | null>(null);
    const [isDownloadingApk, setIsDownloadingApk] = useState(false);
    const [installNotice, setInstallNotice] = useState<{ kind: 'info' | 'warn'; msg: string } | null>(
      null
    );
    const [folderFilterExpanded, setFolderFilterExpanded] = useState(false);
    const [backupStatus, setBackupStatus] = useState<{ ok: boolean; msg: string } | null>(null);
    const backupFileInputRef = useRef<HTMLInputElement | null>(null);
    const isNativeApk = Capacitor.isNativePlatform();
    const activeUpdateInfo = localUpdateInfo ?? externalUpdateInfo ?? null;

    useEffect(() => {
      if (!isNativeApk || activeSubPage !== 'about') return;
      return subscribeApkDownloadProgress((evt) => {
        setDownloadProgress(evt);
      });
    }, [isNativeApk, activeSubPage]);

    useEffect(() => {
      if (activeSubPage !== 'data' || !onRefreshAllFilesAccess) return;
      void onRefreshAllFilesAccess();
      const handleRefresh = () => {
        if (document.visibilityState === 'visible') {
          void onRefreshAllFilesAccess();
        }
      };
      window.addEventListener('focus', handleRefresh);
      document.addEventListener('visibilitychange', handleRefresh);
      return () => {
        window.removeEventListener('focus', handleRefresh);
        document.removeEventListener('visibilitychange', handleRefresh);
      };
    }, [activeSubPage, onRefreshAllFilesAccess]);

    const stats = useMemo(() => computeLocalLibraryStats(mediaItems), [mediaItems]);
    const trashStats = useMemo(() => computeTrashStats(trashItems), [trashItems]);
    const scannedFolders = useMemo(
      () => listAllScannedFolders(mediaItems, hiddenFolderPaths),
      [mediaItems, hiddenFolderPaths]
    );

    const handleRescan = async () => {
      setRescanStatus('scanning');
      try {
        const count = await onRescanDevice();
        setRescanStatus(count);
        window.setTimeout(() => setRescanStatus('idle'), 3000);
      } catch {
        setRescanStatus('idle');
      }
    };

    const handleCheckNativeRelease = async () => {
      setCheckingNativeUpdate(true);
      setInstallNotice(null);
      try {
        const res = onCheckForUpdate ? await onCheckForUpdate() : await checkForMadaUpdate();
        setLocalUpdateInfo(res);
      } finally {
        setCheckingNativeUpdate(false);
      }
    };

    const handleDownloadAndInstallApk = async () => {
      const apkUrl = activeUpdateInfo?.apkDownloadUrl;
      if (!apkUrl || isDownloadingApk) return;
      setIsDownloadingApk(true);
      setInstallNotice(null);
      setDownloadProgress({ progress: 0, downloadedBytes: 0, totalBytes: 0 });
      try {
        const res = await downloadAndInstallNativeApk(apkUrl, activeUpdateInfo.latestVersion);
        if (res.needsInstallPermission) {
          setInstallNotice({
            kind: 'warn',
            msg: t.settings.downloadCenter.installPermissionPrompt,
          });
        } else if (res.started) {
          setInstallNotice({
            kind: 'info',
            msg: t.settings.downloadCenter.installerLaunchedMsg,
          });
        } else {
          setInstallNotice({
            kind: 'warn',
            msg: res.error || t.settings.downloadCenter.nativeOfflineError,
          });
        }
      } finally {
        setIsDownloadingApk(false);
      }
    };

    const handleCheckUpdateNow = async () => {
      setSwStatus('updating');
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          await reg?.update().catch(() => undefined);
        }
        setSwStatus('done');
        window.setTimeout(() => {
          window.location.reload();
        }, 450);
      } catch {
        setSwStatus('done');
      }
    };

    const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const ok = onImportBackupText(text);
        setBackupStatus({
          ok,
          msg: ok ? t.settings.backupModal.importSuccess : t.settings.backupModal.importError,
        });
      } catch {
        setBackupStatus({ ok: false, msg: t.settings.backupModal.importError });
      } finally {
        e.target.value = '';
      }
    };

    // =========================================================================
    // SUB-PAGE 1: Playback & Gestures (التشغيل والإيماءات) — 100% inline cards
    // =========================================================================
    if (activeSubPage === 'playback') {
      return (
        <section
          key="settings-subpage-playback"
          data-testid="settings-subpage-playback"
          className="space-y-4 max-w-3xl mx-auto mada-subpage-enter pb-8"
          aria-label={t.settings.categories.playback}
        >
          {/* 1. Resume Behavior */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <PlayCircle className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-[var(--mada-text)]">
                {t.settings.rows.resumeBehavior}
              </h3>
            </div>
            <div className="space-y-2">
              {[
                {
                  val: true,
                  label: t.settings.values.resumeRemember,
                  sub: t.settings.values.resumeRememberSub,
                  testId: 'picker-autoresume-on',
                },
                {
                  val: false,
                  label: t.settings.values.resumeFromStart,
                  sub: t.settings.values.resumeFromStartSub,
                  testId: 'picker-autoresume-off',
                },
              ].map((opt) => {
                const active = gestureSettings.autoResumeEnabled === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    data-testid={opt.testId}
                    onClick={() =>
                      onChangeGestureSettings({
                        ...gestureSettings,
                        autoResumeEnabled: opt.val,
                      })
                    }
                    className={`w-full min-h-[54px] px-4 py-3 rounded-xl flex items-center justify-between gap-3 border transition-colors text-start ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-semibold">{opt.label}</p>
                      <p className="text-[11px] text-[var(--mada-muted)] leading-snug">
                        {opt.sub}
                      </p>
                    </div>
                    {active && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Long-Press Boost Speed */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <FastForward className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-[var(--mada-text)]">
                  {t.settings.rows.longPressSpeed}
                </h3>
              </div>
              <span
                dir="ltr"
                className="font-mono-num text-xs font-bold text-emerald-500 px-2 py-0.5 rounded-full bg-emerald-500/15"
              >
                {gestureSettings.longPressSpeed}x
              </span>
            </div>
            <div dir="ltr" className="grid grid-cols-4 gap-2">
              {BOOST_SPEEDS.map((spd) => {
                const active = gestureSettings.longPressSpeed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    data-testid={`picker-boost-${spd}`}
                    onClick={() =>
                      onChangeGestureSettings({ ...gestureSettings, longPressSpeed: spd })
                    }
                    className={`min-h-[44px] rounded-xl font-mono-num text-sm font-bold border transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                        : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Double-Tap Seek Interval */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <Forward className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-[var(--mada-text)]">
                  {t.settings.rows.doubleTapSkip}
                </h3>
              </div>
              <span className="text-xs font-bold text-emerald-500 tabular-nums">
                {t.settings.values.secondsShort(gestureSettings.doubleTapSeekSec)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SKIP_INTERVALS.map((sec) => {
                const active = gestureSettings.doubleTapSeekSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    data-testid={`picker-skip-${sec}`}
                    onClick={() =>
                      onChangeGestureSettings({ ...gestureSettings, doubleTapSeekSec: sec })
                    }
                    className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                        : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                    }`}
                  >
                    {t.settings.values.secondsShort(sec)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Left Screen Drag Action */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <Sun className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-[var(--mada-text)]">
                {t.settings.rows.leftScreenDrag}
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                {
                  val: false,
                  label: t.settings.values.brightnessDefault,
                  testId: 'picker-left-brightness',
                },
                {
                  val: true,
                  label: t.settings.values.lowerVolume,
                  testId: 'picker-left-volume',
                },
              ].map((opt) => {
                const active = gestureSettings.leftDragLowersVolume === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    data-testid={opt.testId}
                    onClick={() =>
                      onChangeGestureSettings({
                        ...gestureSettings,
                        leftDragLowersVolume: opt.val,
                      })
                    }
                    className={`min-h-[46px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold border transition-colors text-start ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {active && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Headset & Lockscreen Behavior */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <Headphones className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-[var(--mada-text)]">
                {t.settings.rows.headsetLockscreen}
              </h3>
            </div>
            <div className="space-y-2">
              {[
                {
                  val: true,
                  label: t.settings.values.headsetPauseAndLock,
                  testId: 'picker-headset-auto-pause',
                },
                {
                  val: false,
                  label: t.settings.values.lockscreenOnly,
                  testId: 'picker-headset-lockscreen-only',
                },
              ].map((opt) => {
                const active = gestureSettings.headsetPauseOnDisconnect === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    data-testid={opt.testId}
                    onClick={() =>
                      onChangeGestureSettings({
                        ...gestureSettings,
                        headsetPauseOnDisconnect: opt.val,
                      })
                    }
                    className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 border transition-colors text-start text-xs sm:text-sm font-semibold ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Folder Filter & .nomedia (Inline Expandable Card) */}
          <div className="mada-card rounded-2xl overflow-hidden">
            <button
              type="button"
              data-testid="row-folder-filter"
              onClick={() => setFolderFilterExpanded((prev) => !prev)}
              className="w-full min-h-[60px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.05] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <FolderCheck className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--mada-text)]">
                    {t.settings.rows.folderFilter}
                  </p>
                  <p className="text-[11px] text-[var(--mada-muted)] truncate">
                    {hiddenFolderPaths.length > 0
                      ? t.settings.values.folderFilterHiddenCount(hiddenFolderPaths.length)
                      : t.settings.values.folderFilterAllVisible}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[var(--mada-muted)] shrink-0 transition-transform duration-200 ${
                  folderFilterExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {folderFilterExpanded && (
              <div
                data-testid="folder-filter-modal"
                className="px-4 pb-4 pt-2 border-t border-[var(--mada-border)] space-y-3"
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={gestureSettings.showHiddenAndNomedia}
                  data-testid="toggle-show-nomedia"
                  onClick={() =>
                    onChangeGestureSettings({
                      ...gestureSettings,
                      showHiddenAndNomedia: !gestureSettings.showHiddenAndNomedia,
                    })
                  }
                  className={`w-full min-h-[54px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-start transition-colors ${
                    gestureSettings.showHiddenAndNomedia
                      ? 'border-emerald-500 bg-emerald-500/15'
                      : 'mada-elevated hover:border-emerald-500/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <EyeOff className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[var(--mada-text)]">
                        {t.settings.folderFilterModal.showNomediaLabel}
                      </p>
                      <p className="text-[11px] text-[var(--mada-muted)] leading-snug">
                        {t.settings.folderFilterModal.showNomediaSub}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      gestureSettings.showHiddenAndNomedia
                        ? 'bg-emerald-600 justify-end'
                        : 'bg-zinc-600/60 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </span>
                </button>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--mada-muted)]">
                    {t.settings.folderFilterModal.foldersHeading}
                  </p>
                  {scannedFolders.length === 0 ? (
                    <div className="mada-elevated rounded-xl p-4 text-center">
                      <p className="text-xs text-[var(--mada-muted)]">
                        {t.settings.folderFilterModal.noFolders}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {scannedFolders.map((folder) => {
                        const isVisible = !folder.isHiddenByUser;
                        return (
                          <button
                            key={folder.folderPath}
                            type="button"
                            role="checkbox"
                            aria-checked={isVisible}
                            data-testid={`folder-filter-item-${folder.folderName}`}
                            onClick={() => onToggleHiddenFolder(folder.folderPath)}
                            className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-start transition-colors ${
                              isVisible
                                ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                                : 'mada-elevated opacity-65'
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-[var(--mada-text)] truncate">
                                  {folder.folderName}
                                </span>
                                {folder.isNomediaOrDot && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-semibold shrink-0">
                                    {t.settings.folderFilterModal.nomediaTag}
                                  </span>
                                )}
                              </div>
                              <p
                                dir="ltr"
                                className="text-[11px] text-[var(--mada-muted)] truncate text-start"
                              >
                                {folder.folderPath} · {folder.itemCount}
                              </p>
                            </div>

                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 transition-colors ${
                                isVisible
                                  ? 'bg-emerald-600 border-emerald-500 text-white'
                                  : 'border-[var(--mada-border)] bg-black/20'
                              }`}
                            >
                              {isVisible && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      );
    }

    // =========================================================================
    // SUB-PAGE 2: Recycle Bin — 24h (سلة المهملات) — Full-screen sub-page
    // =========================================================================
    if (activeSubPage === 'recycle_bin') {
      return (
        <section
          key="settings-subpage-recycle-bin"
          data-testid="settings-subpage-recycle-bin"
          className="max-w-3xl mx-auto mada-subpage-enter pb-8"
          aria-label={t.settings.categories.recycleBin}
        >
          <RecycleBinView
            language={language}
            items={trashItems}
            onRestoreItem={onRestoreTrashItem}
            onPermanentlyDeleteItem={onPermanentlyDeleteTrashItem}
            onEmptyTrash={onEmptyTrash}
            fullPage
          />
        </section>
      );
    }

    // =========================================================================
    // SUB-PAGE 3: Appearance & Customization (المظهر والتخصيص)
    // =========================================================================
    if (activeSubPage === 'appearance') {
      return (
        <section
          key="settings-subpage-appearance"
          data-testid="settings-subpage-appearance"
          className="space-y-4 max-w-3xl mx-auto mada-subpage-enter pb-8"
          aria-label={t.settings.categories.appearance}
        >
          {/* Theme Picker Cards */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-[var(--mada-text)]">
                {t.settings.rows.themeLabel}
              </h3>
            </div>

            <div className="space-y-2.5">
              {(
                [
                  { id: 'oled' as AppTheme, swatch: '#000000' },
                  { id: 'dark' as AppTheme, swatch: '#09090B' },
                  { id: 'light' as AppTheme, swatch: '#F8FAFC' },
                ] as const
              ).map((opt) => {
                const active = theme === opt.id;
                const copy = t.settings.themes[opt.id];
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`theme-btn-${opt.id}`}
                    onClick={() => onChangeTheme(opt.id)}
                    className={`w-full min-h-[58px] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 border transition-colors text-start ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15'
                        : 'mada-elevated hover:border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="relative w-8 h-8 rounded-xl border border-slate-500/40 shrink-0 overflow-hidden flex items-end justify-end p-1"
                        style={{ backgroundColor: opt.swatch }}
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--mada-text)] truncate">
                          {copy.title}
                        </p>
                        <p className="text-[11px] text-[var(--mada-muted)] truncate">
                          {copy.desc}
                        </p>
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interface Language Pills */}
          <div className="mada-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-[var(--mada-text)]">
                {t.settings.rows.languageLabel}
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(['ar', 'en'] as AppLanguage[]).map((langOpt) => {
                const active = language === langOpt;
                return (
                  <button
                    key={langOpt}
                    type="button"
                    data-testid={`lang-btn-${langOpt}`}
                    onClick={() => onChangeLanguage(langOpt)}
                    className={`min-h-[50px] px-4 rounded-2xl flex items-center justify-between text-sm font-bold border transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                    }`}
                  >
                    <span>{t.settings.languages[langOpt]}</span>
                    {active && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      );
    }

    // =========================================================================
    // SUB-PAGE 4: Data & Backup (البيانات والتخزين)
    // =========================================================================
    if (activeSubPage === 'data') {
      return (
        <section
          key="settings-subpage-data"
          data-testid="settings-subpage-data"
          className="space-y-4 max-w-3xl mx-auto mada-subpage-enter pb-8"
          aria-label={t.settings.categories.data}
        >
          {/* Local Storage Summary Card */}
          <div
            data-testid="settings-local-privacy-card"
            className="mada-card rounded-2xl p-4 flex items-center gap-3.5"
          >
            <span className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm font-bold text-[var(--mada-text)]">
                {t.settings.privacyCardTitle}
              </h3>
              <p className="text-xs text-[var(--mada-muted)] tabular-nums">
                {t.settings.privacyCardStats(
                  stats.totalFiles,
                  formatBytes(stats.totalBytes, language)
                )}
              </p>
            </div>
          </div>

          {/* 1. All-Files Access Permission Status Row (Zero-Popup Direct Trash) */}
          <div className="mada-card rounded-2xl overflow-hidden">
            <button
              type="button"
              data-testid="row-all-files-permission"
              onClick={() => {
                if (!allFilesAccessGranted) {
                  void onRequestAllFilesAccess?.();
                } else {
                  void onRefreshAllFilesAccess?.();
                }
              }}
              className="w-full min-h-[64px] px-4 py-4 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] active:bg-emerald-500/[0.1] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    allFilesAccessGranted
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-bold text-[var(--mada-text)]">
                    {t.settings.rows.allFilesPermission}
                  </p>
                  <p
                    className={`text-[11px] font-semibold leading-snug ${
                      allFilesAccessGranted ? 'text-emerald-500' : 'text-amber-400'
                    }`}
                  >
                    {allFilesAccessGranted
                      ? t.settings.values.allFilesEnabled
                      : t.settings.values.allFilesDisabled}
                  </p>
                </div>
              </div>

              {allFilesAccessGranted ? (
                <span className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <Check className="w-4 h-4 stroke-[2.75]" />
                </span>
              ) : (
                <ChevronIcon className="w-4 h-4 text-amber-400 shrink-0" />
              )}
            </button>
          </div>

          {/* 2. Rescan Device Storage */}
          <div className="mada-card rounded-2xl overflow-hidden">
            <button
              type="button"
              data-testid="row-rescan-storage"
              onClick={handleRescan}
              className="w-full min-h-[64px] px-4 py-4 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] active:bg-emerald-500/[0.1] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <Database
                    className={`w-5 h-5 ${rescanStatus === 'scanning' ? 'animate-pulse' : ''}`}
                  />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-bold text-[var(--mada-text)]">
                    {t.settings.rows.rescanStorage}
                  </p>
                  <p className="text-[11px] text-[var(--mada-muted)] leading-snug">
                    {t.settings.rows.rescanStorageSub}
                  </p>
                </div>
              </div>

              {rescanStatus !== 'idle' && (
                <span className="text-xs font-semibold text-emerald-500 tabular-nums shrink-0">
                  {rescanStatus === 'scanning'
                    ? t.settings.values.rescanning
                    : t.settings.values.rescanned(rescanStatus)}
                </span>
              )}
            </button>
          </div>

          {/* 2. JSON Backup Export / Import (Direct Inline Controls) */}
          <div data-testid="json-backup-modal" className="mada-card rounded-2xl p-4 space-y-4">
            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportBackupFile}
              className="hidden"
            />

            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <FileJson className="w-5 h-5" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-sm font-bold text-[var(--mada-text)]">
                  {t.settings.rows.jsonBackup}
                </h3>
                <p className="text-[11px] text-[var(--mada-muted)] leading-relaxed">
                  {t.settings.rows.jsonBackupSub}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                data-testid="btn-export-backup-json"
                onClick={() => {
                  onExportBackup();
                  setBackupStatus({ ok: true, msg: t.settings.backupModal.exportSuccess });
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{t.settings.backupModal.exportBtn}</span>
              </button>

              <button
                type="button"
                data-testid="btn-import-backup-json"
                onClick={() => backupFileInputRef.current?.click()}
                className="w-full min-h-[48px] px-4 rounded-2xl mada-elevated hover:border-emerald-500/45 text-[var(--mada-text)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Upload className="w-4 h-4 text-emerald-500" />
                <span>{t.settings.backupModal.importBtn}</span>
              </button>
            </div>

            {backupStatus && (
              <div
                role="status"
                className={`rounded-2xl p-3 text-xs font-semibold flex items-center gap-2 ${
                  backupStatus.ok
                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                }`}
              >
                <FileJson className="w-4 h-4 shrink-0" />
                <span>{backupStatus.msg}</span>
              </div>
            )}
          </div>
        </section>
      );
    }

    // =========================================================================
    // SUB-PAGE 5: About & Updates (حول التطبيق والتحديثات)
    // =========================================================================
    if (activeSubPage === 'about') {
      return (
        <section
          key="settings-subpage-about"
          data-testid="settings-subpage-about"
          className="space-y-4 max-w-3xl mx-auto mada-subpage-enter pt-2 pb-10"
          aria-label={t.settings.categories.about}
        >
          {isNativeApk ? (
            <>
              {/* 1. Native Capacitor APK Status Card */}
              <div
                data-testid="native-about-status-card"
                className="mada-card rounded-2xl p-4 space-y-3.5 border border-emerald-500/25"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-white/15 bg-[#059669]">
                      <img
                        src="/icon-512.png"
                        alt="MADA"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-[10.5px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{t.settings.downloadCenter.nativeBadge}</span>
                      </span>
                      <p className="text-sm font-bold text-[var(--mada-text)] truncate">
                        {t.settings.heroTitle} ·{' '}
                        <span className="font-mono-num text-emerald-500">v{APP_CURRENT_VERSION}</span>
                      </p>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-500/30 bg-black shrink-0">
                    <img
                      src="/assets/aistudio/1796995628303_37b11017.jpg"
                      alt="MIRVA"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="mada-elevated rounded-xl px-3 py-2.5 flex items-center gap-2 min-w-0">
                    <Package className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--mada-muted)]">
                        {t.settings.downloadCenter.nativePackageLabel}
                      </p>
                      <p className="font-mono-num font-semibold text-[var(--mada-text)] truncate" dir="ltr">
                        {MADA_PACKAGE_ID}
                      </p>
                    </div>
                  </div>
                  <div className="mada-elevated rounded-xl px-3 py-2.5 flex items-center gap-2 min-w-0">
                    <Cpu className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--mada-muted)]">
                        {t.settings.downloadCenter.nativeEngineLabel}
                      </p>
                      <p className="font-semibold text-[var(--mada-text)] truncate" dir="ltr">
                        {t.settings.downloadCenter.nativeEngineValue}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Smart Ahmed313paper/project Update Check & In-App APK Downloader */}
              <div className="mada-card rounded-2xl p-4 space-y-3">
                {activeUpdateInfo?.hasUpdate ? (
                  <div
                    role="status"
                    data-testid="native-update-available"
                    className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-emerald-400">
                        {t.settings.downloadCenter.nativeUpdateAvailableTitle(
                          `v${activeUpdateInfo.latestVersion}`
                        )}
                      </p>
                      <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-400 font-mono-num text-[11px] font-bold">
                        v{activeUpdateInfo.latestVersion}
                      </span>
                    </div>
                    {activeUpdateInfo.releaseNotes && (
                      <p className="text-xs text-[var(--mada-muted)] leading-relaxed whitespace-pre-line line-clamp-4">
                        {activeUpdateInfo.releaseNotes}
                      </p>
                    )}

                    {isDownloadingApk && downloadProgress && (
                      <div data-testid="native-apk-download-progress" className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-400 tabular-nums">
                          <span>
                            {t.settings.downloadCenter.downloadingApk(downloadProgress.progress)}
                          </span>
                          {downloadProgress.totalBytes > 0 && (
                            <span dir="ltr">
                              {formatBytes(downloadProgress.downloadedBytes, language)} /{' '}
                              {formatBytes(downloadProgress.totalBytes, language)}
                            </span>
                          )}
                        </div>
                        <div className="w-full h-2 rounded-full bg-black/30 overflow-hidden">
                          <div
                            className="h-full bg-[#10B981] rounded-full transition-[width] duration-150"
                            style={{ width: `${downloadProgress.progress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {activeUpdateInfo.apkDownloadUrl ? (
                      <button
                        type="button"
                        disabled={isDownloadingApk}
                        data-testid="btn-download-new-apk"
                        onClick={handleDownloadAndInstallApk}
                        className="w-full min-h-[48px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/25 transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>
                          {isDownloadingApk && downloadProgress
                            ? t.settings.downloadCenter.downloadingApk(downloadProgress.progress)
                            : t.settings.downloadCenter.installUpdateNowBtn(
                                activeUpdateInfo.latestVersion
                              )}
                        </span>
                      </button>
                    ) : (
                      <a
                        href={activeUpdateInfo.releaseHtmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="btn-download-new-apk"
                        className="w-full min-h-[48px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>
                          {t.settings.downloadCenter.installUpdateNowBtn(
                            activeUpdateInfo.latestVersion
                          )}
                        </span>
                      </a>
                    )}
                  </div>
                ) : activeUpdateInfo && !activeUpdateInfo.error ? (
                  <div
                    role="status"
                    data-testid="native-update-up-to-date"
                    className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2.5 text-xs font-semibold text-emerald-500"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{t.settings.downloadCenter.nativeUpToDateMessage}</span>
                  </div>
                ) : null}

                {activeUpdateInfo?.error && (
                  <div
                    role="status"
                    className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs font-semibold text-amber-400"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{t.settings.downloadCenter.nativeOfflineError}</span>
                  </div>
                )}

                {installNotice && (
                  <div
                    role="status"
                    className={`rounded-2xl border p-3.5 flex items-center gap-2.5 text-xs font-semibold ${
                      installNotice.kind === 'info'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-400'
                    }`}
                  >
                    {installNotice.kind === 'info' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{installNotice.msg}</span>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="row-check-update-now"
                  disabled={checkingNativeUpdate || isDownloadingApk}
                  onClick={handleCheckNativeRelease}
                  className="w-full min-h-[46px] px-4 rounded-2xl mada-elevated hover:border-emerald-500/45 disabled:opacity-60 text-[var(--mada-text)] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw
                    className={`w-4 h-4 text-emerald-500 ${
                      checkingNativeUpdate ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {checkingNativeUpdate
                      ? t.settings.downloadCenter.checkingUpdates
                      : t.settings.downloadCenter.checkUpdatesBtn}
                  </span>
                </button>
              </div>

              {/* 3. Quick Links & Share QR Card */}
              <div className="mada-card rounded-2xl overflow-hidden divide-y divide-[var(--mada-border)]">
                <a
                  href={MADA_PUBLIC_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="link-official-web"
                  className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Globe className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                        {t.settings.downloadCenter.officialWebLink}
                      </p>
                      <p className="text-[11px] font-mono-num text-[var(--mada-muted)] truncate" dir="ltr">
                        {MADA_PUBLIC_URL}
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                </a>

                <a
                  href={MIRVA_ECOSYSTEM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="link-mirva-portal"
                  className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                        {t.settings.downloadCenter.mirvaPortalLink}
                      </p>
                      <p className="text-[11px] font-mono-num text-[var(--mada-muted)] truncate" dir="ltr">
                        {MIRVA_ECOSYSTEM_URL}
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                </a>

                <button
                  type="button"
                  data-testid="row-share-qr"
                  onClick={() => onSetActiveSheet('qr')}
                  className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <QrCode className="w-4 h-4" />
                    </span>
                    <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {t.settings.rows.shareAppQr}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono-num text-[var(--mada-muted)]">QR</span>
                    <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)]" />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="row-about-app"
                  onClick={() => onSetActiveSheet('about')}
                  className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Info className="w-4 h-4" />
                    </span>
                    <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {t.settings.rows.aboutApp}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono-num text-[var(--mada-muted)]">
                      v{APP_CURRENT_VERSION}
                    </span>
                    <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)]" />
                  </div>
                </button>
              </div>

              {/* 4. Changelog */}
              <div className="mada-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                  <h3 className="text-sm font-bold text-[var(--mada-text)]">
                    {t.settings.downloadCenter.whatsNewTitle}
                  </h3>
                </div>
                <ul className="space-y-2">
                  {t.settings.downloadCenter.whatsNewItems.map((bullet, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs text-[var(--mada-muted)] leading-relaxed"
                    >
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <>
              {/* Web / PWA / PWABuilder About & Updates UI (Preserved) */}
              <div className="mada-card rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-white/15 bg-[#059669]">
                    <img
                      src="/icon-512.png"
                      alt="MADA"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold text-[var(--mada-muted)]">
                      {t.settings.categories.appVersionLabel}
                    </p>
                    <p className="text-sm font-bold text-[var(--mada-text)] truncate">
                      {t.settings.heroTitle} ·{' '}
                      <span className="font-mono-num text-emerald-500">
                        {t.settings.versionBadge}
                      </span>
                    </p>
                    <p className="text-[11px] text-emerald-500 font-semibold">
                      {t.settings.footerMirvaSignature}
                    </p>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-500/30 bg-black shrink-0">
                  <img
                    src="/assets/aistudio/1796995628303_37b11017.jpg"
                    alt="MIRVA"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <div className="mada-card rounded-2xl overflow-hidden divide-y divide-[var(--mada-border)]">
                <button
                  type="button"
                  data-testid="row-device-apps-updates"
                  onClick={() => onSetActiveSheet('download_center')}
                  className="w-full min-h-[58px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Smartphone className="w-4 h-4" />
                    </span>
                    <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {t.settings.rows.deviceAppsUpdates}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono-num font-semibold text-emerald-500">
                      {t.settings.versionBadge}
                    </span>
                    <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)]" />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="row-check-update-now"
                  onClick={handleCheckUpdateNow}
                  className="w-full min-h-[58px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <RefreshCw
                        className={`w-4 h-4 ${swStatus === 'updating' ? 'animate-spin' : ''}`}
                      />
                    </span>
                    <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {t.settings.rows.checkUpdateNow}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--mada-muted)] shrink-0">
                    {swStatus === 'updating'
                      ? t.settings.values.updatingSw
                      : swStatus === 'done'
                        ? t.settings.values.updatedSw
                        : t.settings.rows.checkUpdateAction}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="row-share-qr"
                  onClick={() => onSetActiveSheet('qr')}
                  className="w-full min-h-[58px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <QrCode className="w-4 h-4" />
                    </span>
                    <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {t.settings.rows.shareAppQr}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono-num text-[var(--mada-muted)]">QR</span>
                    <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)]" />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="row-about-app"
                  onClick={() => onSetActiveSheet('about')}
                  className="w-full min-h-[58px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Info className="w-4 h-4" />
                    </span>
                    <p className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {t.settings.rows.aboutApp}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono-num text-[var(--mada-muted)]">
                      v{APP_CURRENT_VERSION}
                    </span>
                    <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)]" />
                  </div>
                </button>
              </div>
            </>
          )}

          {/* Ecosystem Footer */}
          <footer
            data-testid="settings-footer-card"
            className="mada-card rounded-2xl p-4 space-y-2.5"
          >
            <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
              {t.settings.footerDescription}
            </p>
            <p className="text-[11px] text-[var(--mada-muted)] leading-relaxed">
              {t.settings.privacySummary}
            </p>
          </footer>

          <SmartDownloadModal
            open={activeSheet === 'download_center'}
            onClose={() => onSetActiveSheet(null)}
            language={language}
            updateInfo={activeUpdateInfo}
            onCheckForUpdate={onCheckForUpdate}
          />
          <QrShareModal
            open={activeSheet === 'qr'}
            onClose={() => onSetActiveSheet(null)}
            language={language}
          />
          <AboutMadaModal
            open={activeSheet === 'about'}
            onClose={() => onSetActiveSheet(null)}
            language={language}
          />
        </section>
      );
    }

    // =========================================================================
    // MAIN SETTINGS ROOT SCREEN (Zero Clutter: Identity Card + 5 Category Cards)
    // =========================================================================
    const playbackSummary = `${
      gestureSettings.autoResumeEnabled
        ? language === 'ar'
          ? 'تذكّر الموضع'
          : 'Remember Position'
        : language === 'ar'
          ? 'من البداية'
          : 'From Start'
    } • ${gestureSettings.longPressSpeed}x • ${t.settings.values.secondsShort(
      gestureSettings.doubleTapSeekSec
    )}`;

    const appearanceSummary = `${t.settings.themes[theme].short} • ${
      language === 'ar' ? t.settings.languages.arShort : t.settings.languages.enShort
    }`;

    const recycleBinBadge =
      trashStats.count > 0
        ? t.settings.values.recycleBinSummary(
            trashStats.count,
            formatBytes(trashStats.totalBytes, language)
          )
        : t.settings.values.recycleBinEmpty;

    const categories: Array<{
      id: Exclude<SettingsSubPage, null>;
      testId: string;
      icon: React.ReactNode;
      title: string;
      subtitle: string;
      badge?: string;
      badgeAccent?: boolean;
      updateDot?: boolean;
      updatePill?: string;
    }> = [
      {
        id: 'playback',
        testId: 'settings-cat-playback',
        icon: <Sliders className="w-5 h-5" />,
        title: t.settings.categories.playback,
        subtitle: playbackSummary,
      },
      {
        id: 'recycle_bin',
        testId: 'row-recycle-bin',
        icon: <Trash2 className="w-5 h-5" />,
        title: t.settings.categories.recycleBin,
        subtitle: t.settings.rows.recycleBinSub,
        badge: recycleBinBadge,
        badgeAccent: trashStats.count > 0,
      },
      {
        id: 'appearance',
        testId: 'settings-cat-appearance',
        icon: <Palette className="w-5 h-5" />,
        title: t.settings.categories.appearance,
        subtitle: appearanceSummary,
      },
      {
        id: 'data',
        testId: 'settings-cat-data',
        icon: <HardDrive className="w-5 h-5" />,
        title: t.settings.categories.data,
        subtitle: t.settings.categories.dataSub,
      },
      {
        id: 'about',
        testId: 'settings-cat-about',
        icon: <Info className="w-5 h-5" />,
        title: t.settings.categories.about,
        subtitle: t.settings.categories.aboutSub,
        updateDot: Boolean(activeUpdateInfo?.hasUpdate),
        updatePill: activeUpdateInfo?.hasUpdate
          ? t.settings.downloadCenter.updateBadgeLabel(activeUpdateInfo.latestVersion)
          : undefined,
      },
    ];

    return (
      <section
        key="settings-root"
        data-testid="settings-root-screen"
        className="space-y-5 max-w-3xl mx-auto"
        aria-label={t.tabs.settings}
      >
        {/* 1. Compact App Identity Header Card */}
        <div
          data-testid="settings-hero-banner"
          className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#059669] to-[#047857] p-4 sm:p-5 text-white shadow-lg shadow-emerald-950/35 space-y-3"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0 border-2 border-white/25 shadow-md bg-[#059669]">
              <img
                src="/icon-512.png"
                alt="MADA"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                {t.settings.heroTitle}
              </h2>
              <p className="text-xs sm:text-sm font-medium text-emerald-50/90 truncate">
                {t.settings.heroSubtitle}
              </p>
            </div>
          </div>

          <div
            data-testid="settings-local-privacy-card"
            className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full bg-black/20 border border-white/15 text-[11px] font-semibold text-emerald-50"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-200" />
            <span>{t.settings.categories.privacyBadge}</span>
            <span aria-hidden="true" className="opacity-60">
              •
            </span>
            <span className="tabular-nums">
              {t.settings.privacyCardStats(
                stats.totalFiles,
                formatBytes(stats.totalBytes, language)
              )}
            </span>
          </div>
        </div>

        {/* 2. Five Clean, Spacious Main Category Cards */}
        <div data-testid="settings-category-list" className="space-y-3">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              data-testid={cat.testId}
              onClick={() => onSelectSubPage(cat.id)}
              className="w-full mada-card rounded-2xl p-4 flex items-center justify-between gap-3 text-start hover:border-emerald-500/45 active:scale-[0.99] transition-all"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="relative w-11 h-11 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/25 text-[#10B981] flex items-center justify-center shrink-0">
                  {cat.icon}
                  {cat.updateDot && (
                    <span
                      data-testid="settings-about-update-dot"
                      className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-[var(--mada-surface)]"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-[15px] font-bold text-[var(--mada-text)] truncate">
                      {cat.title}
                    </h3>
                    {cat.updatePill && (
                      <span
                        data-testid="settings-about-update-pill"
                        className="px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/40 text-red-400 text-[10px] font-bold tabular-nums whitespace-nowrap"
                      >
                        {cat.updatePill}
                      </span>
                    )}
                    {cat.badge && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums whitespace-nowrap ${
                          cat.badgeAccent
                            ? 'bg-amber-500/15 border border-amber-500/35 text-amber-400'
                            : 'bg-emerald-500/10 border border-emerald-500/20 text-[var(--mada-muted)]'
                        }`}
                      >
                        {cat.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--mada-muted)] truncate">{cat.subtitle}</p>
                </div>
              </div>
              <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
            </button>
          ))}
        </div>
      </section>
    );
  }
);
