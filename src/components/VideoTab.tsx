import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  Edit3,
  Folder,
  FolderInput,
  Info,
  Link2,
  ListPlus,
  ListVideo,
  MoreVertical,
  Pin,
  PinOff,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppLanguage,
  MediaFolder,
  MediaItem,
  PIN_ACCENT_COLORS,
  PinAccentColor,
  PinnedFolderMap,
  SortConfig,
  VideoPlaylist,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, sortVideos } from '../utils/mediaLogic';
import { computeSelectionDetails } from '../utils/fileManager';
import { isMediaItemNew } from '../utils/libraryFilters';
import {
  LONG_PRESS_MS,
  LONG_PRESS_POST_RELEASE_GAP_MS,
  LongPressGuardState,
  addItemToSelection,
  applyLongPressRelease,
  applyLongPressTrigger,
  createInitialLongPressGuard,
  shouldCancelLongPressOnMove,
  shouldIgnoreCardTap,
  shouldIgnoreContextMenu,
  shouldSwallowPointerRelease,
} from '../utils/longPressSelection';
import { MirvaSheet } from './MirvaSheet';
import {
  DeleteConfirmModal,
  ItemDetailsModal,
  MoveToFolderModal,
  RenameItemModal,
} from './FileManagerModals';
import { AddToPlaylistModal, PlaylistsManagerModal } from './PlaylistModals';
import { SmartRightScrollbar } from './SmartRightScrollbar';
import { VideoThumbnail } from './VideoThumbnail';

export interface VideoSelectionState {
  mode: 'folder' | 'video' | null;
  keys: string[];
}

export type VideoFileModalKind =
  | 'pin'
  | 'rename'
  | 'move'
  | 'delete'
  | 'details'
  | 'playlist_add'
  | 'playlists_manager'
  | null;

