import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Folder,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  MoreVertical,
  Music,
  Play,
  Plus,
  Scissors,
  Shuffle,
  Trash2,
  User,
} from 'lucide-react';
import {
  AppLanguage,
  MediaItem,
  MusicSubTab,
  SortConfig,
  VideoPlaylist,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, formatDuration } from '../utils/mediaLogic';
import { computeSelectionDetails } from '../utils/fileManager';
import { resolvePlaylistAudio } from '../utils/libraryFilters';
import {
  filterAudioTracks,
  groupAudioTracks,
  sortAudioTracks,
} from '../utils/musicGrouping';
import { resolveAudioRowTapAction } from '../utils/musicPlayback';
import {
  LONG_PRESS_MS,
  LONG_PRESS_POST_RELEASE_GAP_MS,
  LongPressGuardState,
  applyLongPressRelease,
  applyLongPressTrigger,
  createInitialLongPressGuard,
  shouldCancelLongPressOnMove,
  shouldIgnoreCardTap,
  shouldIgnoreContextMenu,
  shouldSwallowPointerRelease,
} from '../utils/longPressSelection';
import { AudioArtwork } from './AudioArtwork';
import { MirvaSheet } from './MirvaSheet';
import {
  DeleteConfirmModal,
  ItemDetailsModal,
  RenameItemModal,
} from './FileManagerModals';
import { AddToPlaylistModal } from './PlaylistModals';
import { SmartRightScrollbar } from './SmartRightScrollbar';

export interface MusicSelectionState {
  mode: 'folder' | 'audio' | null;
  keys: string[];
}

export type MusicFileModalKind =
  | null
  | 'rename'
  | 'playlist_add'
  | 'details'
  | 'delete';

interface MusicTabProps {
  tracks: MediaItem[];
  activeTrackId?: string;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  playlists: VideoPlaylist[];
  sortConfig: SortConfig;
  language: AppLanguage;
  showScrollbar: boolean;
  bottomPaddingClass: string;
  layoutKey?: string | number;
  expandedGroupId: string | null;
  selection: MusicSelectionState;
  activeFileModal: MusicFileModalKind;
  menuTrackId?: string | null;
  onSelectMenuTrackId?: (trackId: string | null) => void;
  onSelectExpandedGroupId: (groupId: string | null) => void;
  onChangeSelection: (next: MusicSelectionState) => void;
  onSetActiveFileModal: (modal: MusicFileModalKind) => void;
  onLongPressSelectionActivated?: (triggeredAt: number) => void;
  onPlayTrack: (track: MediaItem, openStudio?: boolean, queueTracks?: MediaItem[]) => void;
  onPlayAll: (orderedTracks: MediaItem[], shuffle: boolean) => void;
  onOpenTrimmerForTrack: (track: MediaItem) => void;
  onToggleFavorite: (trackId: string) => void;
  onRenameFolder: (oldFolderPath: string, newName: string) => void;
  onRenameTrack: (itemId: string, newTitle: string) => void;
  onDeleteItems: (itemIds: Set<string>) => void;
  onAddToExistingPlaylist: (playlistId: string, itemIds: string[]) => void;
  onCreatePlaylistAndAdd: (playlistName: string, itemIds: string[]) => void;
  onCreateEmptyPlaylist: (playlistName: string) => void;
  onOpenSortModal?: () => void;
  onOpenImportModal: () => void;
}

