import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  FileJson,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { AppLanguage } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { MADA_OFFICIAL_URL } from '../utils/settingsBackup';
import { MirvaSheet } from './MirvaSheet';

interface QrShareModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
}

export const QrShareModal: React.FC<QrShareModalProps> = ({ open, onClose, language }) => {
  const t = getTranslations(language);
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareUrl = (() => {
    if (Capacitor.isNativePlatform()) return MADA_OFFICIAL_URL;
    if (typeof window === 'undefined') return MADA_OFFICIAL_URL;
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return MADA_OFFICIAL_URL;
    }
    return MADA_OFFICIAL_URL;
  })();

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    QRCode.toString(shareUrl, {
      type: 'svg',
      margin: 2,
      width: 208,
      color: {
        dark: '#09090B',
        light: '#FFFFFF',
      },
    })
      .then((svg) => setSvgMarkup(svg))
      .catch(() => setSvgMarkup(''));
  }, [open, shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.settings.qrModal.title}
      subtitle={t.settings.qrModal.subtitle}
      maxWidthClass="max-w-sm"
      centered
    >
      <div data-testid="qr-share-modal" className="space-y-4 text-center">
        <div className="inline-flex p-3 rounded-2xl bg-white border border-slate-200 shadow-sm mx-auto">
          {svgMarkup ? (
            <div
              aria-label="MADA Share QR Code"
              className="w-48 h-48 [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: svgMarkup }}
            />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500">
              QR
            </div>
          )}
        </div>

        <p className="text-xs font-mono-num text-[var(--mada-muted)] break-all px-2" dir="ltr">
          {shareUrl}
        </p>

        <button
          type="button"
          data-testid="btn-copy-share-url"
          onClick={handleCopy}
          className="w-full min-h-[44px] px-4 rounded-2xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? t.settings.qrModal.copiedUrl : t.settings.qrModal.copyUrl}</span>
        </button>

        <p className="text-[11px] text-[var(--mada-muted)]">{t.settings.qrModal.scanHint}</p>
      </div>
    </MirvaSheet>
  );
};

interface JsonBackupModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  onExportBackup: () => void;
  onImportBackupText: (rawText: string) => boolean;
}

export const JsonBackupModal: React.FC<JsonBackupModalProps> = ({
  open,
  onClose,
  language,
  onExportBackup,
  onImportBackupText,
}) => {
  const t = getTranslations(language);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (open) setStatus(null);
  }, [open]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const ok = onImportBackupText(text);
      setStatus({
        ok,
        msg: ok ? t.settings.backupModal.importSuccess : t.settings.backupModal.importError,
      });
    } catch {
      setStatus({ ok: false, msg: t.settings.backupModal.importError });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.settings.backupModal.title}
      subtitle={t.settings.backupModal.subtitle}
      maxWidthClass="md:max-w-md"
    >
      <div data-testid="json-backup-modal" className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
        />

        <button
          type="button"
          data-testid="btn-export-backup-json"
          onClick={() => {
            onExportBackup();
            setStatus({ ok: true, msg: t.settings.backupModal.exportSuccess });
          }}
          className="w-full min-h-[48px] px-4 rounded-2xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>{t.settings.backupModal.exportBtn}</span>
        </button>

        <button
          type="button"
          data-testid="btn-import-backup-json"
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[48px] px-4 rounded-2xl mada-elevated hover:border-emerald-500/45 text-[var(--mada-text)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <Upload className="w-4 h-4 text-emerald-500" />
          <span>{t.settings.backupModal.importBtn}</span>
        </button>

        {status && (
          <div
            role="status"
            className={`rounded-2xl p-3 text-xs font-semibold flex items-center gap-2 ${
              status.ok
                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
            }`}
          >
            <FileJson className="w-4 h-4 shrink-0" />
            <span>{status.msg}</span>
          </div>
        )}
      </div>
    </MirvaSheet>
  );
};

interface AboutMadaModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
}

export const AboutMadaModal: React.FC<AboutMadaModalProps> = ({ open, onClose, language }) => {
  const t = getTranslations(language);

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.settings.aboutModal.title}
      subtitle={t.settings.aboutModal.subtitle}
      maxWidthClass="max-w-md"
      centered
    >
      <div data-testid="about-mada-modal" className="space-y-4">
        <div className="mada-elevated rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-white/10">
              <img src="/icon-512.png" alt="MADA" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0 space-y-0.5 text-xs">
              <p className="font-bold text-sm text-[var(--mada-text)]">{t.settings.heroTitle}</p>
              <p className="text-[var(--mada-muted)]">{t.settings.aboutModal.versionRow}</p>
              <p className="text-emerald-500 font-semibold">{t.settings.aboutModal.developerRow}</p>
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-white/10 bg-black">
            <img
              src="/assets/aistudio/1796995628303_37b11017.jpg"
              alt="MIRVA"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="mada-elevated rounded-2xl p-3.5 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span className="text-[var(--mada-text)] leading-relaxed">
              {t.settings.aboutModal.engineRow}
            </span>
          </div>

          <div className="mada-elevated rounded-2xl p-3.5 space-y-1">
            <p className="font-bold text-[var(--mada-text)]">
              {t.settings.aboutModal.formatsTipTitle}
            </p>
            <p className="text-[var(--mada-muted)] leading-relaxed">
              {t.settings.aboutModal.formatsTipDesc}
            </p>
          </div>

          <div className="mada-elevated rounded-2xl p-3.5 space-y-1">
            <p className="font-bold text-[var(--mada-text)]">
              {t.settings.aboutModal.streamTipTitle}
            </p>
            <p className="text-[var(--mada-muted)] leading-relaxed">
              {t.settings.aboutModal.streamTipDesc}
            </p>
          </div>
        </div>
      </div>
    </MirvaSheet>
  );
};
