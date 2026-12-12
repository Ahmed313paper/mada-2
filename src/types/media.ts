export type AppTheme = 'oled' | 'dark' | 'light';
export type AppLanguage = 'ar' | 'en';
export type AppTab = 'video' | 'music' | 'settings';

export type MediaKind = 'video' | 'audio';

export type PinAccentColor = 'emerald' | 'cyan' | 'amber' | 'rose';

export interface PinAccentMeta {
  id: PinAccentColor;
  hex: string;
  labelAr: string;
  labelEn: string;
}

export const PIN_ACCENT_COLORS: PinAccentMeta[] = [
  { id: 'emerald', hex: '#10B981', labelAr: 'زمردي', labelEn: 'Emerald' },
  { id: 'cyan', hex: '#0EA5E9', labelAr: 'سماوي', labelEn: 'Cyan' },
  { id: 'amber', hex: '#F59E0B', labelAr: 'كهرماني', labelEn: 'Amber' },
  { id: 'rose', hex: '#F43F5E', labelAr: 'وردي', labelEn: 'Rose' },
];

export type PinnedFolderMap = Record<string, PinAccentColor>;

export type SortField = 'name' | 'size' | 'duration' | 'date';
export type SortDirection = 'asc' | 'desc';

export interface SortConfig {
  field: SortField;
  direction: SortDirection;
}

export type AspectRatioMode = 'fit' | 'fill' | 'stretch' | 'crop';
export type LongPressBoostSpeed = 1.5 | 2.0 | 2.5 | 3.0;
export type DoubleTapSeekSec = 5 | 10 | 15 | 30;

export interface PlayerGestureSettings {
  leftDragLowersVolume: boolean;
  longPressSpeed: LongPressBoostSpeed;
  doubleTapSeekSec: DoubleTapSeekSec;
  autoResumeEnabled: boolean;
  headsetPauseOnDisconnect: boolean;
  showHiddenAndNomedia: boolean;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export type MusicSubTab = 'all' | 'folders' | 'artists' | 'playlists' | 'favorites';

export type AudioRepeatMode = 'off' | 'all' | 'one';

export type EqualizerPresetId =
  | 'normal'
  | 'deep_bass'
  | 'lecture_clarity'
  | 'surround'
  | 'custom';

export interface AudioDspState {
  preset: EqualizerPresetId;
  bands: [number, number, number, number, number]; // dB (-12 to +12) for 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
  bassBoostDb: number; // 0 to 12 dB
  stereoPan: number; // -1 (L) to +1 (R)
  preampDb: number; // -12 to +12 dB
}

export interface MediaItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  folderName: string;
  folderPath: string;
  durationMs: number;
  sizeBytes: number;
  dateAdded: number;
  uri: string;
  contentUri?: string;
  filePath?: string;
  mimeType: string;
  kind: MediaKind;
  isStream?: boolean;
  isSample?: boolean;
  hasNomedia?: boolean;
  posterGradient?: string;
  thumbnailUri?: string;
  artworkUri?: string;
  artworkFilePath?: string;
  defaultLrc?: string;
  defaultSrt?: string;
}

export interface MediaFolder {
  id: string;
  folderName: string;
  folderPath: string;
  items: MediaItem[];
  videoCount: number;
  totalSizeBytes: number;
  totalDurationMs: number;
  latestDateAdded: number;
  previewUri?: string;
  posterGradient?: string;
}

export interface VideoPlaylist {
  id: string;
  name: string;
  videoIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ResumePlaybackState {
  mediaId: string;
  title: string;
  uri: string;
  folderPath: string;
  positionSec: number;
  durationSec: number;
  playbackRate: number;
  subtitlesEnabled: boolean;
  subtitleOffsetSec?: number;
  audioDelaySec?: number;
  updatedAt: number;
  isStream?: boolean;
  mimeType?: string;
}

export interface MiniPlayerState {
  item: MediaItem;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  playbackRate: number;
  mode: 'audio' | 'background-video';
}
