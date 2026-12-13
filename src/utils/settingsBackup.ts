import {
  AppLanguage,
  AppTheme,
  AudioDspState,
  MediaItem,
  PinAccentColor,
  PinnedFolderMap,
  PlayerGestureSettings,
  ResumePlaybackState,
  SortConfig,
  VideoPlaylist,
} from '../types/media';
import { DEFAULT_AUDIO_DSP_STATE } from './audioWavTrimmer';

export type DevicePlatform = 'Android' | 'iOS' | 'Desktop';

export const MADA_APP_VERSION = 'v2.5';
export const MADA_SEMVER = '2.5.0';
export const MADA_PACKAGE_ID = 'com.mirva.mada';
export const MADA_PUBLIC_URL = 'https://mada-six.vercel.app/';
export const MADA_OFFICIAL_URL = MADA_PUBLIC_URL;
export const MIRVA_ECOSYSTEM_URL = 'https://mirvax.vercel.app/';
export const MADA_GITHUB_RELEASES_API =
  'https://api.github.com/repos/Ahmed313paper/project/releases?per_page=100';
export const MADA_APK_RELEASE_URL =
  'https://github.com/Ahmed313paper/project/releases/download/v12222/mada.apk';

/**
 * Compares a remote release tag (e.g. "v2.5", "v2.4.1", "2.4.0") against the current semver.
 * Returns true strictly when remoteVersion > currentSemver.
 */