interface VideoTabProps {
  folders: MediaFolder[];
  allMediaItems: MediaItem[];
  pinnedMap: PinnedFolderMap;
  sortConfig: SortConfig;
  language: AppLanguage;
  showScrollbar: boolean;
  bottomPaddingClass: string;
  layoutKey?: string | number;
  selectedFolderPath: string | null;
  selection: VideoSelectionState;
  clipboardItems: MediaItem[];
  activeFileModal: VideoFileModalKind;
  lastWatchedByFolder: Record<string, string>;
  playlists: VideoPlaylist[];
  selectedPlaylistId?: string | null;
  onSelectPlaylistId?: (playlistId: string | null) => void;
  onSetActiveFileModal: (modal: VideoFileModalKind) => void;
  onChangeSelection: (next: VideoSelectionState) => void;
  onLongPressSelectionActivated?: (triggeredAt: number) => void;
  onSelectFolder: (folderPath: string | null) => void;
  onPinFolder: (folderPath: string, color: PinAccentColor | null) => void;
  onRenameFolder: (oldFolderPath: string, newName: string) => void;
  onRenameVideo: (itemId: string, newTitle: string) => void;
  onMoveItems: (itemIds: Set<string>, targetFolderName: string, targetFolderPath?: string) => void;
  onCopyItems: (items: MediaItem[]) => void;
  onPasteItems: (targetFolder: { folderName: string; folderPath: string } | null) => void;
  onClearClipboard: () => void;
  onDeleteItems: (itemIds: Set<string>) => void;
  onAddToExistingPlaylist: (playlistId: string, videoIds: string[]) => void;
  onCreatePlaylistAndAdd: (playlistName: string, videoIds: string[]) => void;
  onCreateEmptyPlaylist: (playlistName: string) => void;
  onRenamePlaylist: (playlistId: string, newName: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onReorderPlaylistVideo: (playlistId: string, fromIndex: number, toIndex: number) => void;
  onRemovePlaylistVideo: (playlistId: string, videoId: string) => void;
  onPlayPlaylist: (playlist: VideoPlaylist, startIndex: number) => void;
  onPlayVideo: (item: MediaItem) => void;
  onOpenImportModal: () => void;
  onOpenStreamModal: () => void;
}

export const VideoTab: React.FC<VideoTabProps> = React.memo(({
  folders,
  allMediaItems,
  pinnedMap,
  sortConfig,
  language,
  showScrollbar,
  bottomPaddingClass,
  layoutKey,
  selectedFolderPath,
  selection,
  clipboardItems,
  activeFileModal,
  lastWatchedByFolder,
  playlists,
  selectedPlaylistId,
  onSelectPlaylistId,
  onSetActiveFileModal,
  onChangeSelection,
  onLongPressSelectionActivated,
  onSelectFolder,
  onPinFolder,
  onRenameFolder,
  onRenameVideo,
  onMoveItems,
  onCopyItems,
  onPasteItems,
  onClearClipboard,
  onDeleteItems,
  onAddToExistingPlaylist,
  onCreatePlaylistAndAdd,
  onCreateEmptyPlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onReorderPlaylistVideo,
  onRemovePlaylistVideo,
  onPlayPlaylist,
  onPlayVideo,
  onOpenImportModal,
  onOpenStreamModal,
}) => {
  const t = getTranslations(language);
  const longPressTimerRef = useRef<number | null>(null);
  const releaseSuppressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<{ x: number; y: number; key: string } | null>(null);
  const longPressGuardRef = useRef<LongPressGuardState>(createInitialLongPressGuard());
  const triggeredKeyRef = useRef<string | null>(null);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (releaseSuppressTimerRef.current !== null) {
        window.clearTimeout(releaseSuppressTimerRef.current);
      }
    };
  }, []);

  const selectedFolder = selectedFolderPath
    ? folders.find((f) => f.folderPath === selectedFolderPath) || null
    : null;

  const isSelectionActive = selection.mode !== null && selection.keys.length > 0;
  const selectedKeySet = useMemo(() => new Set(selection.keys), [selection.keys]);

  const selectedItems = useMemo(() => {
    if (!isSelectionActive) return [] as MediaItem[];
    if (selection.mode === 'folder') {
      const out: MediaItem[] = [];
      for (const f of folders) {
        if (selectedKeySet.has(f.folderPath)) {
          out.push(...f.items);
        }
      }
      return out;
    }
    const out: MediaItem[] = [];
    for (const f of folders) {
      for (const item of f.items) {
        if (selectedKeySet.has(item.id)) {
          out.push(item);
        }
      }
    }
    return out;
  }, [folders, isSelectionActive, selection.mode, selectedKeySet]);

  const singleSelectedFolder = useMemo(() => {
    if (selection.mode !== 'folder' || selection.keys.length !== 1) return null;
    return folders.find((f) => f.folderPath === selection.keys[0]) || null;
  }, [folders, selection]);

  const singleSelectedVideo = useMemo(() => {
    if (selection.mode !== 'video' || selection.keys.length !== 1) return null;
    return selectedItems[0] || null;
  }, [selectedItems, selection]);

  const detailsSummary = useMemo(() => {
    if (!isSelectionActive) return null;
    return computeSelectionDetails(
      selectedItems,
      selection.mode === 'folder' ? selection.keys.length : 1
    );
  }, [isSelectionActive, selectedItems, selection.mode, selection.keys.length]);

  const clearPendingLongPressTimer = () => {
    pressStartRef.current = null;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const startCardLongPress = (
    e: React.PointerEvent,
    key: string,
    mode: 'folder' | 'video'
  ) => {
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const now = Date.now();
    clearPendingLongPressTimer();

    // Only clear stale post-trigger click suppression when well past the 150ms release gap
    const withinReleaseGap =
      longPressGuardRef.current.releasedAt > 0 &&
      now - longPressGuardRef.current.releasedAt < LONG_PRESS_POST_RELEASE_GAP_MS;
    if (!withinReleaseGap && !longPressGuardRef.current.isLongPressLocked) {
      longPressGuardRef.current = {
        ...longPressGuardRef.current,
        longPressTriggered: false,
        suppressNextClick: false,
      };
    }

    pressStartRef.current = { x: e.clientX, y: e.clientY, key };
    longPressTimerRef.current = window.setTimeout(() => {
      const triggeredAt = Date.now();
      longPressTimerRef.current = null;
      pressStartRef.current = null;
      triggeredKeyRef.current = key;
      longPressGuardRef.current = applyLongPressTrigger(triggeredAt);
      onLongPressSelectionActivated?.(triggeredAt);

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(25);
        } catch {
          // Ignore environments blocking vibration API
        }
      }

      const currentSelection = selectionRef.current;
      const next = addItemToSelection(
        currentSelection.mode,
        currentSelection.keys,
        key,
        mode
      );
      onChangeSelection(next);
    }, LONG_PRESS_MS);
  };

  const handleCardPointerMove = (e: React.PointerEvent) => {
    if (!pressStartRef.current) return;
    if (
      shouldCancelLongPressOnMove(
        pressStartRef.current.x,
        pressStartRef.current.y,
        e.clientX,
        e.clientY
      )
    ) {
      clearPendingLongPressTimer();
    }
  };

  const handleCardRelease = (e: React.PointerEvent | React.TouchEvent) => {
    clearPendingLongPressTimer();
    const now = Date.now();
    if (shouldSwallowPointerRelease(longPressGuardRef.current, now)) {
      e.preventDefault();
      e.stopPropagation();
      longPressGuardRef.current = applyLongPressRelease(longPressGuardRef.current, now);
      if (releaseSuppressTimerRef.current !== null) {
        window.clearTimeout(releaseSuppressTimerRef.current);
      }
      releaseSuppressTimerRef.current = window.setTimeout(() => {
        longPressGuardRef.current = {
          ...longPressGuardRef.current,
          suppressNextClick: false,
        };
        releaseSuppressTimerRef.current = null;
      }, LONG_PRESS_POST_RELEASE_GAP_MS);
    }
  };

  const handleCardPointerCancel = (e: React.PointerEvent) => {
    clearPendingLongPressTimer();
    const now = Date.now();
    if (longPressGuardRef.current.isLongPressLocked || longPressGuardRef.current.longPressTriggered) {
      e.preventDefault();
      longPressGuardRef.current = applyLongPressRelease(longPressGuardRef.current, now);
    }
  };

  const handleCardContextMenu = (
    e: React.MouseEvent,
    key: string,
    mode: 'folder' | 'video'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const now = Date.now();
    if (shouldIgnoreContextMenu(longPressGuardRef.current, now)) {
      return;
    }
    toggleItemSelection(key, mode);
  };

  const handleGuardedCardClick = (
    e: React.MouseEvent,
    key: string,
    action: () => void
  ) => {
    const now = Date.now();
    const isSameTriggeredItem = triggeredKeyRef.current === key;
    if (shouldIgnoreCardTap(longPressGuardRef.current, now, { isSameTriggeredItem })) {
      e.preventDefault();
      e.stopPropagation();
      longPressGuardRef.current = {
        ...longPressGuardRef.current,
        suppressNextClick: false,
      };
      return;
    }
    action();
  };

  const toggleItemSelection = (key: string, mode: 'folder' | 'video') => {
    if (selection.mode !== mode) {
      onChangeSelection({ mode, keys: [key] });
      return;
    }
    const exists = selectedKeySet.has(key);
    const nextKeys = exists
      ? selection.keys.filter((k) => k !== key)
      : [...selection.keys, key];
    if (nextKeys.length === 0) {
      onChangeSelection({ mode: null, keys: [] });
    } else {
      onChangeSelection({ mode, keys: nextKeys });
    }
  };

  const handleCopySelection = () => {
    if (selectedItems.length === 0) return;
    onCopyItems(selectedItems);
    onChangeSelection({ mode: null, keys: [] });
    setCopiedBanner(t.fileManager.copiedToast(selectedItems.length));
    window.setTimeout(() => setCopiedBanner(null), 2600);
  };

  const getPinHex = (color?: PinAccentColor) => {
    if (!color) return null;
    return PIN_ACCENT_COLORS.find((c) => c.id === color)?.hex || '#10B981';
  };

  const emeraldHaloClass =
    'border-[#10B981] ring-2 ring-[#10B981]/50 shadow-[0_0_20px_rgba(16,185,129,0.28)] bg-[#10B981]/10';

  const renderPasteAndDock = () => (
    <>
      {copiedBanner && (
        <div
          role="status"
          className="fixed bottom-[134px] start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-30 px-4 py-2 rounded-full bg-zinc-900/95 border border-emerald-500/40 text-xs font-semibold text-emerald-400 shadow-lg whitespace-nowrap pointer-events-none"
        >
          {copiedBanner}
        </div>
      )}

      {/* Floating Paste Pill when Clipboard has items and Selection Mode is closed */}
      {!isSelectionActive && clipboardItems.length > 0 && (
        <div className="fixed bottom-[76px] inset-x-0 z-30 px-4 flex justify-center pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1.5 rounded-full bg-[#059669] shadow-xl shadow-emerald-950/50 border border-emerald-300/30">
            <button
              type="button"
              data-testid="btn-paste-here"
              onClick={() =>
                onPasteItems(
                  selectedFolder
                    ? {
                        folderName: selectedFolder.folderName,
                        folderPath: selectedFolder.folderPath,
                      }
                    : null
                )
              }
              className="min-h-[40px] px-4 rounded-full bg-[#047857]/60 hover:bg-[#047857] text-white text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <ClipboardPaste className="w-4 h-4 shrink-0" />
              <span>{t.fileManager.pasteHere(clipboardItems.length)}</span>
            </button>
            <button
              type="button"
              data-testid="btn-clear-clipboard"
              aria-label={t.fileManager.clearClipboard}
              onClick={onClearClipboard}
              className="w-9 h-9 rounded-full hover:bg-black/25 text-white/90 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Contextual File/Folder Action Bar flush at bottom when Selection Mode is active */}
      {isSelectionActive && (
        <div
          data-testid="contextual-action-bar"
          className="fixed bottom-0 inset-x-0 z-[70] px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pointer-events-none mada-miniplayer-enter"
        >
          <div className="pointer-events-auto max-w-3xl mx-auto mada-card border border-emerald-500/40 rounded-2xl p-2 shadow-2xl shadow-black/50 backdrop-blur-md">
            <div className="grid grid-cols-3 sm:flex sm:items-center sm:justify-center gap-1.5">
              {selection.keys.length === 1 && (
                <button
                  type="button"
                  data-testid="action-rename"
                  onClick={() => onSetActiveFileModal('rename')}
                  className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
                >
                  <Edit3 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-center leading-tight">{t.fileManager.rename}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="action-move"
                onClick={() => onSetActiveFileModal('move')}
                className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
              >
                <FolderInput className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-center leading-tight">{t.fileManager.moveToFolder}</span>
              </button>

              <button
                type="button"
                data-testid="action-copy"
                onClick={handleCopySelection}
                className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
              >
                <Copy className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-center leading-tight">{t.fileManager.copy}</span>
              </button>

              <button
                type="button"
                data-testid="action-add-playlist"
                onClick={() => onSetActiveFileModal('playlist_add')}
                className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
              >
                <ListPlus className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-center leading-tight">{t.playlists.addToPlaylist}</span>
              </button>

              {singleSelectedFolder && (
                <button
                  type="button"
                  data-testid="action-pin"
                  onClick={() => onSetActiveFileModal('pin')}
                  className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
                >
                  <Pin className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-center leading-tight">{t.fileManager.pinHighlight}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="action-details"
                onClick={() => onSetActiveFileModal('details')}
                className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
              >
                <Info className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-center leading-tight">{t.fileManager.details}</span>
              </button>

              <button
                type="button"
                data-testid="action-delete"
                onClick={() => onSetActiveFileModal('delete')}
                className={`min-h-[48px] px-2 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 flex ${
                  selection.keys.length === 1 && singleSelectedFolder
                    ? 'col-span-3 sm:col-span-1 flex-row sm:flex-col'
                    : 'flex-col'
                } items-center justify-center gap-1.5 sm:gap-1 text-[10.5px] sm:text-[11px] font-semibold text-rose-400 transition-colors sm:flex-1`}
              >
                <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-center leading-tight">{t.fileManager.deleteAction}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  const renderModals = () => (
    <>
      {/* Pin Highlighted Folder Modal */}
      <MirvaSheet
        open={activeFileModal === 'pin' && Boolean(singleSelectedFolder)}
        onClose={() => onSetActiveFileModal(null)}
        title={t.video.pinFolderTitle}
        subtitle={
          singleSelectedFolder
            ? `${singleSelectedFolder.folderName} · ${t.video.pinFolderSubtitle}`
            : undefined
        }
        maxWidthClass="md:max-w-md"
      >
        {singleSelectedFolder && (
          <div className="space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[var(--mada-muted)]">
                {t.video.choosePinColor}
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {PIN_ACCENT_COLORS.map((swatch) => {
                  const isActive = pinnedMap[singleSelectedFolder.folderPath] === swatch.id;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      data-testid={`pin-color-${swatch.id}`}
                      onClick={() => {
                        onPinFolder(singleSelectedFolder.folderPath, swatch.id);
                        onSetActiveFileModal(null);
                      }}
                      style={
                        isActive
                          ? { borderColor: swatch.hex, backgroundColor: `${swatch.hex}1a` }
                          : undefined
                      }
                      className="min-h-[48px] px-3.5 rounded-xl mada-elevated flex items-center gap-3 text-start hover:border-white/25 transition-colors"
                    >
                      <span
                        className="w-5 h-5 rounded-full shrink-0 border border-white/20"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span className="text-sm font-semibold text-[var(--mada-text)]">
                        {language === 'ar' ? swatch.labelAr : swatch.labelEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {pinnedMap[singleSelectedFolder.folderPath] && (
              <button
                type="button"
                data-testid="unpin-folder-btn"
                onClick={() => {
                  onPinFolder(singleSelectedFolder.folderPath, null);
                  onSetActiveFileModal(null);
                }}
                className="w-full min-h-[46px] px-4 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 flex items-center justify-center gap-2 text-sm font-semibold transition-colors"
              >
                <PinOff className="w-4 h-4" />
                <span>{t.video.unpinFolder}</span>
              </button>
            )}
          </div>
        )}
      </MirvaSheet>

      {/* Rename Modal */}
      <RenameItemModal
        open={activeFileModal === 'rename' && Boolean(singleSelectedFolder || singleSelectedVideo)}
        isFolder={Boolean(singleSelectedFolder)}
        initialValue={
          singleSelectedFolder?.folderName || singleSelectedVideo?.title || ''
        }
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onConfirm={(nextName) => {
          if (singleSelectedFolder) {
            onRenameFolder(singleSelectedFolder.folderPath, nextName);
          } else if (singleSelectedVideo) {
            onRenameVideo(singleSelectedVideo.id, nextName);
          }
          onChangeSelection({ mode: null, keys: [] });
        }}
      />

      {/* Move to Folder Modal */}
      <MoveToFolderModal
        open={activeFileModal === 'move' && selectedItems.length > 0}
        selectedCount={selection.keys.length}
        folders={folders}
        excludeFolderPath={selectedFolderPath}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onMoveToFolder={(targetFolderName, targetFolderPath) => {
          const ids = new Set(selectedItems.map((m) => m.id));
          onMoveItems(ids, targetFolderName, targetFolderPath);
          onChangeSelection({ mode: null, keys: [] });
        }}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        open={activeFileModal === 'delete' && selectedItems.length > 0}
        selectedCount={selection.keys.length}
        isFolders={selection.mode === 'folder'}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onConfirmDelete={() => {
          const ids = new Set(selectedItems.map((m) => m.id));
          onDeleteItems(ids);
          onChangeSelection({ mode: null, keys: [] });
        }}
      />

      {/* Properties / Metadata Modal */}
      <ItemDetailsModal
        open={activeFileModal === 'details' && Boolean(detailsSummary)}
        details={detailsSummary}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
      />

      {/* Add to Playlist Modal */}
      <AddToPlaylistModal
        open={activeFileModal === 'playlist_add' && selectedItems.length > 0}
        selectedVideoIds={selectedItems.map((m) => m.id)}
        playlists={playlists}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onAddToExisting={(playlistId, videoIds) => {
          const target = playlists.find((p) => p.id === playlistId);
          onAddToExistingPlaylist(playlistId, videoIds);
          onChangeSelection({ mode: null, keys: [] });
          if (target) {
            setCopiedBanner(t.playlists.addedToast(target.name));
            window.setTimeout(() => setCopiedBanner(null), 2400);
          }
        }}
        onCreateAndAdd={(name, videoIds) => {
          onCreatePlaylistAndAdd(name, videoIds);
          onChangeSelection({ mode: null, keys: [] });
          setCopiedBanner(t.playlists.addedToast(name));
          window.setTimeout(() => setCopiedBanner(null), 2400);
        }}
      />

      {/* Playlists Manager Modal */}
      <PlaylistsManagerModal
        open={activeFileModal === 'playlists_manager'}
        playlists={playlists}
        allMediaItems={allMediaItems}
        language={language}
        selectedPlaylistId={selectedPlaylistId}
        onSelectPlaylistId={onSelectPlaylistId}
        onClose={() => {
          onSelectPlaylistId?.(null);
          onSetActiveFileModal(null);
        }}
        onCreatePlaylist={onCreateEmptyPlaylist}
        onRenamePlaylist={onRenamePlaylist}
        onDeletePlaylist={onDeletePlaylist}
        onReorderVideo={onReorderPlaylistVideo}
        onRemoveVideo={onRemovePlaylistVideo}
        onPlayPlaylist={onPlayPlaylist}
      />
    </>
  );

  // Inside an open Video Folder
  if (selectedFolder) {
    const videos = sortVideos(selectedFolder.items, sortConfig, language);
    const BackIcon = language === 'ar' ? ArrowRight : ArrowLeft;

    return (
      <section
        key={`folder-${selectedFolder.folderPath}`}
        className="flex-1 min-h-0 flex flex-col overflow-hidden mada-tab-enter"
        aria-label={selectedFolder.folderName}
      >
        {/* Fixed Folder Header strictly above the scrollable video list & emerald scrollbar */}
        <div className="shrink-0 w-full max-w-6xl mx-auto px-4 md:px-6 pt-3.5 pb-2.5 border-b border-[var(--mada-divider)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                data-testid="btn-folder-back"
                onClick={() => {
                  onChangeSelection({ mode: null, keys: [] });
                  onSelectFolder(null);
                }}
                aria-label={t.headerActions.backToFolders}
                className="min-w-[44px] min-h-[44px] rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center justify-center transition-colors shrink-0"
              >
                <BackIcon className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[var(--mada-text)] truncate">
                  {selectedFolder.folderName}
                </h2>
                <p className="text-xs text-[var(--mada-muted)] truncate">
                  {t.video.videosCount(videos.length)} ·{' '}
                  <span className="font-mono-num">
                    {formatBytes(selectedFolder.totalSizeBytes, language)}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>

        <SmartRightScrollbar
          enabled={showScrollbar}
          resetKey={selectedFolder.folderPath}
          contentKey={`folder-${selectedFolder.folderPath}-${videos.length}-${layoutKey ?? ''}`}
          scrollbarTestId="video-folder-scrollbar"
          innerClassName={`w-full max-w-6xl mx-auto px-4 md:px-6 pt-3.5 ${bottomPaddingClass} space-y-5`}
        >

          {videos.length === 0 ? (
            <div className="mada-card rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm text-[var(--mada-muted)]">{t.video.noVideosInFolder}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {videos.map((video) => {
                const isSelected = selection.mode === 'video' && selectedKeySet.has(video.id);
                const isNew = isMediaItemNew(video.dateAdded);
                const isLastWatched =
                  lastWatchedByFolder[selectedFolder.folderPath] === video.id;

                return (
                  <div
                    key={video.id}
                    data-testid={`video-item-${video.id}`}
                    data-selected={isSelected ? 'true' : 'false'}
                    onPointerDown={(e) => startCardLongPress(e, video.id, 'video')}
                    onPointerMove={handleCardPointerMove}
                    onPointerUp={handleCardRelease}
                    onTouchEnd={handleCardRelease}
                    onPointerCancel={handleCardPointerCancel}
                    onContextMenu={(e) => handleCardContextMenu(e, video.id, 'video')}
                    className={`mada-list-item mada-card rounded-2xl p-3 flex items-center gap-2.5 transition-all duration-150 relative group ${
                      isSelected
                        ? emeraldHaloClass
                        : isLastWatched
                          ? 'border-emerald-500/45 bg-emerald-500/[0.04]'
                          : 'hover:border-emerald-500/45'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) =>
                        handleGuardedCardClick(e, video.id, () => {
                          if (selection.mode === 'video') {
                            toggleItemSelection(video.id, 'video');
                            return;
                          }
                          onPlayVideo(video);
                        })
                      }
                      className="flex-1 min-w-0 flex items-center gap-3 text-start focus-visible:outline-2 focus-visible:outline-emerald-500 rounded-xl"
                    >
                      <VideoThumbnail video={video} />

                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-sm font-semibold text-[var(--mada-text)] line-clamp-2">
                          {video.title}
                        </h3>
                        {(isNew || isLastWatched) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isLastWatched && (
                              <span
                                data-testid={`badge-last-watched-${video.id}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600/20 border border-emerald-500/45 text-emerald-400 text-[10px] font-bold"
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>{t.video.lastWatchedBadge}</span>
                              </span>
                            )}
                            {isNew && (
                              <span
                                data-testid={`badge-new-${video.id}`}
                                className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[10px] font-bold"
                              >
                                {t.video.newBadge}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-xs text-[var(--mada-muted)]">
                          <span className="font-mono-num">
                            {formatBytes(video.sizeBytes, language)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {video.isStream
                              ? t.video.streamBadge
                              : video.mimeType.split('/')[1]?.toUpperCase() || 'MP4'}
                          </span>
                        </div>
                      </div>
                    </button>

                    {selection.mode === 'video' ? (
                      <button
                        type="button"
                        aria-label={video.title}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleGuardedCardClick(e, video.id, () =>
                            toggleItemSelection(video.id, 'video')
                          );
                        }}
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                          isSelected
                            ? 'bg-[#10B981] border-[#10B981] text-white'
                            : 'border-[var(--mada-border)] bg-black/20'
                        }`}
                      >
                        {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`${t.video.folderOptions} — ${video.title}`}
                        data-testid={`video-menu-${video.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeSelection({ mode: 'video', keys: [video.id] });
                        }}
                        className="min-w-[38px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-white/5 transition-colors shrink-0"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SmartRightScrollbar>

        {renderPasteAndDock()}
        {renderModals()}
      </section>
    );
  }

  // Root Video Folders View
  const pinnedFolders = folders.filter((f) => Boolean(pinnedMap[f.folderPath]));
  const regularFolders = folders.filter((f) => !pinnedMap[f.folderPath]);

  const renderFolderCard = (folder: MediaFolder) => {
    const pinColor = pinnedMap[folder.folderPath];
    const pinHex = getPinHex(pinColor);
    const isSelected = selection.mode === 'folder' && selectedKeySet.has(folder.folderPath);

    return (
      <div
        key={folder.folderPath}
        data-testid={`folder-card-${folder.folderName}`}
        data-selected={isSelected ? 'true' : 'false'}
        style={
          !isSelected && pinHex
            ? {
                borderColor: pinHex,
                boxShadow: `0 0 26px -10px ${pinHex}66`,
                backgroundImage: `linear-gradient(135deg, ${pinHex}14 0%, transparent 55%)`,
              }
            : undefined
        }
        onPointerDown={(e) => startCardLongPress(e, folder.folderPath, 'folder')}
        onPointerMove={handleCardPointerMove}
        onPointerUp={handleCardRelease}
        onTouchEnd={handleCardRelease}
        onPointerCancel={handleCardPointerCancel}
        onContextMenu={(e) => handleCardContextMenu(e, folder.folderPath, 'folder')}
        className={`mada-list-item mada-card rounded-2xl p-3.5 transition-all duration-150 flex items-center gap-3 relative group ${
          isSelected ? emeraldHaloClass : 'hover:border-emerald-500/40'
        }`}
      >
        <button
          type="button"
          onClick={(e) =>
            handleGuardedCardClick(e, folder.folderPath, () => {
              if (selection.mode === 'folder') {
                toggleItemSelection(folder.folderPath, 'folder');
                return;
              }
              onSelectFolder(folder.folderPath);
            })
          }
          className="flex-1 min-w-0 flex items-center gap-3.5 text-start focus-visible:outline-2 focus-visible:outline-emerald-500 rounded-xl"
        >
          {/* Natural MIRVA Emerald Folder Icon Card */}
          <div
            data-testid={`video-folder-icon-${folder.folderName}`}
            className="w-12 h-12 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center text-[#10B981] shrink-0"
          >
            <Folder className="w-6 h-6" />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm md:text-base font-bold text-[var(--mada-text)] truncate">
                {folder.folderName}
              </h3>
              {pinHex && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
                  style={{ color: pinHex }}
                >
                  <Pin className="w-3 h-3" />
                  <span>{t.video.pinnedBadge}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-[var(--mada-muted)]">
              <span>{t.video.videosCount(folder.videoCount)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {formatBytes(folder.totalSizeBytes, language)}
              </span>
            </div>
          </div>
        </button>

        {selection.mode === 'folder' ? (
          <button
            type="button"
            aria-label={folder.folderName}
            onClick={(e) => {
              e.stopPropagation();
              handleGuardedCardClick(e, folder.folderPath, () =>
                toggleItemSelection(folder.folderPath, 'folder')
              );
            }}
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
              isSelected
                ? 'bg-[#10B981] border-[#10B981] text-white'
                : 'border-[var(--mada-border)] bg-black/20'
            }`}
          >
            {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
          </button>
        ) : (
          <button
            type="button"
            aria-label={`${t.video.folderOptions} — ${folder.folderName}`}
            data-testid={`folder-menu-${folder.folderName}`}
            onClick={(e) => {
              e.stopPropagation();
              onChangeSelection({ mode: 'folder', keys: [folder.folderPath] });
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-white/5 transition-colors shrink-0"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  };

  return (
    <section
      key="video-root-folders"
      className="flex-1 min-h-0 flex flex-col overflow-hidden mada-tab-enter"
      aria-label={t.video.foldersTitle}
    >
      {/* Fixed Video Playlists Chip Bar strictly above the scrollable folders list & emerald scrollbar */}
      <div className="shrink-0 w-full max-w-6xl mx-auto px-4 md:px-6 pt-3.5 pb-2.5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            data-testid="btn-open-playlists"
            onClick={() => onSetActiveFileModal('playlists_manager')}
            className="min-h-[40px] px-3.5 rounded-xl mada-elevated hover:border-emerald-500/50 text-xs font-bold text-[var(--mada-text)] inline-flex items-center gap-2 transition-colors"
          >
            <ListVideo className="w-4 h-4 text-emerald-500" />
            <span>{t.playlists.chipLabel}</span>
            {playlists.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono-num text-[11px]">
                {playlists.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <SmartRightScrollbar
        enabled={showScrollbar}
        contentKey={`video-root-${folders.length}-${pinnedFolders.length}-${layoutKey ?? ''}`}
        scrollbarTestId="video-root-scrollbar"
        innerClassName={`w-full max-w-6xl mx-auto px-4 md:px-6 pt-1.5 ${bottomPaddingClass} space-y-5`}
      >

        {folders.length === 0 ? (
          <div
            data-testid="video-empty-state"
            className="mada-card rounded-3xl p-8 text-center space-y-5 border border-emerald-500/20"
          >
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
              <Folder className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-sm mx-auto">
              <h2 className="text-base font-bold text-[var(--mada-text)]">
                {t.video.emptyTitle}
              </h2>
              <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
                {t.video.emptySubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="btn-video-empty-import"
                onClick={onOpenImportModal}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>{t.video.importDirectBtn}</span>
              </button>
              <button
                type="button"
                data-testid="btn-video-empty-stream"
                onClick={onOpenStreamModal}
                className="min-h-[44px] px-4 rounded-xl mada-elevated hover:border-emerald-500/45 text-[var(--mada-text)] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Link2 className="w-4 h-4 text-emerald-500" />
                <span>{t.video.streamDirectBtn}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {pinnedFolders.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-xs font-semibold text-[var(--mada-muted)] tracking-wide">
                  {t.video.pinnedSection}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {pinnedFolders.map(renderFolderCard)}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-[var(--mada-muted)] tracking-wide">
                {pinnedFolders.length > 0 ? t.video.allFolders : t.video.foldersTitle}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {regularFolders.map(renderFolderCard)}
              </div>
            </div>
          </>
        )}
      </SmartRightScrollbar>

      {renderPasteAndDock()}
      {renderModals()}
    </section>
  );
});
