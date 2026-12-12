import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  Laptop,
  RefreshCw,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { AppLanguage } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { detectDevicePlatform, MADA_APK_RELEASE_URL } from '../utils/settingsBackup';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SmartDownloadModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
}

export const SmartDownloadModal: React.FC<SmartDownloadModalProps> = ({
  open,
  onClose,
  language,
}) => {
  const t = getTranslations(language);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateResult, setUpdateResult] = useState<string | null>(null);
  const [showPwaGuide, setShowPwaGuide] = useState(false);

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
    try {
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

  return (
    <div
      data-testid="smart-download-modal"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.settings.downloadCenter.title}
    >
      <div
        className="w-full md:max-w-lg mada-card rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-400/40" />
        </div>

        {/* Modal Header with Immutable App Icon */}
        <div className="px-5 py-4 border-b border-[var(--mada-border)] flex items-center justify-between gap-3">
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

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Device Detection Bar */}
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
              v1.0.0
            </span>
          </div>

          {/* Primary APK Download + PWA Install + Update Check */}
          <div className="space-y-2.5">
            <a
              href={MADA_APK_RELEASE_URL}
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
};