export function isRemoteVersionNewer(remoteTag: string, currentSemver: string = MADA_SEMVER): boolean {
  const parse = (raw: string): [number, number, number] => {
    const cleaned = raw.trim().replace(/^v/i, '').split('-')[0];
    const parts = cleaned.split('.').map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const [rMaj, rMin, rPat] = parse(remoteTag);
  const [cMaj, cMin, cPat] = parse(currentSemver);
  if (rMaj !== cMaj) return rMaj > cMaj;
  if (rMin !== cMin) return rMin > cMin;
  return rPat > cPat;
}

export interface MadaBackupPayload {
  schema: 'mada-mirva-backup-v1';
  exportedAt: string;
  appVersion: string;
  theme: AppTheme;
  language: AppLanguage;
  pinnedFolders: PinnedFolderMap;
  sortConfig: SortConfig;
  gestureSettings: PlayerGestureSettings;
  favoriteIds: string[];
  dspState: AudioDspState;
  hiddenFolderPaths?: string[];
  videoPlaylists?: VideoPlaylist[];
  resumeState: ResumePlaybackState | null;
}

export function detectDevicePlatform(userAgent?: string): DevicePlatform {
  const ua = (
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();

  if (/android/.test(ua)) {
    return 'Android';
  }
  if (/iphone|ipad|ipod/.test(ua)) {
    return 'iOS';
  }
  return 'Desktop';
}

export function computeLocalLibraryStats(items: MediaItem[]): {
  totalFiles: number;
  videoCount: number;
  audioCount: number;
  totalBytes: number;
} {
  let videoCount = 0;
  let audioCount = 0;
  let totalBytes = 0;

  for (const item of items) {
    if (item.isStream) continue;
    if (item.kind === 'video') videoCount += 1;
    else if (item.kind === 'audio') audioCount += 1;
    totalBytes += Math.max(0, item.sizeBytes || 0);
  }

  return {
    totalFiles: videoCount + audioCount,
    videoCount,
    audioCount,
    totalBytes,
  };
}

export function serializeMadaBackup(input: Omit<MadaBackupPayload, 'schema' | 'exportedAt' | 'appVersion'>): string {
  const payload: MadaBackupPayload = {
    schema: 'mada-mirva-backup-v1',
    exportedAt: new Date().toISOString(),
    appVersion: MADA_SEMVER,
    ...input,
  };
  return JSON.stringify(payload, null, 2);
}

const VALID_THEMES: AppTheme[] = ['oled', 'dark', 'light'];
const VALID_LANGS: AppLanguage[] = ['ar', 'en'];
const VALID_PIN_COLORS: PinAccentColor[] = ['emerald', 'cyan', 'amber', 'rose'];

export function parseMadaBackup(rawJson: string): {
  valid: boolean;
  data?: MadaBackupPayload;
  error?: 'empty' | 'invalid_json' | 'invalid_schema';
} {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { valid: false, error: 'empty' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { valid: false, error: 'invalid_json' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'invalid_schema' };
  }

  const obj = parsed as Partial<MadaBackupPayload>;
  if (obj.schema !== 'mada-mirva-backup-v1') {
    return { valid: false, error: 'invalid_schema' };
  }

  const sanitizedPinned: PinnedFolderMap = {};
  if (obj.pinnedFolders && typeof obj.pinnedFolders === 'object') {
    for (const [folderPath, color] of Object.entries(obj.pinnedFolders)) {
      if (typeof folderPath === 'string' && VALID_PIN_COLORS.includes(color as PinAccentColor)) {
        sanitizedPinned[folderPath] = color as PinAccentColor;
      }
    }
  }

  const theme: AppTheme = VALID_THEMES.includes(obj.theme as AppTheme)
    ? (obj.theme as AppTheme)
    : 'oled';
  const language: AppLanguage = VALID_LANGS.includes(obj.language as AppLanguage)
    ? (obj.language as AppLanguage)
    : 'ar';

  const boostCandidates = [1.5, 2.0, 2.5, 3.0] as const;
  const skipCandidates = [5, 10, 15, 30] as const;
  const rawG = obj.gestureSettings;
  const gestureSettings: PlayerGestureSettings = {
    leftDragLowersVolume: Boolean(rawG?.leftDragLowersVolume),
    longPressSpeed: boostCandidates.includes(rawG?.longPressSpeed as 1.5 | 2 | 2.5 | 3)
      ? (rawG!.longPressSpeed as 1.5 | 2 | 2.5 | 3)
      : 2.0,
    doubleTapSeekSec: skipCandidates.includes(rawG?.doubleTapSeekSec as 5 | 10 | 15 | 30)
      ? (rawG!.doubleTapSeekSec as 5 | 10 | 15 | 30)
      : 10,
    autoResumeEnabled: rawG?.autoResumeEnabled !== false,
    headsetPauseOnDisconnect: rawG?.headsetPauseOnDisconnect !== false,
    showHiddenAndNomedia: Boolean(rawG?.showHiddenAndNomedia),
  };

  const rawDsp = obj.dspState;
  const dspState: AudioDspState =
    rawDsp && Array.isArray(rawDsp.bands) && rawDsp.bands.length === 5
      ? {
          preset: rawDsp.preset || 'normal',
          bands: rawDsp.bands.map((b) =>
            Math.max(-12, Math.min(12, Number(b) || 0))
          ) as [number, number, number, number, number],
          bassBoostDb: Math.max(0, Math.min(12, Number(rawDsp.bassBoostDb) || 0)),
          stereoPan: Math.max(-1, Math.min(1, Number(rawDsp.stereoPan) || 0)),
          preampDb: Math.max(-12, Math.min(12, Number(rawDsp.preampDb) || 0)),
        }
      : DEFAULT_AUDIO_DSP_STATE;

  const favoriteIds = Array.isArray(obj.favoriteIds)
    ? obj.favoriteIds.filter((id): id is string => typeof id === 'string')
    : [];

  const hiddenFolderPaths = Array.isArray(obj.hiddenFolderPaths)
    ? obj.hiddenFolderPaths.filter((p): p is string => typeof p === 'string')
    : undefined;

  const videoPlaylists = Array.isArray(obj.videoPlaylists)
    ? obj.videoPlaylists.filter(
        (pl): pl is VideoPlaylist =>
          Boolean(pl && typeof pl.id === 'string' && typeof pl.name === 'string' && Array.isArray(pl.videoIds))
      )
    : undefined;

  const sortConfig: SortConfig =
    obj.sortConfig &&
    ['name', 'size', 'duration', 'date'].includes(obj.sortConfig.field) &&
    ['asc', 'desc'].includes(obj.sortConfig.direction)
      ? obj.sortConfig
      : { field: 'date', direction: 'desc' };

  const resumeState =
    obj.resumeState &&
    typeof obj.resumeState === 'object' &&
    typeof obj.resumeState.mediaId === 'string' &&
    typeof obj.resumeState.uri === 'string'
      ? obj.resumeState
      : null;

  return {
    valid: true,
    data: {
      schema: 'mada-mirva-backup-v1',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : MADA_SEMVER,
      theme,
      language,
      pinnedFolders: sanitizedPinned,
      sortConfig,
      gestureSettings,
      favoriteIds,
      dspState,
      ...(hiddenFolderPaths ? { hiddenFolderPaths } : {}),
      ...(videoPlaylists ? { videoPlaylists } : {}),
      resumeState,
    },
  };
}
