import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  FileCode2,
  Folder,
  FolderPlus,
  HardDrive,
  MapPin,
  Tag,
  Trash2,
} from 'lucide-react';
import { AppLanguage, MediaFolder } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, formatDuration } from '../utils/mediaLogic';
import { SelectionDetailsSummary } from '../utils/fileManager';
import { MirvaSheet } from './MirvaSheet';

interface RenameModalProps {
  open: boolean;
  isFolder: boolean;
  isAudio?: boolean;
  initialValue: string;
  language: AppLanguage;
  onClose: () => void;
  onConfirm: (nextName: string) => void;
}

export const RenameItemModal: React.FC<RenameModalProps> = ({
  open,
  isFolder,
  isAudio = false,
  initialValue,
  language,
  onClose,
  onConfirm,
}) => {
  const t = getTranslations(language);
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    onConfirm(value.trim());
    onClose();
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={
        isFolder
          ? t.fileManager.renameFolderTitle
          : isAudio
            ? t.fileManager.renameAudioTitle
            : t.fileManager.renameVideoTitle
      }
      maxWidthClass="md:max-w-md"
    >
      <form onSubmit={handleSubmit} data-testid="rename-modal-form" className="space-y-4">
        <input
          type="text"
          data-testid="rename-input"
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t.fileManager.renamePlaceholder}
          className="w-full min-h-[48px] px-3.5 rounded-xl mada-elevated text-sm text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
        />

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl mada-elevated text-sm font-semibold text-[var(--mada-text)] transition-colors"
          >
            {t.fileManager.cancel}
          </button>
          <button
            type="submit"
            data-testid="rename-confirm-btn"
            disabled={!value.trim()}
            className="flex-1 min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
          >
            {t.fileManager.saveBtn}
          </button>
        </div>
      </form>
    </MirvaSheet>
  );
};

interface MoveToFolderModalProps {
  open: boolean;
  selectedCount: number;
  folders: MediaFolder[];
  excludeFolderPath?: string | null;
  language: AppLanguage;
  onClose: () => void;
  onMoveToFolder: (folderName: string, folderPath?: string) => void;
}

export const MoveToFolderModal: React.FC<MoveToFolderModalProps> = ({
  open,
  selectedCount,
  folders,
  excludeFolderPath,
  language,
  onClose,
  onMoveToFolder,
}) => {
  const t = getTranslations(language);
  const [newFolderName, setNewFolderName] = useState('');

  useEffect(() => {
    if (open) setNewFolderName('');
  }, [open]);

  const availableFolders = folders.filter((f) => f.folderPath !== excludeFolderPath);

  const handleCreateAndMove = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) return;
    onMoveToFolder(cleaned, `/${cleaned}`);
    onClose();
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.fileManager.moveTitle}
      subtitle={t.fileManager.moveSubtitle(selectedCount)}
      maxWidthClass="md:max-w-md"
    >
      <div data-testid="move-folder-modal" className="space-y-5">
        {availableFolders.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--mada-muted)]">
              {t.fileManager.existingFolders}
            </p>
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {availableFolders.map((folder) => (
                <button
                  key={folder.folderPath}
                  type="button"
                  data-testid={`move-target-folder-${folder.folderName}`}
                  onClick={() => {
                    onMoveToFolder(folder.folderName, folder.folderPath);
                    onClose();
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex items-center justify-between gap-3 text-start transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Folder className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {folder.folderName}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--mada-muted)] shrink-0">
                    {t.video.videosCount(folder.videoCount)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleCreateAndMove} className="space-y-2.5 pt-2 border-t border-[var(--mada-border)]">
          <label
            htmlFor="mada-new-folder-name"
            className="block text-xs font-semibold text-[var(--mada-muted)]"
          >
            {t.fileManager.newFolderLabel}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="mada-new-folder-name"
              data-testid="move-new-folder-input"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder={t.fileManager.newFolderPlaceholder}
              className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl mada-elevated text-sm text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              data-testid="move-create-folder-btn"
              disabled={!newFolderName.trim()}
              className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <FolderPlus className="w-4 h-4" />
              <span>{t.fileManager.createAndMove}</span>
            </button>
          </div>
        </form>
      </div>
    </MirvaSheet>
  );
};

interface DeleteConfirmModalProps {
  open: boolean;
  selectedCount: number;
  isFolders: boolean;
  isAudio?: boolean;
  language: AppLanguage;
  onClose: () => void;
  onConfirmDelete: () => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  open,
  selectedCount,
  isFolders,
  isAudio = false,
  language,
  onClose,
  onConfirmDelete,
}) => {
  const t = getTranslations(language);

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.fileManager.deleteConfirmTitle}
      maxWidthClass="max-w-sm"
      centered
    >
      <div data-testid="delete-confirm-modal" className="space-y-5">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </span>
          <p className="text-sm text-[var(--mada-text)] leading-relaxed pt-1">
            {t.fileManager.deleteConfirmBody(selectedCount, isFolders, isAudio)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="delete-cancel-btn"
            onClick={onClose}
            className="flex-1 min-h-[46px] rounded-xl mada-elevated text-sm font-semibold text-[var(--mada-text)] transition-colors"
          >
            {t.fileManager.cancel}
          </button>
          <button
            type="button"
            data-testid="delete-confirm-btn"
            onClick={() => {
              onConfirmDelete();
              onClose();
            }}
            className="flex-1 min-h-[46px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.98] text-white text-sm font-bold transition-all"
          >
            {isAudio
              ? t.fileManager.confirmDeleteBtn
              : language === 'ar'
                ? 'نقل إلى السلة'
                : 'Move to Bin'}
          </button>
        </div>
      </div>
    </MirvaSheet>
  );
};

