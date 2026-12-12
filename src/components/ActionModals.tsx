import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  Link2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { AppLanguage, MediaItem, SortConfig, SortField } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { validateStreamUrl } from '../utils/mediaLogic';
import {
  importLocalMediaFiles,
  isNativeAndroidOrIOS,
  pickFolderWithFileSystemAccess,
} from '../native/mediaScanner';
import { MirvaSheet } from './MirvaSheet';

interface SortModalProps {
  open: boolean;
  onClose: () => void;
  sortConfig: SortConfig;
  language: AppLanguage;
  onChangeSort: (next: SortConfig) => void;
}

export const SortModal: React.FC<SortModalProps> = ({
  open,
  onClose,
  sortConfig,
  language,
  onChangeSort,
}) => {
  const t = getTranslations(language);
  const fields: SortField[] = ['name', 'size', 'duration', 'date'];

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.sortModal.title}
      maxWidthClass="md:max-w-md"
    >
      <div className="space-y-5">
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[var(--mada-muted)]">
            {t.sortModal.fieldLabel}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {fields.map((field) => {
              const active = sortConfig.field === field;
              return (
                <button
                  key={field}
                  type="button"
                  data-testid={`sort-field-${field}`}
                  onClick={() => onChangeSort({ ...sortConfig, field })}
                  className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold border transition-colors ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                      : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
                  }`}
                >
                  {t.sortModal.fields[field]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[var(--mada-muted)]">
            {t.sortModal.directionLabel}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="sort-dir-asc"
              onClick={() => onChangeSort({ ...sortConfig, direction: 'asc' })}
              className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold border flex items-center justify-center gap-2 transition-colors ${
                sortConfig.direction === 'asc'
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                  : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
              }`}
            >
              <ArrowUp className="w-4 h-4" />
              <span>{t.sortModal.asc}</span>
            </button>

            <button
              type="button"
              data-testid="sort-dir-desc"
              onClick={() => onChangeSort({ ...sortConfig, direction: 'desc' })}
              className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold border flex items-center justify-center gap-2 transition-colors ${
                sortConfig.direction === 'desc'
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                  : 'mada-elevated text-[var(--mada-text)] hover:border-emerald-500/40'
              }`}
            >
              <ArrowDown className="w-4 h-4" />
              <span>{t.sortModal.desc}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
        >
          {t.sortModal.apply}
        </button>
      </div>
    </MirvaSheet>
  );
};

interface StreamModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  onPlayStream: (item: MediaItem) => void;
}

export const StreamUrlModal: React.FC<StreamModalProps> = ({
  open,
  onClose,
  language,
  onPlayStream,
}) => {
  const t = getTranslations(language);
  const [urlValue, setUrlValue] = useState('');
  const [titleValue, setTitleValue] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateStreamUrl(urlValue);
    if (!check.valid || !check.normalizedUrl) {
      setErrorMsg(
        check.errorKey
          ? t.streamModal.errors[check.errorKey]
          : t.streamModal.errors.malformed
      );
      return;
    }

    const streamItem: MediaItem = {
      id: `stream-${Date.now()}`,
      title: titleValue.trim() || check.normalizedUrl,
      artist: 'Web Stream',
      album: 'Streams',
      folderName: 'Web Streams',
      folderPath: '/Streams',
      durationMs: 60000,
      sizeBytes: 0,
      dateAdded: Math.floor(Date.now() / 1000),
      uri: check.normalizedUrl,
      mimeType: 'video/mp4',
      kind: 'video',
      isStream: true,
      posterGradient: 'from-emerald-950 via-zinc-900 to-black',
    };

    setErrorMsg(null);
    setUrlValue('');
    setTitleValue('');
    onClose();
    onPlayStream(streamItem);
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.streamModal.title}
      subtitle={t.streamModal.subtitle}
      maxWidthClass="md:max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="mada-stream-url"
            className="block text-xs font-semibold text-[var(--mada-muted)]"
          >
            {t.streamModal.urlLabel}
          </label>
          <input
            id="mada-stream-url"
            type="text"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={urlValue}
            onChange={(e) => {
              setUrlValue(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={t.streamModal.urlPlaceholder}
            className="w-full min-h-[46px] px-3.5 rounded-xl mada-elevated text-sm text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="mada-stream-title"
            className="block text-xs font-semibold text-[var(--mada-muted)]"
          >
            {t.streamModal.titleLabel}
          </label>
          <input
            id="mada-stream-title"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={titleValue}
            onChange={(e) => setTitleValue(e.target.value)}
            placeholder={t.streamModal.titlePlaceholder}
            className="w-full min-h-[46px] px-3.5 rounded-xl mada-elevated text-sm text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
          />
        </div>

        {errorMsg && (
          <p className="text-xs font-medium text-rose-400" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl mada-elevated text-sm font-semibold text-[var(--mada-text)] transition-colors"
          >
            {t.streamModal.cancel}
          </button>
          <button
            type="submit"
            className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Link2 className="w-4 h-4" />
            <span>{t.streamModal.playNow}</span>
          </button>
        </div>
      </form>
    </MirvaSheet>
  );
};

interface ImportScanModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  onRescan: () => Promise<number>;
  onImportItems: (items: MediaItem[]) => void;
}

export const ImportScanModal: React.FC<ImportScanModalProps> = ({
  open,
  onClose,
  language,
  onRescan,
  onImportItems,
}) => {
  const t = getTranslations(language);
  const isNative = isNativeAndroidOrIOS();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStatusMessage(null);
      setBusy(false);
    }
  }, [open]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    setStatusMessage(t.importModal.scanning);
    try {
      const items = await importLocalMediaFiles(files);
      e.target.value = '';
      if (items.length > 0) {
        onImportItems(items);
        return;
      }
      setStatusMessage(t.importModal.scanSuccess(0));
    } finally {
      setBusy(false);
    }
  };

  const handleFolderPick = async () => {
    setBusy(true);
    try {
      const result = await pickFolderWithFileSystemAccess();
      if (!result.supported) {
        setStatusMessage(t.importModal.folderNotSupported);
        setBusy(false);
        folderInputRef.current?.click();
        return;
      }
      if (!result.cancelled && result.items.length > 0) {
        onImportItems(result.items);
        return;
      }
      if (!result.cancelled) {
        setStatusMessage(t.importModal.scanSuccess(0));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRescan = async () => {
    setBusy(true);
    setStatusMessage(t.importModal.scanning);
    const count = await onRescan();
    setStatusMessage(t.importModal.scanSuccess(count));
    setBusy(false);
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.importModal.title}
      subtitle={isNative ? t.importModal.subtitleNative : t.importModal.subtitleWeb}
      maxWidthClass="md:max-w-md"
    >
      <div className="space-y-3">
        <input
          ref={fileInputRef}
          data-testid="input-import-files"
          type="file"
          accept="video/*,audio/*"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={folderInputRef}
          type="file"
          accept="video/*,audio/*"
          multiple
          webkitdirectory=""
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={busy}
          onClick={handleRescan}
          className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          <span>{t.importModal.rescanDevice}</span>
        </button>

        <button
          type="button"
          data-testid="btn-pick-files"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[48px] px-4 rounded-xl mada-elevated hover:border-emerald-500/40 text-sm font-semibold text-[var(--mada-text)] flex items-center justify-center gap-2 transition-colors"
        >
          <Upload className="w-4 h-4 text-emerald-500" />
          <span>{t.importModal.pickFiles}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleFolderPick}
          className="w-full min-h-[48px] px-4 rounded-xl mada-elevated hover:border-emerald-500/40 text-sm font-semibold text-[var(--mada-text)] flex items-center justify-center gap-2 transition-colors"
        >
          <FolderOpen className="w-4 h-4 text-emerald-500" />
          <span>{t.importModal.pickFolder}</span>
        </button>

        {statusMessage && (
          <p className="text-xs text-center font-medium text-emerald-500 pt-1">
            {statusMessage}
          </p>
        )}
      </div>
    </MirvaSheet>
  );
};