export const MusicTab: React.FC<MusicTabProps> = React.memo(({
  tracks,
  activeTrackId,
  isPlaying,
  favoriteIds,
  playlists,
  sortConfig,
  language,
  showScrollbar,
  bottomPaddingClass,
  layoutKey,
  expandedGroupId,
  selection,
  activeFileModal,
  menuTrackId,
  onSelectMenuTrackId,
  onSelectExpandedGroupId,
  onChangeSelection,
  onSetActiveFileModal,
  onLongPressSelectionActivated,
  onPlayTrack,
  onPlayAll,
  onOpenTrimmerForTrack,
  onToggleFavorite,
  onRenameFolder,
  onRenameTrack,
  onDeleteItems,
  onAddToExistingPlaylist,
  onCreatePlaylistAndAdd,
  onCreateEmptyPlaylist,
  onOpenImportModal,
}) => {
  const t = getTranslations(language);
  const [subTab, setSubTab] = useState<MusicSubTab>('all');
  const [localMenuTrack, setLocalMenuTrack] = useState<MediaItem | null>(null);
  const [creatingPlaylistName, setCreatingPlaylistName] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isMenuControlled = menuTrackId !== undefined && typeof onSelectMenuTrackId === 'function';
  const setMenuTrack = (track: MediaItem | null) => {
    if (isMenuControlled) {
      onSelectMenuTrackId(track ? track.id : null);
    } else {
      setLocalMenuTrack(track);
    }
  };

  const longPressTimerRef = useRef<number | null>(null);
  const releaseSuppressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<{ x: number; y: number; key: string } | null>(null);
  const triggeredKeyRef = useRef<string | null>(null);
  const longPressGuardRef = useRef<LongPressGuardState>(createInitialLongPressGuard());
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
      if (releaseSuppressTimerRef.current !== null) window.clearTimeout(releaseSuppressTimerRef.current);
    };
  }, []);

  const allAudio = useMemo(
    () => filterAudioTracks(tracks, 'all', favoriteIds),
    [tracks, favoriteIds]
  );

  const menuTrack = useMemo(() => {
    if (isMenuControlled) {
      return menuTrackId ? allAudio.find((tr) => tr.id === menuTrackId) || null : null;
    }
    return localMenuTrack;
  }, [allAudio, isMenuControlled, localMenuTrack, menuTrackId]);

  const filtered = useMemo(
    () => filterAudioTracks(tracks, subTab, favoriteIds),
    [tracks, subTab, favoriteIds]
  );

  const sortedTracks = useMemo(
    () => sortAudioTracks(filtered, sortConfig, language),
    [filtered, sortConfig, language]
  );

  const groupedFolders = useMemo(
    () => groupAudioTracks(allAudio, 'folders', sortConfig, language),
    [allAudio, sortConfig, language]
  );

  const groupedArtists = useMemo(
    () => groupAudioTracks(allAudio, 'artists', sortConfig, language),
    [allAudio, sortConfig, language]
  );

  const audioPlaylists = useMemo(() => {
    return playlists
      .map((pl) => ({
        playlist: pl,
        tracks: resolvePlaylistAudio(pl, tracks),
      }))
      .filter(
        ({ playlist, tracks: plTracks }) =>
          plTracks.length > 0 || playlist.videoIds.length === 0
      );
  }, [playlists, tracks]);

  const utilityTracks = useMemo(() => {
    if (subTab === 'folders' && expandedGroupId) {
      return groupedFolders.find((g) => g.id === expandedGroupId)?.tracks || sortedTracks;
    }
    if (subTab === 'artists' && expandedGroupId) {
      return groupedArtists.find((g) => g.id === expandedGroupId)?.tracks || sortedTracks;
    }
    if (subTab === 'playlists' && expandedGroupId) {
      return (
        audioPlaylists.find((p) => p.playlist.id === expandedGroupId)?.tracks || sortedTracks
      );
    }
    return sortedTracks;
  }, [subTab, expandedGroupId, groupedFolders, groupedArtists, audioPlaylists, sortedTracks]);

  const isSelectionActive = selection.mode !== null && selection.keys.length > 0;
  const selectedKeySet = useMemo(() => new Set(selection.keys), [selection.keys]);

  const selectedItems = useMemo(() => {
    if (!isSelectionActive) return [] as MediaItem[];
    if (selection.mode === 'folder') {
      const out: MediaItem[] = [];
      for (const grp of groupedFolders) {
        if (selectedKeySet.has(grp.id)) {
          out.push(...grp.tracks);
        }
      }
      return out;
    }
    return allAudio.filter((item) => selectedKeySet.has(item.id));
  }, [allAudio, groupedFolders, isSelectionActive, selection.mode, selectedKeySet]);

  const singleSelectedFolder = useMemo(() => {
    if (selection.mode !== 'folder' || selection.keys.length !== 1) return null;
    return groupedFolders.find((g) => g.id === selection.keys[0]) || null;
  }, [groupedFolders, selection]);

  const singleSelectedTrack = useMemo(() => {
    if (selection.mode !== 'audio' || selection.keys.length !== 1) return null;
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

  const addMusicSelectionKey = (
    current: MusicSelectionState,
    key: string,
    mode: 'folder' | 'audio'
  ): MusicSelectionState => {
    if (current.mode !== mode) return { mode, keys: [key] };
    if (current.keys.includes(key)) return current;
    return { mode, keys: [...current.keys, key] };
  };

  const toggleItemSelection = (key: string, mode: 'folder' | 'audio') => {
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

  const startLongPress = (
    e: React.PointerEvent,
    key: string,
    mode: 'folder' | 'audio'
  ) => {
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const now = Date.now();
    clearPendingLongPressTimer();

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
          // Ignore unsupported vibration API
        }
      }

      onChangeSelection(addMusicSelectionKey(selectionRef.current, key, mode));
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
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

  const handlePointerRelease = (e: React.PointerEvent | React.TouchEvent) => {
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

  const handlePointerCancel = (e: React.PointerEvent) => {
    clearPendingLongPressTimer();
    const now = Date.now();
    if (
      longPressGuardRef.current.isLongPressLocked ||
      longPressGuardRef.current.longPressTriggered
    ) {
      e.preventDefault();
      longPressGuardRef.current = applyLongPressRelease(longPressGuardRef.current, now);
    }
  };

  const handleContextMenu = (
    e: React.MouseEvent,
    key: string,
    mode: 'folder' | 'audio'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (shouldIgnoreContextMenu(longPressGuardRef.current, Date.now())) {
      return;
    }
    toggleItemSelection(key, mode);
  };

  const handleGuardedClick = (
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

  const emeraldHaloClass =
    'rounded-2xl border border-[#10B981] ring-2 ring-[#10B981]/50 bg-[#10B981]/10';

  const ChevronEndIcon = language === 'ar' ? ChevronLeft : ChevronRight;

  const renderTrackRow = (track: MediaItem, queueContext: MediaItem[]) => {
    const isCurrent = track.id === activeTrackId;
    const isSelected = selection.mode === 'audio' && selectedKeySet.has(track.id);

    return (
      <div
        key={track.id}
        data-testid={`audio-track-${track.id}`}
        data-selected={isSelected ? 'true' : 'false'}
        onPointerDown={(e) => startLongPress(e, track.id, 'audio')}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onTouchEnd={handlePointerRelease}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(e) => handleContextMenu(e, track.id, 'audio')}
        className={`mada-list-item px-4 py-2.5 flex items-center gap-3 transition-colors ${
          isSelected
            ? emeraldHaloClass
            : isCurrent
              ? 'bg-[#10B981]/[0.06] border-b border-[var(--mada-divider)]'
              : 'border-b border-[var(--mada-divider)] hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]'
        }`}
      >
        <button
          type="button"
          data-testid={`audio-row-btn-${track.id}`}
          onClick={(e) =>
            handleGuardedClick(e, track.id, () => {
              const outcome = resolveAudioRowTapAction(
                activeTrackId,
                track.id,
                isSelectionActive
              );
              if (outcome === 'toggle-select') {
                toggleItemSelection(track.id, 'audio');
              } else if (outcome === 'open-now-playing') {
                onPlayTrack(track, true, queueContext);
              } else {
                onPlayTrack(track, false, queueContext);
              }
            })
          }
          className="flex-1 min-w-0 flex items-center gap-3 text-start focus-visible:outline-2 focus-visible:outline-emerald-500 rounded-xl"
        >
          <AudioArtwork
            artworkUri={track.artworkUri}
            title={track.title}
            sizeClass="w-12 h-12 rounded-xl"
            iconClass="w-5 h-5"
            isCurrent={isCurrent}
            isPlaying={isCurrent && isPlaying}
          />

          <div className="min-w-0 flex-1 space-y-0.5">
            <h3
              className={`text-sm font-semibold truncate ${
                isCurrent ? 'text-[#10B981]' : 'text-[var(--mada-text)]'
              }`}
            >
              {track.title}
            </h3>
            <p className="text-xs opacity-60 text-[var(--mada-text)] truncate">
              {track.artist} • {track.folderName}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span className="tabular-nums text-xs opacity-60 text-[var(--mada-text)]">
            {formatDuration(track.durationMs)}
          </span>
          <button
            type="button"
            data-testid={`audio-menu-${track.id}`}
            aria-label={`${t.music.trackOptions} — ${track.title}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (isSelectionActive) {
                toggleItemSelection(track.id, 'audio');
              } else {
                setMenuTrack(track);
              }
            }}
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--mada-muted)] hover:text-[var(--mada-text)] hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const subTabs: { id: MusicSubTab; label: string }[] = [
    { id: 'all', label: t.music.subTabs.all },
    { id: 'folders', label: t.music.subTabs.folders },
    { id: 'artists', label: t.music.subTabs.artists },
    { id: 'playlists', label: t.music.subTabs.playlists },
    { id: 'favorites', label: t.music.subTabs.favorites },
  ];

  return (
    <section className="flex-1 min-h-0 flex flex-col overflow-hidden" aria-label={t.tabs.music}>
      {/* Fixed Sub-Tabs & Utility Header strictly above the scrollable track list and emerald scrollbar */}
      <div className="shrink-0 w-full max-w-6xl mx-auto px-4 md:px-6 pt-2">
        {/* Clean Horizontal Sub-Tabs with Active Emerald Underline */}
        <div
          role="tablist"
          aria-label={t.music.title}
          className="flex items-center gap-1 sm:gap-2 overflow-x-auto border-b border-[var(--mada-divider)] -mx-4 px-4 md:mx-0 md:px-0"
        >
          {subTabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`music-subtab-${tab.id}`}
                onClick={() => {
                  setSubTab(tab.id);
                  onSelectExpandedGroupId(null);
                }}
                className={`min-h-[44px] px-3 text-xs sm:text-sm whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-[#10B981] text-[#10B981] font-bold'
                    : 'border-transparent text-[var(--mada-muted)] font-medium hover:text-[var(--mada-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Compact Utility Row: Track Count on Start, Play + Shuffle Pills on End (Sort & Scan live cleanly in top header) */}
        {allAudio.length > 0 && (
          <div
            data-testid="music-utility-row"
            className="px-1 sm:px-2 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mada-divider)]"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                data-testid="music-track-count"
                className="text-xs font-medium text-[var(--mada-muted)] tabular-nums truncate"
              >
                {t.music.tracksCount(utilityTracks.length)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-music-play-all"
                disabled={utilityTracks.length === 0}
                onClick={() => onPlayAll(utilityTracks, false)}
                className="min-h-[38px] px-3.5 rounded-full bg-[#059669] hover:bg-[#10B981] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>{t.music.playAll}</span>
              </button>

              <button
                type="button"
                data-testid="btn-music-shuffle-all"
                disabled={utilityTracks.length === 0}
                onClick={() => onPlayAll(utilityTracks, true)}
                className="min-h-[38px] px-3.5 rounded-full mada-elevated hover:border-emerald-500/40 disabled:opacity-40 text-[var(--mada-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#10B981]" />
                <span>{t.music.shuffleAll}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <SmartRightScrollbar
        enabled={showScrollbar}
        resetKey={subTab}
        contentKey={`music-${subTab}-${expandedGroupId || 'none'}-${allAudio.length}-${audioPlaylists.length}-${layoutKey ?? ''}`}
        scrollbarTestId="music-tab-scrollbar"
        innerClassName={`w-full max-w-6xl mx-auto px-4 md:px-6 pt-1 ${bottomPaddingClass} space-y-1`}
      >

      {/* Library Content */}
      {allAudio.length === 0 ? (
        <div
          data-testid="music-empty-state"
          className="mada-card rounded-3xl p-8 mt-4 text-center space-y-4 border border-emerald-500/20"
        >
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
            <Music className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-sm mx-auto">
            <h3 className="text-base font-bold text-[var(--mada-text)]">
              {t.music.emptyTitle}
            </h3>
            <p className="text-xs text-[var(--mada-muted)] leading-relaxed">
              {t.music.emptySubtitle}
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-music-empty-import"
            onClick={onOpenImportModal}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
          >
            {t.video.importDirectBtn}
          </button>
        </div>
      ) : subTab === 'favorites' && sortedTracks.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm text-[var(--mada-muted)]">{t.music.emptyFavorites}</p>
        </div>
      ) : subTab === 'folders' || subTab === 'artists' ? (
        <div className="divide-y-0">
          {(subTab === 'folders' ? groupedFolders : groupedArtists).map((group) => {
            const isExpanded = expandedGroupId === group.id;
            const GroupIcon = subTab === 'folders' ? Folder : User;
            const isFolderSelected =
              subTab === 'folders' &&
              selection.mode === 'folder' &&
              selectedKeySet.has(group.id);

            return (
              <div
                key={group.id}
                className={
                  isFolderSelected
                    ? `mada-list-item my-1.5 ${emeraldHaloClass}`
                    : 'mada-list-item border-b border-[var(--mada-divider)]'
                }
              >
                <div
                  data-testid={`music-group-${group.name}`}
                  data-selected={isFolderSelected ? 'true' : 'false'}
                  onPointerDown={
                    subTab === 'folders'
                      ? (e) => startLongPress(e, group.id, 'folder')
                      : undefined
                  }
                  onPointerMove={subTab === 'folders' ? handlePointerMove : undefined}
                  onPointerUp={subTab === 'folders' ? handlePointerRelease : undefined}
                  onTouchEnd={subTab === 'folders' ? handlePointerRelease : undefined}
                  onPointerCancel={subTab === 'folders' ? handlePointerCancel : undefined}
                  onContextMenu={
                    subTab === 'folders'
                      ? (e) => handleContextMenu(e, group.id, 'folder')
                      : undefined
                  }
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={(e) =>
                      handleGuardedClick(e, group.id, () => {
                        if (subTab === 'folders' && isSelectionActive) {
                          toggleItemSelection(group.id, 'folder');
                          return;
                        }
                        onSelectExpandedGroupId(isExpanded ? null : group.id);
                      })
                    }
                    className="flex-1 min-w-0 flex items-center gap-3 text-start"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center text-[#10B981] shrink-0">
                      <GroupIcon className={subTab === 'folders' ? 'w-6 h-6' : 'w-5 h-5'} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-[var(--mada-text)] truncate">
                        {group.name}
                      </h3>
                      <p className="text-xs opacity-60 text-[var(--mada-text)] truncate">
                        {t.music.tracksCount(group.tracks.length)} •{' '}
                        <span className="tabular-nums">
                          {formatBytes(group.totalSizeBytes, language)}
                        </span>
                      </p>
                    </div>
                  </button>

                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                  ) : (
                    <ChevronEndIcon className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                  )}
                </div>

                {isExpanded && (
                  <div className="ps-3 border-t border-[var(--mada-divider)]">
                    {group.tracks.map((tr) => renderTrackRow(tr, group.tracks))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : subTab === 'playlists' ? (
        <div className="space-y-3 pt-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = creatingPlaylistName.trim();
              if (!clean) return;
              onCreateEmptyPlaylist(clean);
              setCreatingPlaylistName('');
            }}
            className="flex items-center gap-2 px-1"
          >
            <input
              type="text"
              data-testid="music-new-playlist-input"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={creatingPlaylistName}
              onChange={(e) => setCreatingPlaylistName(e.target.value)}
              placeholder={t.playlists.newPlaylistPlaceholder}
              className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl mada-elevated text-xs text-[var(--mada-text)] placeholder:text-[var(--mada-muted)]/60 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={!creatingPlaylistName.trim()}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#059669] hover:bg-[#10B981] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{t.playlists.createEmptyBtn.replace(/^\+\s*/, '')}</span>
            </button>
          </form>

          {audioPlaylists.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-xs text-[var(--mada-muted)]">{t.music.emptyPlaylists}</p>
            </div>
          ) : (
            <div>
              {audioPlaylists.map(({ playlist, tracks: plTracks }) => {
                const isExpanded = expandedGroupId === playlist.id;
                return (
                  <div key={playlist.id} className="border-b border-[var(--mada-divider)]">
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        data-testid={`music-playlist-${playlist.name}`}
                        onClick={() =>
                          onSelectExpandedGroupId(isExpanded ? null : playlist.id)
                        }
                        className="flex-1 min-w-0 flex items-center gap-3 text-start"
                      >
                        <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-[#10B981] flex items-center justify-center shrink-0">
                          <ListMusic className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-[var(--mada-text)] truncate">
                            {playlist.name}
                          </h3>
                          <p className="text-xs opacity-60 text-[var(--mada-text)] truncate">
                            {t.music.tracksCount(plTracks.length)}
                          </p>
                        </div>
                      </button>

                      {plTracks.length > 0 && (
                        <button
                          type="button"
                          aria-label={t.music.playAll}
                          onClick={() => onPlayAll(plTracks, false)}
                          className="w-9 h-9 rounded-full bg-[#059669] hover:bg-[#10B981] text-white flex items-center justify-center shrink-0"
                        >
                          <Play className="w-4 h-4 fill-white" />
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="ps-3 border-t border-[var(--mada-divider)]">
                        {plTracks.length === 0 ? (
                          <p className="px-4 py-4 text-xs text-[var(--mada-muted)]">
                            {t.music.emptyPlaylists}
                          </p>
                        ) : (
                          plTracks.map((tr) => renderTrackRow(tr, plTracks))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div data-testid="music-tracks-list" className="-mx-4 md:mx-0">
          {sortedTracks.map((tr) => renderTrackRow(tr, sortedTracks))}
        </div>
      )}
      </SmartRightScrollbar>

      {/* Confirmation / Added Banner */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[136px] start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-30 px-4 py-2 rounded-full bg-zinc-900/95 border border-emerald-500/40 text-xs font-semibold text-emerald-400 shadow-lg whitespace-nowrap pointer-events-none"
        >
          {toastMsg}
        </div>
      )}

      {/* Bottom Contextual Action Dock flush at bottom in Selection Mode (NO duplicate bottom X button) */}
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
                data-testid="action-add-playlist"
                onClick={() => onSetActiveFileModal('playlist_add')}
                className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
              >
                <ListPlus className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-center leading-tight">{t.playlists.addToPlaylist}</span>
              </button>

              {singleSelectedTrack && (
                <button
                  type="button"
                  data-testid="action-trim-audio"
                  onClick={() => {
                    const target = singleSelectedTrack;
                    onChangeSelection({ mode: null, keys: [] });
                    onOpenTrimmerForTrack(target);
                  }}
                  className="min-h-[50px] px-2 py-1.5 rounded-xl mada-elevated hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-[var(--mada-text)] transition-colors sm:flex-1"
                >
                  <Scissors className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-center leading-tight">{t.music.trimAction}</span>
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
                className="min-h-[50px] px-2 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 flex flex-col items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-rose-400 transition-colors sm:flex-1"
              >
                <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-center leading-tight">{t.fileManager.deleteAction}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Three-Dots Quick Track Options Bottom Sheet */}
      <MirvaSheet
        open={Boolean(menuTrack)}
        onClose={() => setMenuTrack(null)}
        title={menuTrack?.title || t.music.trackOptions}
        subtitle={menuTrack ? `${menuTrack.artist} • ${menuTrack.folderName}` : undefined}
        maxWidthClass="md:max-w-md"
      >
        {menuTrack && (
          <div data-testid="track-options-sheet" className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onPlayTrack(tr, false, utilityTracks);
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-sm font-semibold text-[var(--mada-text)]"
            >
              <Play className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{t.music.playInMini}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onToggleFavorite(tr.id);
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-sm font-semibold text-[var(--mada-text)]"
            >
              <Heart
                className={`w-4 h-4 shrink-0 ${
                  favoriteIds.has(menuTrack.id) ? 'fill-rose-500 text-rose-500' : 'text-[#10B981]'
                }`}
              />
              <span>
                {favoriteIds.has(menuTrack.id)
                  ? t.music.favoriteRemove
                  : t.music.favoriteAdd}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onChangeSelection({ mode: 'audio', keys: [tr.id] });
                onSetActiveFileModal('playlist_add');
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-sm font-semibold text-[var(--mada-text)]"
            >
              <ListPlus className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{t.playlists.addToPlaylist}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onOpenTrimmerForTrack(tr);
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-sm font-semibold text-[var(--mada-text)]"
            >
              <Scissors className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{t.music.trimAction}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onChangeSelection({ mode: 'audio', keys: [tr.id] });
                onSetActiveFileModal('rename');
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-sm font-semibold text-[var(--mada-text)]"
            >
              <Edit3 className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{t.fileManager.rename}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onChangeSelection({ mode: 'audio', keys: [tr.id] });
                onSetActiveFileModal('details');
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl mada-elevated hover:border-emerald-500/40 flex items-center gap-3 text-sm font-semibold text-[var(--mada-text)]"
            >
              <Info className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{t.fileManager.details}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const tr = menuTrack;
                setMenuTrack(null);
                onChangeSelection({ mode: 'audio', keys: [tr.id] });
                onSetActiveFileModal('delete');
              }}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 flex items-center gap-3 text-sm font-semibold text-rose-400"
            >
              <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{t.fileManager.deleteAction}</span>
            </button>
          </div>
        )}
      </MirvaSheet>

      {/* Music Selection Modals */}
      <RenameItemModal
        open={activeFileModal === 'rename' && Boolean(singleSelectedFolder || singleSelectedTrack)}
        isFolder={Boolean(singleSelectedFolder)}
        isAudio={Boolean(singleSelectedTrack)}
        initialValue={singleSelectedFolder?.name || singleSelectedTrack?.title || ''}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onConfirm={(nextName) => {
          if (singleSelectedFolder) {
            onRenameFolder(singleSelectedFolder.id, nextName);
          } else if (singleSelectedTrack) {
            onRenameTrack(singleSelectedTrack.id, nextName);
          }
          onChangeSelection({ mode: null, keys: [] });
        }}
      />

      <DeleteConfirmModal
        open={activeFileModal === 'delete' && selectedItems.length > 0}
        selectedCount={selection.keys.length}
        isFolders={selection.mode === 'folder'}
        isAudio
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onConfirmDelete={() => {
          const ids = new Set(selectedItems.map((m) => m.id));
          onDeleteItems(ids);
          onChangeSelection({ mode: null, keys: [] });
        }}
      />

      <ItemDetailsModal
        open={activeFileModal === 'details' && Boolean(detailsSummary)}
        details={detailsSummary}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
      />

      <AddToPlaylistModal
        open={activeFileModal === 'playlist_add' && selectedItems.length > 0}
        selectedVideoIds={selectedItems.map((m) => m.id)}
        playlists={playlists}
        language={language}
        onClose={() => onSetActiveFileModal(null)}
        onAddToExisting={(playlistId, itemIds) => {
          const target = playlists.find((p) => p.id === playlistId);
          onAddToExistingPlaylist(playlistId, itemIds);
          onChangeSelection({ mode: null, keys: [] });
          if (target) {
            setToastMsg(t.playlists.addedToast(target.name));
            window.setTimeout(() => setToastMsg(null), 2400);
          }
        }}
        onCreateAndAdd={(name, itemIds) => {
          onCreatePlaylistAndAdd(name, itemIds);
          onChangeSelection({ mode: null, keys: [] });
          setToastMsg(t.playlists.addedToast(name));
          window.setTimeout(() => setToastMsg(null), 2400);
        }}
      />
    </section>
  );
});
