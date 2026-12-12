import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Film,
  ListPlus,
  ListVideo,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AppLanguage, MediaItem, VideoPlaylist } from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatDuration } from '../utils/mediaLogic';
import { resolvePlaylistVideos } from '../utils/libraryFilters';
import { MirvaSheet } from './MirvaSheet';

interface AddToPlaylistModalProps {
  open: boolean;
  selectedVideoIds: string[];
  playlists: VideoPlaylist[];
  language: AppLanguage;
  onClose: () => void;
  onAddToExisting: (playlistId: string, videoIds: string[]) => void;
  onCreateAndAdd: (playlistName: string, videoIds: string[]) => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  open,
  selectedVideoIds,
  playlists,
  language,
  onClose,
  onAddToExisting,
  onCreateAndAdd,
}) => {
  const t = getTranslations(language);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (open) setNewName('');
  }, [open]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned || selectedVideoIds.length === 0) return;
    onCreateAndAdd(cleaned, selectedVideoIds);
    onClose();
  };

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={t.playlists.addModalTitle}
      subtitle={t.playlists.addModalSubtitle(selectedVideoIds.length)}
      maxWidthClass="md:max-w-md"
    >
      <div data-testid="add-to-playlist-modal" className="space-y-5">
        {playlists.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--mada-muted)]">
              {t.playlists.existingPlaylists}
            </p>
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  data-testid={`pick-playlist-${pl.name}`}
                  onClick={() => {
                    onAddToExisting(pl.id, selectedVideoIds);
                    onClose();
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex items-center justify-between gap-3 text-start transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ListVideo className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-sm font-semibold text-[var(--mada-text)] truncate">
                      {pl.name}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--mada-muted)] shrink-0">
                    {t.playlists.itemsCount(pl.videoIds.length)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={handleCreate}
          className="space-y-2.5 pt-2 border-t border-[var(--mada-border)]"
        >
          <label
            htmlFor="mada-new-playlist-name"
            className="block text-xs font-semibold text-[var(--mada-muted)]"
          >
            {t.playlists.newPlaylistLabel}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="mada-new-playlist-name"
              data-testid="new-playlist-input"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.playlists.newPlaylistPlaceholder}
              className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl mada-elevated text-sm text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              data-testid="create-playlist-submit-btn"
              disabled={!newName.trim() || selectedVideoIds.length === 0}
              className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <ListPlus className="w-4 h-4" />
              <span>{t.playlists.createAndAdd}</span>
            </button>
          </div>
        </form>
      </div>
    </MirvaSheet>
  );
};