interface ItemDetailsModalProps {
  open: boolean;
  details: SelectionDetailsSummary | null;
  language: AppLanguage;
  onClose: () => void;
}

export const ItemDetailsModal: React.FC<ItemDetailsModalProps> = ({
  open,
  details,
  language,
  onClose,
}) => {
  const t = getTranslations(language);
  if (!details) return null;

  const formattedDate =
    details.latestDateAdded > 0
      ? new Date(details.latestDateAdded * 1000).toLocaleString(
          language === 'ar' ? 'ar-EG' : 'en-US',
          { dateStyle: 'medium', timeStyle: 'short' }
        )
      : '—';

  const rows = [
    {
      icon: <Tag className="w-4 h-4 text-emerald-500" />,
      label: t.fileManager.detailName,
      value: details.title,
      ltr: false,
    },
    {
      icon: <MapPin className="w-4 h-4 text-emerald-500" />,
      label: t.fileManager.detailPath,
      value: details.folderPaths.join(' , ') || '/',
      ltr: true,
    },
    {
      icon: <FileCode2 className="w-4 h-4 text-emerald-500" />,
      label: t.fileManager.detailType,
      value: details.codecs.join(' / ') || 'VIDEO',
      ltr: true,
    },
    {
      icon: <Clock className="w-4 h-4 text-emerald-500" />,
      label: t.fileManager.detailDuration,
      value: formatDuration(details.totalDurationMs),
      ltr: true,
    },
    {
      icon: <HardDrive className="w-4 h-4 text-emerald-500" />,
      label: t.fileManager.detailSize,
      value: formatBytes(details.totalSizeBytes, language),
      ltr: false,
    },
    {
      icon: <Calendar className="w-4 h-4 text-emerald-500" />,
      label: t.fileManager.detailDate,
      value: formattedDate,
      ltr: false,
    },
  ];

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.fileManager.detailsTitle}
      maxWidthClass="md:max-w-md"
    >
      <div data-testid="details-modal" className="space-y-2.5">
        {details.itemCount > 1 && (
          <div className="mada-elevated rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-[var(--mada-muted)] font-semibold">
              {t.fileManager.detailItemsCount}
            </span>
            <span className="font-mono-num font-bold text-emerald-500">
              {details.itemCount}
            </span>
          </div>
        )}
        {rows.map((row, i) => (
          <div
            key={i}
            className="mada-elevated rounded-xl px-3.5 py-3 flex items-start justify-between gap-3"
          >
            <div className="flex items-center gap-2 shrink-0 text-[var(--mada-muted)]">
              {row.icon}
              <span className="text-xs font-semibold">{row.label}</span>
            </div>
            <span
              dir={row.ltr ? 'ltr' : undefined}
              className="text-xs font-medium text-[var(--mada-text)] text-end break-all"
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </MirvaSheet>
  );
};
