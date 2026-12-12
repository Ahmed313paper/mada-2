import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  EyeOff,
  FastForward,
  FileJson,
  FolderCheck,
  Forward,
  Globe,
  Headphones,
  Info,
  Palette,
  PlayCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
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
import { computeLocalLibraryStats } from '../utils/settingsBackup';
import { TrashedMediaItem, computeTrashStats } from '../utils/trashStorage';
import { MirvaSheet } from './MirvaSheet';
import { RecycleBinModal } from './RecycleBinModal';
import { SmartDownloadModal } from './SmartDownloadModal';
import { AboutMadaModal, JsonBackupModal, QrShareModal } from './SettingsModals';

export type SettingsSheetKind =
  | null
  | 'long_press'
  | 'double_tap'
  | 'left_drag'
  | 'auto_resume'
  | 'headset_lockscreen'
  | 'folder_filter'
  | 'recycle_bin'
  | 'theme'
  | 'language'
  | 'backup'
  | 'download_center'
  | 'qr'
  | 'about';

interface SettingsTabProps {
  theme: AppTheme;
  language: AppLanguage;
  gestureSettings: PlayerGestureSettings;
  hiddenFolderPaths: string[];
  mediaItems: MediaItem[];
  trashItems: TrashedMediaItem[];
  activeSheet: SettingsSheetKind;
  onSetActiveSheet: (sheet: SettingsSheetKind) => void;
  onOpenRecycleBin: () => void;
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

export const SettingsTab: React.FC<SettingsTabProps> = React.memo(({
  theme,
  language,
  gestureSettings,
  hiddenFolderPaths,
  mediaItems,
  trashItems,
  activeSheet,
  onSetActiveSheet,
  onOpenRecycleBin,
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

  const renderSettingRow = ({
    testId,
    icon,
    title,
    subtitle,
    valueText,
    onClick,
  }: {
    testId: string;
    icon: React.ReactNode;
    title: string;
    subtitle?: string;
    valueText?: string;
    onClick: () => void;
  }) => (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="w-full min-h-[58px] px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-emerald-500/[0.06] active:bg-emerald-500/[0.1] transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
          {icon}
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-[13px] sm:text-sm font-semibold text-[var(--mada-text)] leading-snug">
            {title}
          </p>
          {subtitle && (
            <p className="text-[11px] text-[var(--mada-muted)] line-clamp-1">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {valueText && (
          <span className="text-[11px] sm:text-xs font-medium text-[var(--mada-muted)] tabular-nums whitespace-nowrap">
            {valueText}
          </span>
        )}
        <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)]" />
      </div>
    </button>
  );

  return (
    <section className="space-y-6 max-w-3xl mx-auto" aria-label={t.tabs.settings}>
      {/* 1. Emerald Hero Banner Card matching Ahmed's Paper */}
      <div
        data-testid="settings-hero-banner"
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#059669] to-[#047857] p-5 text-white shadow-lg shadow-emerald-950/35"
      >
        {/* Subtle decorative MIRVA pixel mosaic in the background corner */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-3 start-3 grid grid-cols-3 gap-1 opacity-15"
        >
          <span className="w-2.5 h-2.5 rounded-xs bg-white" />
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-200" />
          <span className="w-2.5 h-2.5 rounded-xs bg-transparent" />
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-200" />
          <span className="w-2.5 h-2.5 rounded-xs bg-white" />
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-200" />
        </div>

        <div className="relative flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl overflow-hidden shrink-0 border-2 border-white/25 shadow-md bg-[#059669]">
              <img
                src="/icon-512.png"
                alt="MADA"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-white truncate">
                {t.settings.heroTitle}
              </h2>
              <p className="text-xs md:text-sm font-medium text-emerald-50/90 truncate">
                {t.settings.heroSubtitle}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Section Header & Local Privacy Card */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-bold text-[var(--mada-text)]">
            {t.settings.sectionTitle}
          </h2>
          <span className="font-mono-num text-xs font-bold text-emerald-500">
            {t.settings.versionBadge}
          </span>
        </div>
        <p className="text-xs md:text-sm text-[var(--mada-muted)] leading-relaxed">
          {t.settings.privacySummary}
        </p>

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
      </div>

      {/* 3. Section: Playback & Gestures (Clean 6-Row Consolidated Layout) */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[var(--mada-muted)] px-1">
          {t.settings.sections.playbackGestures}
        </h3>
        <div
          data-testid="settings-playback-rows"
          className="mada-card rounded-2xl overflow-hidden divide-y divide-[var(--mada-border)]"
        >
          {renderSettingRow({
            testId: 'row-auto-resume',
            icon: <PlayCircle className="w-4 h-4" />,
            title: t.settings.rows.resumeBehavior,
            valueText: gestureSettings.autoResumeEnabled
              ? t.settings.values.resumeRemember
              : t.settings.values.resumeFromStart,
            onClick: () => onSetActiveSheet('auto_resume'),
          })}
          {renderSettingRow({
            testId: 'row-long-press-speed',
            icon: <FastForward className="w-4 h-4" />,
            title: t.settings.rows.longPressSpeed,
            valueText: `${gestureSettings.longPressSpeed}x`,
            onClick: () => onSetActiveSheet('long_press'),
          })}
          {renderSettingRow({
            testId: 'row-double-tap-skip',
            icon: <Forward className="w-4 h-4" />,
            title: t.settings.rows.doubleTapSkip,
            valueText: t.settings.values.secondsShort(gestureSettings.doubleTapSeekSec),
            onClick: () => onSetActiveSheet('double_tap'),
          })}
          {renderSettingRow({
            testId: 'row-left-screen-drag',
            icon: <Sun className="w-4 h-4" />,
            title: t.settings.rows.leftScreenDrag,
            valueText: gestureSettings.leftDragLowersVolume
              ? t.settings.values.lowerVolume
              : t.settings.values.brightnessDefault,
            onClick: () => onSetActiveSheet('left_drag'),
          })}
          {renderSettingRow({
            testId: 'row-headset-lockscreen',
            icon: <Headphones className="w-4 h-4" />,
            title: t.settings.rows.headsetLockscreen,
            valueText: gestureSettings.headsetPauseOnDisconnect
              ? t.settings.values.headsetPauseAndLockShort
              : t.settings.values.lockscreenOnly,
            onClick: () => onSetActiveSheet('headset_lockscreen'),
          })}
          {renderSettingRow({
            testId: 'row-folder-filter',
            icon: <FolderCheck className="w-4 h-4" />,
            title: t.settings.rows.folderFilter,
            valueText:
              hiddenFolderPaths.length > 0
                ? t.settings.values.folderFilterHiddenCount(hiddenFolderPaths.length)
                : t.settings.values.folderFilterAllVisible,
            onClick: () => onSetActiveSheet('folder_filter'),
          })}
        </div>
      </div>

      {/* 4. Section: Data & Storage */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[var(--mada-muted)] px-1">
          {t.settings.sections.dataStorage}
        </h3>
        <div className="mada-card rounded-2xl overflow-hidden divide-y divide-[var(--mada-border)]">
          {renderSettingRow({
            testId: 'row-recycle-bin',
            icon: <Trash2 className="w-4 h-4" />,
            title: t.settings.rows.recycleBin,
            subtitle: t.settings.rows.recycleBinSub,
            valueText:
              trashStats.count > 0
                ? t.settings.values.recycleBinSummary(
                    trashStats.count,
                    formatBytes(trashStats.totalBytes, language)
                  )
                : t.settings.values.recycleBinEmpty,
            onClick: onOpenRecycleBin,
          })}
          {renderSettingRow({
            testId: 'row-rescan-storage',
            icon: (
              <Database
                className={`w-4 h-4 ${rescanStatus === 'scanning' ? 'animate-pulse' : ''}`}
              />
            ),
            title: t.settings.rows.rescanStorage,
            subtitle: t.settings.rows.rescanStorageSub,
            valueText:
              rescanStatus === 'scanning'
                ? t.settings.values.rescanning
                : typeof rescanStatus === 'number'
                  ? t.settings.values.rescanned(rescanStatus)
                  : undefined,
            onClick: handleRescan,
          })}
          {renderSettingRow({
            testId: 'row-json-backup',
            icon: <FileJson className="w-4 h-4" />,
            title: t.settings.rows.jsonBackup,
            subtitle: t.settings.rows.jsonBackupSub,
            onClick: () => onSetActiveSheet('backup'),
          })}
        </div>
      </div>

      {/* 5. Section: Appearance & Localization */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[var(--mada-muted)] px-1">
          {t.settings.sections.appearanceLocalization}
        </h3>
        <div className="mada-card rounded-2xl overflow-hidden divide-y divide-[var(--mada-border)]">
          {renderSettingRow({
            testId: 'row-theme-picker',
            icon: <Palette className="w-4 h-4" />,
            title: t.settings.rows.themeLabel,
            valueText: t.settings.themes[theme].short,
            onClick: () => onSetActiveSheet('theme'),
          })}
          {renderSettingRow({
            testId: 'row-language-picker',
            icon: <Globe className="w-4 h-4" />,
            title: t.settings.rows.languageLabel,
            valueText:
              language === 'ar'
                ? t.settings.languages.arShort
                : t.settings.languages.enShort,
            onClick: () => onSetActiveSheet('language'),
          })}
        </div>
      </div>

      {/* 6. Section: System & App */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[var(--mada-muted)] px-1">
          {t.settings.sections.systemApp}
        </h3>
        <div className="mada-card rounded-2xl overflow-hidden divide-y divide-[var(--mada-border)]">
          {renderSettingRow({
            testId: 'row-device-apps-updates',
            icon: <Smartphone className="w-4 h-4" />,
            title: t.settings.rows.deviceAppsUpdates,
            valueText: t.settings.versionBadge,
            onClick: () => onSetActiveSheet('download_center'),
          })}
          {renderSettingRow({
            testId: 'row-check-update-now',
            icon: (
              <RefreshCw
                className={`w-4 h-4 ${swStatus === 'updating' ? 'animate-spin' : ''}`}
              />
            ),
            title: t.settings.rows.checkUpdateNow,
            valueText:
              swStatus === 'updating'
                ? t.settings.values.updatingSw
                : swStatus === 'done'
                  ? t.settings.values.updatedSw
                  : t.settings.rows.checkUpdateAction,
            onClick: handleCheckUpdateNow,
          })}
          {renderSettingRow({
            testId: 'row-share-qr',
            icon: <QrCode className="w-4 h-4" />,
            title: t.settings.rows.shareAppQr,
            valueText: 'QR',
            onClick: () => onSetActiveSheet('qr'),
          })}
          {renderSettingRow({
            testId: 'row-about-app',
            icon: <Info className="w-4 h-4" />,
            title: t.settings.rows.aboutApp,
            valueText: 'v2.4',
            onClick: () => onSetActiveSheet('about'),
          })}
        </div>
      </div>

      {/* 7. Bottom Ecosystem Footer Card matching Ahmed's Paper */}
      <footer
        data-testid="settings-footer-card"
        className="mada-card rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-white/10 shadow-sm">
            <img
              src="/icon-512.png"
              alt="MADA"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-bold text-[var(--mada-text)] font-mono-num">
              {t.settings.footerVersionTitle}
            </p>
            <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
              {t.settings.footerDescription}
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--mada-border)] flex items-center justify-center gap-2.5">
          <div className="w-8 h-8 rounded-lg overflow-hidden border border-emerald-500/30 bg-black shrink-0">
            <img
              src="/assets/aistudio/1796995628303_37b11017.jpg"
              alt="MIRVA"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-xs font-bold tracking-wide text-emerald-500">
            {t.settings.footerMirvaSignature}
          </span>
        </div>
      </footer>

      {/* Custom MIRVA Bottom-Sheet Pickers (Zero native <select> / alert / confirm) */}
      <MirvaSheet
        open={activeSheet === 'long_press'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.longPressSpeed}
        maxWidthClass="md:max-w-sm"
      >
        <div className="space-y-2">
          {BOOST_SPEEDS.map((spd) => {
            const active = gestureSettings.longPressSpeed === spd;
            return (
              <button
                key={spd}
                type="button"
                data-testid={`picker-boost-${spd}`}
                onClick={() => {
                  onChangeGestureSettings({ ...gestureSettings, longPressSpeed: spd });
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-semibold border transition-colors ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                }`}
              >
                <span className="font-mono-num">{spd}x</span>
                {active && <Check className="w-4 h-4 text-emerald-500" />}
              </button>
            );
          })}
        </div>
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'double_tap'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.doubleTapSkip}
        maxWidthClass="md:max-w-sm"
      >
        <div className="space-y-2">
          {SKIP_INTERVALS.map((sec) => {
            const active = gestureSettings.doubleTapSeekSec === sec;
            return (
              <button
                key={sec}
                type="button"
                data-testid={`picker-skip-${sec}`}
                onClick={() => {
                  onChangeGestureSettings({ ...gestureSettings, doubleTapSeekSec: sec });
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-semibold border transition-colors ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                }`}
              >
                <span>{t.settings.values.secondsShort(sec)}</span>
                {active && <Check className="w-4 h-4 text-emerald-500" />}
              </button>
            );
          })}
        </div>
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'left_drag'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.leftScreenDrag}
        maxWidthClass="md:max-w-sm"
      >
        <div className="space-y-2">
          {[
            { val: false, label: t.settings.values.brightnessDefault, testId: 'picker-left-brightness' },
            { val: true, label: t.settings.values.lowerVolume, testId: 'picker-left-volume' },
          ].map((opt) => {
            const active = gestureSettings.leftDragLowersVolume === opt.val;
            return (
              <button
                key={String(opt.val)}
                type="button"
                data-testid={opt.testId}
                onClick={() => {
                  onChangeGestureSettings({
                    ...gestureSettings,
                    leftDragLowersVolume: opt.val,
                  });
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-semibold border transition-colors ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                }`}
              >
                <span>{opt.label}</span>
                {active && <Check className="w-4 h-4 text-emerald-500" />}
              </button>
            );
          })}
        </div>
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'auto_resume'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.resumeBehavior}
        maxWidthClass="md:max-w-md"
      >
        <div className="space-y-2.5">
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
                onClick={() => {
                  onChangeGestureSettings({
                    ...gestureSettings,
                    autoResumeEnabled: opt.val,
                  });
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[54px] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 border transition-colors text-start ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold">{opt.label}</p>
                  <p className="text-[11px] text-[var(--mada-muted)] leading-snug">{opt.sub}</p>
                </div>
                {active && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
              </button>
            );
          })}
        </div>
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'headset_lockscreen'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.headsetLockscreen}
        maxWidthClass="md:max-w-md"
      >
        <div className="space-y-2.5">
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
                onClick={() => {
                  onChangeGestureSettings({
                    ...gestureSettings,
                    headsetPauseOnDisconnect: opt.val,
                  });
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[50px] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 border transition-colors text-start text-sm font-semibold ${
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
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'folder_filter'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.folderFilterModal.title}
        subtitle={t.settings.folderFilterModal.subtitle}
        maxWidthClass="md:max-w-md"
      >
        <div data-testid="folder-filter-modal" className="space-y-4">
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
            className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-start transition-colors ${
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
              <div className="mada-elevated rounded-2xl p-5 text-center">
                <p className="text-xs text-[var(--mada-muted)]">
                  {t.settings.folderFilterModal.noFolders}
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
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
                        <p dir="ltr" className="text-[11px] text-[var(--mada-muted)] truncate text-start">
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

          <button
            type="button"
            onClick={() => onSetActiveSheet(null)}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
          >
            {t.settings.folderFilterModal.done}
          </button>
        </div>
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'theme'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.themeLabel}
        maxWidthClass="md:max-w-sm"
      >
        <div className="space-y-2">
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
                onClick={() => {
                  onChangeTheme(opt.id);
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[54px] px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 border transition-colors text-start ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15'
                    : 'mada-elevated hover:border-emerald-500/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-6 h-6 rounded-lg border border-slate-500/40 shrink-0"
                    style={{ backgroundColor: opt.swatch }}
                  />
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
      </MirvaSheet>

      <MirvaSheet
        open={activeSheet === 'language'}
        onClose={() => onSetActiveSheet(null)}
        title={t.settings.rows.languageLabel}
        maxWidthClass="md:max-w-sm"
      >
        <div className="space-y-2">
          {(['ar', 'en'] as AppLanguage[]).map((langOpt) => {
            const active = language === langOpt;
            return (
              <button
                key={langOpt}
                type="button"
                data-testid={`lang-btn-${langOpt}`}
                onClick={() => {
                  onChangeLanguage(langOpt);
                  onSetActiveSheet(null);
                }}
                className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center justify-between text-sm font-semibold border transition-colors ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                }`}
              >
                <span>{t.settings.languages[langOpt]}</span>
                {active && <Check className="w-4 h-4 text-emerald-500" />}
              </button>
            );
          })}
        </div>
      </MirvaSheet>

      <RecycleBinModal
        open={activeSheet === 'recycle_bin'}
        onClose={() => onSetActiveSheet(null)}
        language={language}
        items={trashItems}
        onRestoreItem={onRestoreTrashItem}
        onPermanentlyDeleteItem={onPermanentlyDeleteTrashItem}
        onEmptyTrash={onEmptyTrash}
      />

      <SmartDownloadModal
        open={activeSheet === 'download_center'}
        onClose={() => onSetActiveSheet(null)}
        language={language}
      />

      <JsonBackupModal
        open={activeSheet === 'backup'}
        onClose={() => onSetActiveSheet(null)}
        language={language}
        onExportBackup={onExportBackup}
        onImportBackupText={onImportBackupText}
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
});