interface PlaylistsManagerModalProps {
  open: boolean;
  playlists: VideoPlaylist[];
  allMediaItems: MediaItem[];
  language: AppLanguage;
  selectedPlaylistId?: string | null;
  onSelectPlaylistId?: (playlistId: string | null) => void;
  onClose: () => void;
  onCreatePlaylist: (name: string) => void;
  onRenamePlaylist: (playlistId: string, newName: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onReorderVideo: (playlistId: string, fromIndex: number, toIndex: number) => void;
  onRemoveVideo: (playlistId: string, videoId: string) => void;
  onPlayPlaylist: (playlist: VideoPlaylist, startIndex: number) => void;
}

export const PlaylistsManagerModal: React.FC<PlaylistsManagerModalProps> = ({
  open,
  playlists,
  allMediaItems,
  language,
  selectedPlaylistId: controlledSelectedPlaylistId,
  onSelectPlaylistId,
  onClose,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onReorderVideo,
  onRemoveVideo,
  onPlayPlaylist,
}) => {
  const t = getTranslations(language);
  const [uncontrolledPlaylistId, setUncontrolledPlaylistId] = useState<string | null>(null);
  const selectedPlaylistId =
    controlledSelectedPlaylistId !== undefined
      ? controlledSelectedPlaylistId
      : uncontrolledPlaylistId;
  const setSelectedPlaylistId = (nextId: string | null) => {
    if (onSelectPlaylistId) {
      onSelectPlaylistId(nextId);
    } else {
      setUncontrolledPlaylistId(nextId);
    }
  };
  const [creatingName, setCreatingName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setRenamingId(null);
      setConfirmDeleteId(null);
      setCreatingName('');
    }
  }, [open]);

  const activePlaylist = selectedPlaylistId
    ? playlists.find((p) => p.id === selectedPlaylistId) || null
    : null;

  const ChevronIcon = language === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <MirvaSheet
      open={open}
      onClose={onClose}
      title={activePlaylist ? activePlaylist.name : t.playlists.managerTitle}
      subtitle={activePlaylist ? undefined : t.playlists.managerSubtitle}
      maxWidthClass="md:max-w-lg"
    >
      <div data-testid="playlists-manager-modal" className="space-y-4">
        {activePlaylist ? (
          (() => {
            const videos = resolvePlaylistVideos(activePlaylist, allMediaItems);
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylistId(null)}
                    className="min-h-[40px] px-3 rounded-xl mada-elevated hover:border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <span>{t.fileManager.cancel}</span>
                  </button>

                  {videos.length > 0 && (
                    <button
                      type="button"
                      data-testid="btn-play-playlist-all"
                      onClick={() => {
                        onClose();
                        onPlayPlaylist(activePlaylist, 0);
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 transition-colors"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>{t.playlists.playSequential}</span>
                    </button>
                  )}
                </div>

                {videos.length === 0 ? (
                  <div className="mada-elevated rounded-2xl p-6 text-center">
                    <p className="text-xs text-[var(--mada-muted)]">{t.video.noVideosInFolder}</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {videos.map((vid, idx) => (
                      <div
                        key={vid.id}
                        data-testid={`playlist-item-${vid.id}`}
                        className="mada-elevated rounded-xl p-2.5 flex items-center gap-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlayPlaylist(activePlaylist, idx);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-start"
                        >
                          <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-500 text-xs font-bold font-mono-num flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[var(--mada-text)] truncate">
                              {vid.title}
                            </p>
                            <p className="text-[11px] text-[var(--mada-muted)] font-mono-num">
                              {formatDuration(vid.durationMs)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            aria-label={t.playlists.moveUp}
                            data-testid={`playlist-move-up-${idx}`}
                            onClick={() => onReorderVideo(activePlaylist.id, idx, idx - 1)}
                            className="w-9 h-9 rounded-lg mada-card flex items-center justify-center text-[var(--mada-muted)] hover:text-emerald-500 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === videos.length - 1}
                            aria-label={t.playlists.moveDown}
                            data-testid={`playlist-move-down-${idx}`}
                            onClick={() => onReorderVideo(activePlaylist.id, idx, idx + 1)}
                            className="w-9 h-9 rounded-lg mada-card flex items-center justify-center text-[var(--mada-muted)] hover:text-emerald-500 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={t.playlists.removeFromPlaylist}
                            data-testid={`playlist-remove-${idx}`}
                            onClick={() => onRemoveVideo(activePlaylist.id, vid.id)}
                            className="w-9 h-9 rounded-lg mada-card flex items-center justify-center text-rose-400 hover:bg-rose-500/15"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = creatingName.trim();
                if (!cleaned) return;
                onCreatePlaylist(cleaned);
                setCreatingName('');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                data-testid="manager-new-playlist-input"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={creatingName}
                onChange={(e) => setCreatingName(e.target.value)}
                placeholder={t.playlists.newPlaylistPlaceholder}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl mada-elevated text-sm text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={!creatingName.trim()}
                className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t.playlists.createEmptyBtn.replace(/^\+\s*/, '')}</span>
              </button>
            </form>

            {playlists.length === 0 ? (
              <div className="mada-elevated rounded-2xl p-6 text-center space-y-2">
                <Film className="w-7 h-7 text-emerald-500/70 mx-auto" />
                <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
                  {t.playlists.emptyPlaylists}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {playlists.map((pl) => {
                  const resolvedCount = resolvePlaylistVideos(pl, allMediaItems).length;
                  const isRenaming = renamingId === pl.id;
                  const isConfirmingDelete = confirmDeleteId === pl.id;

                  return (
                    <div
                      key={pl.id}
                      data-testid={`playlist-row-${pl.name}`}
                      className="mada-elevated rounded-2xl p-3 space-y-2.5"
                    >
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameText.trim()) {
                              onRenamePlaylist(pl.id, renameText.trim());
                            }
                            setRenamingId(null);
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            autoFocus
                            autoComplete="off"
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl mada-card text-xs text-[var(--mada-text)] focus:outline-none focus:border-emerald-500"
                          />
                          <button
                            type="submit"
                            className="min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                          >
                            {t.fileManager.saveBtn}
                          </button>
                        </form>
                      ) : isConfirmingDelete ? (
                        <div className="space-y-2">
                          <p className="text-xs text-rose-400 font-medium">
                            {t.playlists.deletePlaylistConfirm}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="flex-1 min-h-[38px] rounded-xl mada-card text-xs font-semibold"
                            >
                              {t.fileManager.cancel}
                            </button>
                            <button
                              type="button"
                              data-testid={`confirm-delete-playlist-${pl.name}`}
                              onClick={() => {
                                onDeletePlaylist(pl.id);
                                setConfirmDeleteId(null);
                              }}
                              className="flex-1 min-h-[38px] rounded-xl bg-rose-600 text-white text-xs font-semibold"
                            >
                              {t.fileManager.confirmDeleteBtn}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPlaylistId(pl.id)}
                            className="flex-1 min-w-0 flex items-center gap-3 text-start"
                          >
                            <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                              <ListVideo className="w-5 h-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold text-[var(--mada-text)] truncate">
                                {pl.name}
                              </p>
                              <p className="text-xs text-[var(--mada-muted)]">
                                {t.playlists.itemsCount(resolvedCount)}
                              </p>
                            </div>
                            <ChevronIcon className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {resolvedCount > 0 && (
                              <button
                                type="button"
                                aria-label={t.playlists.playSequential}
                                data-testid={`quick-play-playlist-${pl.name}`}
                                onClick={() => {
                                  onClose();
                                  onPlayPlaylist(pl, 0);
                                }}
                                className="w-9 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center"
                              >
                                <Play className="w-4 h-4 fill-white" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={t.playlists.renamePlaylist}
                              onClick={() => {
                                setRenamingId(pl.id);
                                setRenameText(pl.name);
                              }}
                              className="w-9 h-9 rounded-xl mada-card flex items-center justify-center text-[var(--mada-muted)] hover:text-emerald-500"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={t.playlists.deletePlaylist}
                              onClick={() => setConfirmDeleteId(pl.id)}
                              className="w-9 h-9 rounded-xl mada-card flex items-center justify-center text-[var(--mada-muted)] hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </MirvaSheet>
  );
};
