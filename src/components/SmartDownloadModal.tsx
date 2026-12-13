import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { AppLanguage } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes } from '../utils/mediaLogic';
import {
  APP_CURRENT_VERSION,
  MADA_PUBLIC_URL,
  MadaUpdateInfo,
  checkForMadaUpdate,
} from '../utils/appUpdater';
import {
  MADA_APK_RELEASE_URL,
  MADA_PACKAGE_ID,
  MIRVA_ECOSYSTEM_URL,
  detectDevicePlatform,
} from '../utils/settingsBackup';
import {
  ApkDownloadProgressEvent,
  downloadAndInstallNativeApk,
  subscribeApkDownloadProgress,
} from '../native/mediaScanner';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SmartDownloadModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  updateInfo?: MadaUpdateInfo | null;
  onCheckForUpdate?: () => Promise<MadaUpdateInfo>;
}

export const SmartDownloadModal: React.FC<SmartDownloadModalProps> = ({
  open,
  onClose,
  language,
  updateInfo: externalUpdateInfo,
  onCheckForUpdate,
}) => {
  const t = getTranslations(language);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] = useState<string | null>(null);
  const [localUpdateInfo, setLocalUpdateInfo] = useState<MadaUpdateInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgressEvent | null>(null);
  const [isDownloadingApk, setIsDownloadingApk] = useState(false);
  const [installNotice, setInstallNotice] = useState<{ kind: 'info' | 'warn'; msg: string } | null>(
    null
  );
  const [showPwaGuide, setShowPwaGuide] = useState(false);

  const activeUpdate = localUpdateInfo ?? externalUpdateInfo ?? null;
  const isNativeApk = Capacitor.isNativePlatform();

  useEffect(() => {
    if (!open || !isNativeApk) return;
    return subscribeApkDownloadProgress((evt) => {
      setDownloadProgress(evt);
    });
  }, [open, isNativeApk]);

  if (!open) return null;

  const platform = detectDevicePlatform();
  const PlatformIcon = platform === 'Desktop' ? Laptop : Smartphone;

  const handleInstallPwa = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowPwaGuide((v) => !v);
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setUpdateResult(null);
    setInstallNotice(null);
    try {
      if (isNativeApk) {
        const res = onCheckForUpdate ? await onCheckForUpdate() : await checkForMadaUpdate();
        setLocalUpdateInfo(res);
        return;
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => undefined);
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
      setUpdateResult(t.settings.downloadCenter.upToDateMessage);
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleDownloadAndInstallApk = async () => {
    const apkUrl = activeUpdate?.apkDownloadUrl;
    if (!apkUrl || isDownloadingApk) return;
    setIsDownloadingApk(true);
    setInstallNotice(null);
    setDownloadProgress({ progress: 0, downloadedBytes: 0, totalBytes: 0 });
    try {
      const res = await downloadAndInstallNativeApk(apkUrl, activeUpdate.latestVersion);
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

  const modalNode = (
    <div
      data-testid="smart-download-modal"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] mada-sheet-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.settings.downloadCenter.title}
    >
      <div
        className="relative z-[110] w-full md:max-w-lg mada-card rounded-3xl shadow-2xl overflow-hidden max-h-[86dvh] flex flex-col mada-dialog-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header with Immutable App Icon */}
        <div className="px-5 py-4 border-b border-[var(--mada-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-white/10 shadow-md">
              <img
                src="/icon-512.png"
                alt="MADA"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-base md:text-lg font-bold text-[var(--mada-text)] truncate">
                {t.settings.downloadCenter.title}
              </h2>
              <p className="text-xs text-[var(--mada-muted)] truncate">
                {t.settings.downloadCenter.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="btn-close-download-center"
            onClick={onClose}
            aria-label={t.importModal.close}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center mada-elevated hover:border-emerald-500/40 text-[var(--mada-muted)] hover:text-[var(--mada-text)] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto mada-scroll-container space-y-4">
          {isNativeApk ? (
            <>
              {/* 1. Native Android APK Status Card */}
              <div
                data-testid="native-apk-status-card"
                className="mada-elevated rounded-2xl p-4 space-y-3 border border-emerald-500/25"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-[11px] font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t.settings.downloadCenter.nativeBadge}</span>
                  </span>
                  <span className="font-mono-num text-xs font-bold text-emerald-500">
                    v{APP_CURRENT_VERSION}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-black/15 dark:bg-white/[0.04] px-3 py-2 flex items-center gap-2 min-w-0">
                    <Package className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--mada-muted)]">
                        {t.settings.downloadCenter.nativePackageLabel}
                      </p>
                      <p className="font-mono-num font-semibold text-[var(--mada-text)] truncate" dir="ltr">
                        {MADA_PACKAGE_ID}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/15 dark:bg-white/[0.04] px-3 py-2 flex items-center gap-2 min-w-0">
                    <Cpu className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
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

              {/* 2. Smart Ahmed313paper/project Update Card & Native In-App Downloader */}
              <div className="space-y-2.5">
                {activeUpdate?.hasUpdate ? (
                  <div
                    role="status"
                    data-testid="native-update-available"
                    className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-emerald-400">
                        {t.settings.downloadCenter.nativeUpdateAvailableTitle(
                          `v${activeUpdate.latestVersion}`
                        )}
                      </p>
                      <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-400 font-mono-num text-[11px] font-bold">
                        v{activeUpdate.latestVersion}
                      </span>
                    </div>
                    {activeUpdate.releaseNotes && (
                      <p className="text-xs text-[var(--mada-muted)] leading-relaxed whitespace-pre-line line-clamp-4">
                        {activeUpdate.releaseNotes}
                      </p>
                    )}

                    {isDownloadingApk && downloadProgress && (
                      <div className="space-y-1.5">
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

                    {activeUpdate.apkDownloadUrl ? (
                      <button
                        type="button"
                        disabled={isDownloadingApk}
                        data-testid="btn-download-new-apk"
                        onClick={handleDownloadAndInstallApk}
                        className="w-full min-h-[46px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>
                          {isDownloadingApk && downloadProgress
                            ? t.settings.downloadCenter.downloadingApk(downloadProgress.progress)
                            : t.settings.downloadCenter.installUpdateNowBtn(
                                activeUpdate.latestVersion
                              )}
                        </span>
                      </button>
                    ) : (
                      <a
                        href={activeUpdate.releaseHtmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full min-h-[46px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>
                          {t.settings.downloadCenter.installUpdateNowBtn(
                            activeUpdate.latestVersion
                          )}
                        </span>
                      </a>
                    )}
                  </div>
                ) : activeUpdate && !activeUpdate.error ? (
                  <div
                    role="status"
                    data-testid="native-update-up-to-date"
                    className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2.5 text-xs font-semibold text-emerald-500"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{t.settings.downloadCenter.nativeUpToDateMessage}</span>
                  </div>
                ) : null}

                {activeUpdate?.error && (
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
                  data-testid="btn-center-check-updates"
                  disabled={checkingUpdates || isDownloadingApk}
                  onClick={handleCheckUpdates}
                  className="w-full min-h-[46px] px-4 rounded-2xl mada-elevated hover:border-emerald-500/45 disabled:opacity-60 text-[var(--mada-text)] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 text-emerald-500 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  <span>
                    {checkingUpdates
                      ? t.settings.downloadCenter.checkingUpdates
                      : t.settings.downloadCenter.checkUpdatesBtn}
                  </span>
                </button>
              </div>

              {/* 3. Quick Links Card */}
              <div className="mada-elevated rounded-2xl p-4 space-y-2.5">
                <p className="text-xs font-bold text-[var(--mada-text)]">
                  {t.settings.downloadCenter.quickLinksTitle}
                </p>
                <a
                  href={MADA_PUBLIC_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--mada-border)] hover:border-emerald-500/45 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--mada-text)] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Globe className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">{t.settings.downloadCenter.officialWebLink}</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--mada-muted)] shrink-0" />
                </a>
                <a
                  href={MIRVA_ECOSYSTEM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--mada-border)] hover:border-emerald-500/45 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--mada-text)] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">{t.settings.downloadCenter.mirvaPortalLink}</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--mada-muted)] shrink-0" />
                </a>
              </div>
            </>
          ) : (
            <>
              {/* Web / PWA / PWABuilder Experience (Preserved) */}
              <div className="mada-elevated rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <PlatformIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-xs md:text-sm font-semibold text-[var(--mada-text)] truncate">
                    {t.settings.downloadCenter.currentDeviceLabel}:{' '}
                    <span className="text-emerald-500">
                      {t.settings.downloadCenter.platforms[platform]}
                    </span>
                  </span>
                </div>
                <span className="font-mono-num text-xs font-bold text-[var(--mada-muted)] shrink-0">
                  v{APP_CURRENT_VERSION}
                </span>
              </div>

              <div className="space-y-2.5">
                <a
                  href={activeUpdate?.apkDownloadUrl || MADA_APK_RELEASE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="btn-download-apk"
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-950/30 transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{t.settings.downloadCenter.downloadApkBtn}</span>
                </a>

                {isInstalled ? (
                  <div className="w-full min-h-[46px] px-4 rounded-2xl mada-elevated flex items-center justify-center gap-2 text-xs font-semibold text-emerald-500">
                    <Check className="w-4 h-4" />
                    <span>{t.settings.downloadCenter.installedPwaLabel}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-install-pwa"
                    onClick={handleInstallPwa}
                    className="w-full min-h-[46px] px-4 rounded-2xl mada-elevated hover:border-emerald-500/45 text-[var(--mada-text)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Smartphone className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{t.settings.downloadCenter.installPwaBtn}</span>
                  </button>
                )}

                {showPwaGuide && !isInstalled && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-[var(--mada-text)] space-y-1 leading-relaxed">
                    <p className="font-bold text-emerald-500">
                      {t.settings.downloadCenter.iosHintTitle}
                    </p>
                    <p>
                      {isIOS
                        ? t.settings.downloadCenter.iosHintBody
                        : t.settings.downloadCenter.desktopHintBody}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="btn-center-check-updates"
                  disabled={checkingUpdates}
                  onClick={handleCheckUpdates}
                  className="w-full min-h-[44px] px-4 rounded-2xl border border-[var(--mada-border)] hover:border-emerald-500/40 text-xs font-semibold text-[var(--mada-muted)] hover:text-[var(--mada-text)] flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  <span>
                    {checkingUpdates
                      ? t.settings.downloadCenter.checkingUpdates
                      : t.settings.downloadCenter.checkUpdatesBtn}
                  </span>
                </button>

                {updateResult && (
                  <div
                    role="status"
                    className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-500 pt-0.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{updateResult}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {/* What's New in This Release Card */}
          <div className="mada-elevated rounded-2xl p-4 space-y-3">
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
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }

  return modalNode;
};
