import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Disc3,
  Folder,
  Heart,
  Music,
  Pause,
  Play,
  Sliders,
  User,
} from 'lucide-react';
import {
  AppLanguage,
  MediaItem,
  MusicSubTab,
  SortConfig,
} from '../types/media';
import { getTranslations } from '../utils/i18n';
import { formatBytes, formatDuration } from '../utils/mediaLogic';
import { isMediaItemNew } from '../utils/libraryFilters';
import {
  filterAudioTracks,
  groupAudioTracks,
  sortAudioTracks,
} from '../utils/musicGrouping';

interface MusicTabProps {
  tracks: MediaItem[];
  activeTrackId?: string;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  sortConfig: SortConfig;
  language: AppLanguage;
  onPlayTrack: (track: MediaItem, openStudio?: boolean) => void;
  onToggleFavorite: (trackId: string) => void;
  onOpenStudio: () => void;
  onOpenImportModal: () => void;
}

export const MusicTab: React.FC<MusicTabProps> = ({
  tracks,
  activeTrackId,
  isPlaying,
  favoriteIds,
  sortConfig,
  language,
  onPlayTrack,
  onToggleFavorite,
  onOpenStudio,
  onOpenImportModal,
}) => {
  const t = getTranslations(language);
  const [subTab, setSubTab] = useState<MusicSubTab>('all');
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);

  const filtered = filterAudioTracks(tracks, subTab, favoriteIds);
  const sortedTracks = sortAudioTracks(filtered, sortConfig, language);
  const grouped =
    subTab === 'folders' || subTab === 'artists'
      ? groupAudioTracks(filtered, subTab, sortConfig, language)
      : [];

  const renderTrackRow = (track: MediaItem) => {
    const isCurrent = track.id === activeTrackId;
    const isFav = favoriteIds.has(track.id);
    const isNew = isMediaItemNew(track.dateAdded);

    return (
      <div
        key={track.id}
        data-testid={`audio-track-${track.id}`}
        className={`mada-card rounded-2xl p-3 flex items-center gap-3 transition-colors ${
          isCurrent ? 'border-emerald-500/60 bg-emerald-500/5' : 'hover:border-emerald-500/40'
        }`}
      >
        <button
          type="button"
          onClick={() => onPlayTrack(track, true)}
          className="flex-1 min-w-0 flex items-center gap-3.5 text-start focus-visible:outline-2 focus-visible:outline-emerald-500 rounded-xl"
        >
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              isCurrent
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-500/15 text-emerald-500'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="w-5 h-5 fill-white" />
            ) : isCurrent ? (
              <Play className="w-5 h-5 fill-white" />
            ) : (
              <Disc3 className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-[var(--mada-text)] truncate">
                {track.title}
              </h3>
              {isNew && (
                <span
                  data-testid={`badge-new-${track.id}`}
                  className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[10px] font-bold shrink-0"
                >
                  {t.video.newBadge}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[var(--mada-muted)] truncate">
              <span className="truncate">{track.artist}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num shrink-0">
                {formatDuration(track.durationMs)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num shrink-0">
                {formatBytes(track.sizeBytes, language)}
              </span>
            </div>
          </div>
        </button>

        <button
          type="button"
          data-testid={`fav-track-${track.id}`}
          aria-label={isFav ? t.music.favoriteRemove : t.music.favoriteAdd}
          onClick={() => onToggleFavorite(track.id)}
          className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
            isFav
              ? 'text-rose-500 bg-rose-500/10'
              : 'text-[var(--mada-muted)] hover:text-rose-400'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
        </button>
      </div>
    );
  };

  return (
    <section className="space-y-4" aria-label={t.tabs.music}>
      {/* Sub-Navigation Tabs: All / Folders / Artists / Favorites (+ Studio button when active) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl mada-elevated w-full max-w-xl">
          {(
            [
              { id: 'all' as MusicSubTab, label: t.music.subTabs.all },
              { id: 'folders' as MusicSubTab, label: t.music.subTabs.folders },
              { id: 'artists' as MusicSubTab, label: t.music.subTabs.artists },
              { id: 'favorites' as MusicSubTab, label: t.music.subTabs.favorites },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`music-subtab-${tab.id}`}
                onClick={() => {
                  setSubTab(tab.id);
                  setExpandedGroupId(null);
                }}
                className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-[var(--mada-muted)] hover:text-[var(--mada-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTrackId && (
          <button
            type="button"
            data-testid="btn-open-music-studio"
            onClick={onOpenStudio}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors shrink-0"
          >
            <Sliders className="w-4 h-4" />
            <span>{t.music.openStudio}</span>
          </button>
        )}
      </div>

      {/* Content */}
      {tracks.length === 0 ? (
        <div
          data-testid="music-empty-state"
          className="mada-card rounded-3xl p-8 text-center space-y-4 border border-emerald-500/20"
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
        <div className="mada-card rounded-3xl p-8 text-center">
          <p className="text-sm text-[var(--mada-muted)]">{t.music.emptyFavorites}</p>
        </div>
      ) : subTab === 'folders' || subTab === 'artists' ? (
        <div className="space-y-3">
          {grouped.map((group) => {
            const isExpanded = expandedGroupId === group.id;
            const GroupIcon = subTab === 'folders' ? Folder : User;
            return (
              <div key={group.id} className="mada-card rounded-2xl overflow-hidden">
                <button
                  type="button"
                  data-testid={`music-group-${group.name}`}
                  onClick={() => setExpandedGroupId(isExpanded ? null : group.id)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-start hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <GroupIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[var(--mada-text)] truncate">
                        {group.name}
                      </h3>
                      <p className="text-xs text-[var(--mada-muted)] truncate">
                        {t.music.tracksCount(group.tracks.length)} ·{' '}
                        <span className="font-mono-num">
                          {formatBytes(group.totalSizeBytes, language)}
                        </span>
                      </p>
                    </div>
                  </div>
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--mada-muted)] shrink-0" />
                  )}
                </button>
                {isExpanded && (
                  <div className="px-3 pb-3 pt-1 space-y-2 border-t border-[var(--mada-border)]">
                    {group.tracks.map(renderTrackRow)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sortedTracks.map(renderTrackRow)}
        </div>
      )}
    </section>
  );
};
