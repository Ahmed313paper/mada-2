import React, { useEffect, useState } from 'react';
import { Clock, Film, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import { AppLanguage } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, formatDuration } from '../utils/mediaLogic';
import {
  TrashedMediaItem,
  computeTrashStats,
  formatTrashRemainingTime,
} from '../utils/trashStorage';
import { MirvaSheet } from './MirvaSheet';

export interface RecycleBinViewProps {
  language: AppLanguage;
  items: TrashedMediaItem[];
  onRestoreItem: (entry: TrashedMediaItem) => Promise<void> | void;
  onPermanentlyDeleteItem: (entry: TrashedMediaItem) => Promise<void> | void;
  onEmptyTrash: () => Promise<void> | void;
  /** True when rendered inside a full Settings sub-page (removes inner max-h clipping) */
  fullPage?: boolean;
}

const TrashItemThumb: React.FC<{ entry: TrashedMediaItem }> = React.memo(({ entry }) => {
  const [imgError, setImgError] = useState(false);
  const src = entry.thumbnail || entry.originalItem.thumbnailUri;

  return (
    <div className="relative w-24 h-16 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-emerald-950 via-zinc-900 to-zinc-950 border border-white/10 flex items-center justify-center">
      {src && !imgError ? (
        <img
          src={src}
          alt={entry.title}
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <Film className="w-5 h-5 text-[#10B981]/55" />
      )}
      {entry.duration > 0 && (
        <span className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono-num text-white leading-none">
          {formatDuration(entry.duration)}
        </span>
      )}
    </div>
  );
});

export const RecycleBinView: React.FC<RecycleBinViewProps> = React.memo(
  ({
    language,
    items,
    onRestoreItem,
    onPermanentlyDeleteItem,
    onEmptyTrash,
    fullPage = false,
  }) => {
    const t = getTranslations(language);
    const [now, setNow] = useState(() => Date.now());
    const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);

    useEffect(() => {
      setNow(Date.now());
      const timer = window.setInterval(() => setNow(Date.now()), 30_000);
      return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
      if (items.length === 0) {
        setConfirmEmptyOpen(false);
      }
    }, [items.length]);

    const stats = computeTrashStats(items);

    return (
      <div data-testid="recycle-bin-modal" className="space-y-4">
        {/* 24-Hour Auto-Purge Notice Banner */}
        <div className="mada-card rounded-2xl p-4 flex items-start gap-3 border border-amber-500/25 bg-amber-500/[0.05]">
          <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-xs sm:text-sm font-semibold text-[var(--mada-text)] leading-relaxed">
              {t.trash.retentionNote}
            </p>
            <p className="text-[11px] font-medium text-[var(--mada-muted)] tabular-nums">
              {stats.count > 0
                ? t.settings.values.recycleBinSummary(
                    stats.count,
                    formatBytes(stats.totalBytes, language)
                  )
                : t.settings.values.recycleBinEmpty}
            </p>
          </div>
        </div>

        {/* Full-Width Top Empty Trash Action */}
        {items.length > 0 && (
          <div className="space-y-2.5">
            {!confirmEmptyOpen ? (
              <button
                type="button"
                data-testid="btn-empty-trash-now"
                disabled={busyId !== null}
                onClick={() => setConfirmEmptyOpen(true)}
                className="w-full min-h-[46px] px-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 text-rose-400 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{t.trash.emptyTrashNowBtn}</span>
              </button>
            ) : (
              <div
                data-testid="empty-trash-confirm-box"
                className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 space-y-3 mada-dialog-enter"
              >
                <p className="text-xs sm:text-sm font-medium text-[var(--mada-text)] leading-relaxed">
                  {t.trash.emptyTrashConfirmPrompt}
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="btn-confirm-empty-trash"
                    disabled={busyId !== null}
                    onClick={async () => {
                      setBusyId('__empty__');
                      try {
                        await onEmptyTrash();
                        setConfirmEmptyOpen(false);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-colors"
                  >
                    {t.player.confirmYes}
                  </button>
                  <button
                    type="button"
                    data-testid="btn-cancel-empty-trash"
                    onClick={() => setConfirmEmptyOpen(false)}
                    className="flex-1 min-h-[44px] px-4 rounded-xl mada-elevated text-[var(--mada-text)] text-xs sm:text-sm font-semibold transition-colors"
                  >
                    {t.player.confirmNo}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Trashed Videos List */}
        {items.length === 0 ? (
          <div
            data-testid="recycle-bin-empty-state"
            className="mada-card rounded-3xl p-8 text-center space-y-3"
          >
            <div className="w-14 h-14 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981] flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <p className="text-sm font-bold text-[var(--mada-text)]">
                {t.trash.emptyStateTitle}
              </p>
              <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
                {t.trash.emptyStateDesc}
              </p>
            </div>
          </div>
        ) : (
          <div
            className={
              fullPage
                ? 'space-y-3'
                : 'space-y-2.5 max-h-[56vh] overflow-y-auto mada-scroll-container'
            }
          >
            {items.map((entry) => {
              const isRowBusy = busyId === entry.id || busyId === '__empty__';
              return (
                <div
                  key={entry.id}
                  data-testid={`trash-item-${entry.id}`}
                  className="mada-list-item mada-card rounded-2xl p-3.5 space-y-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TrashItemThumb entry={entry} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs sm:text-sm font-bold text-[var(--mada-text)] line-clamp-2 leading-snug">
                        {entry.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--mada-muted)]">
                        <span className="truncate max-w-[160px]">
                          {entry.originalItem.folderName}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span className="font-mono-num">
                          {formatBytes(entry.size, language)}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-semibold tabular-nums">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{formatTrashRemainingTime(entry.expiresAt, language, now)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      data-testid={`btn-restore-trash-${entry.id}`}
                      disabled={isRowBusy}
                      onClick={async () => {
                        setBusyId(entry.id);
                        try {
                          await onRestoreItem(entry);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#048A55] hover:bg-[#059669] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.trash.restoreBtn}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`btn-perm-delete-trash-${entry.id}`}
                      disabled={isRowBusy}
                      onClick={async () => {
                        setBusyId(entry.id);
                        try {
                          await onPermanentlyDeleteItem(entry);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 text-rose-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.trash.deletePermanentlyBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);

interface RecycleBinModalProps extends RecycleBinViewProps {
  open: boolean;
  onClose: () => void;
}

export const RecycleBinModal: React.FC<RecycleBinModalProps> = ({
  open,
  onClose,
  language,
  items,
  onRestoreItem,
  onPermanentlyDeleteItem,
  onEmptyTrash,
}) => {
  const t = getTranslations(language);

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.trash.title}
      subtitle={t.trash.retentionNote}
      maxWidthClass="max-w-lg"
      centered
    >
      <RecycleBinView
        language={language}
        items={items}
        onRestoreItem={onRestoreItem}
        onPermanentlyDeleteItem={onPermanentlyDeleteItem}
        onEmptyTrash={onEmptyTrash}
      />
    </MirvaSheet>
  );
};
