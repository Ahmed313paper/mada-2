import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { MediaItem, MediaKind } from '../types/media';
import {
  extractFolderFromRelativePath,
  filterValidMediaDuration,
  MIN_MEDIA_DURATION_MS,
} from '../utils/mediaLogic';
import {
  saveMediaFilesToStore,
  SaveMediaEntry,
} from '../utils/persistentMediaStore';

export interface NativeMediaRecord {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  folderName: string;
  folderPath: string;
  filePath?: string;
  durationMs: number;
  sizeBytes: number;
  dateAdded: number;
  uri: string;
  contentUri?: string;
  thumbnailUri?: string;
  artworkUri?: string;
  artworkFilePath?: string;
  mimeType: string;
  kind?: MediaKind;
}

export interface NativeMusicSessionPayload {
  title: string;
  artist?: string;
  album?: string;
  durationMs: number;
  positionMs: number;
  isPlaying: boolean;
  speed?: number;
  artworkPath?: string;
  hasNext?: boolean;
  hasPrev?: boolean;
}

export interface NativeMusicActionEvent {
  action: 'play' | 'pause' | 'next' | 'previous' | 'seekto' | 'stop';
  positionMs?: number;
}

export interface NativeAudioLoadPayload {
  trackId: string;
  path?: string;
  contentUri?: string;
  uri?: string;
  title: string;
  artist?: string;
  album?: string;
  artworkUri?: string;
  startTime?: number;
  duration?: number;
  playbackRate?: number;
  hasNext?: boolean;
  hasPrev?: boolean;
}

export interface NativeAudioStateEvent {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  trackId: string;
  ended: boolean;
}

export interface ExternalMediaPayload {
  uri: string;
  playableUri?: string;
  contentUri?: string;
  filePath?: string;
  displayName: string;
  title?: string;
  artist?: string;
  channel?: string;
  sourceApp?: string;
  mimeType: string;
  sizeBytes: number;
  durationMs?: number;
  thumbnailUri?: string;
  lyricsText?: string;
  subtitleText?: string;
  mediaType: 'video' | 'audio';
  receivedAt?: number;
}

export interface ApkDownloadProgressEvent {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface NativeVideoPlayerPayload {
  contentUri?: string;
  filePath?: string;
  uri?: string;
  title?: string;
  mimeType?: string;
  startTimeSec?: number;
  playbackRate?: number;
  subtitleUri?: string;
  subtitleText?: string;
  trackId?: string;
}

export interface NativeVideoPlayerResult {
  closed: boolean;
  ok: boolean;
  positionSec?: number;
  durationSec?: number;
  playbackRate?: number;
  ended?: boolean;
  trackId?: string;
  error?: string;
}

export interface MadaMediaStorePluginInterface {
  scanAllMedia(): Promise<{
    items: NativeMediaRecord[];
    totalCount: number;
    scannedAt: number;
  }>;
  setScreenOrientation?(options: {
    orientation: 'landscape' | 'portrait' | 'unlock';
  }): Promise<{ orientation: string }>;
  setImmersiveMode?(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  moveToTrash?(options: {
    id?: string;
    filePath?: string;
    uri?: string;
    contentUri?: string;
    displayName?: string;
  }): Promise<{
    moved: boolean;
    deletedFromDevice?: boolean;
    needsAllFilesPermission?: boolean;
    mode: 'staged' | 'metadata-hide';
    originalPath: string;
    contentUri?: string;
    stagedPath?: string;
    trashPath: string;
    uri: string;
  }>;
  restoreFromTrash?(options: {
    trashPath?: string;
    originalPath?: string;
  }): Promise<{
    restored: boolean;
    filePath: string;
    uri: string;
    contentUri?: string;
  }>;
  permanentlyDeleteMedia?(options: {
    trashPath?: string;
    originalPath?: string;
    uri?: string;
    contentUri?: string;
  }): Promise<{
    deleted: boolean;
  }>;
  getDeviceVolume?(): Promise<{
    level: number;
    maxLevel: number;
    percent: number;
  }>;
  setDeviceVolume?(options: { percent: number }): Promise<{
    level: number;
    maxLevel: number;
    percent: number;
  }>;
  requestNotificationPermission?(): Promise<{ granted: boolean }>;
  hasAllFilesAccess?(): Promise<{ granted: boolean }>;
  requestAllFilesAccess?(): Promise<{ granted: boolean }>;
  consumePendingExternalMedia?(): Promise<{ media: ExternalMediaPayload | null }>;
  nativeAudioLoadAndPlay?(options: NativeAudioLoadPayload): Promise<{ started: boolean }>;
  nativeAudioPause?(): Promise<{ paused: boolean }>;
  nativeAudioResume?(): Promise<{ resumed: boolean }>;
  nativeAudioSeek?(options: { time: number }): Promise<{ time: number }>;
  nativeAudioSetRate?(options: { rate: number }): Promise<{ rate: number }>;
  nativeAudioStop?(): Promise<{ stopped: boolean }>;
  updateMusicMediaSession?(options: NativeMusicSessionPayload): Promise<{ active: boolean }>;
  clearMusicMediaSession?(): Promise<{ cleared: boolean }>;
  vibrateOnce?(): Promise<void>;
  triggerHaptic?(): Promise<void>;
  downloadAndInstallApk?(options: { url: string; version: string }): Promise<{
    started?: boolean;
    needsInstallPermission?: boolean;
    filePath?: string;
  }>;
  openNativeVideoPlayer?(options: NativeVideoPlayerPayload): Promise<NativeVideoPlayerResult>;
  openInSystemPlayer?(options: {
    contentUri?: string;
    filePath?: string;
    uri?: string;
    mimeType?: string;
  }): Promise<{ opened: boolean }>;
  finishActivity?(): Promise<void>;
  exitApp?(): Promise<void>;
  addListener?(
    eventName: 'musicMediaAction',
    listenerFunc: (event: NativeMusicActionEvent) => void
  ): Promise<PluginListenerHandle>;
  deleteMedia?(options: { uris: string[] }): Promise<{ deletedCount: number }>;
  deleteMediaFile?(options: { filePath?: string; uri?: string }): Promise<{
    deleted: boolean;
    filePath: string;
  }>;
  renameMediaFile?(options: {
    filePath?: string;
    uri?: string;
    newTitle: string;
  }): Promise<{
    success: boolean;
    filePath: string;
    uri: string;
    title: string;
  }>;
  moveMediaFile?(options: {
    filePath?: string;
    uri?: string;
    targetFolderPath: string;
  }): Promise<{
    success: boolean;
    filePath: string;
    uri: string;
    folderPath: string;
    folderName: string;
  }>;
  copyMediaFile?(options: {
    filePath?: string;
    uri?: string;
    targetFolderPath: string;
  }): Promise<{
    success: boolean;
    filePath: string;
    uri: string;
    folderPath: string;
    folderName: string;
  }>;
}

const MadaMediaStore = registerPlugin<MadaMediaStorePluginInterface>('MadaMediaStore');

export interface ScanResult {
  items: MediaItem[];
  source: 'capacitor-mediastore' | 'web-local';
  scannedAt: number;
}

export function isNativeAndroidOrIOS(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function inferMediaKind(mimeType: string, titleOrPath: string): MediaKind {
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  const lower = titleOrPath.toLowerCase();
  if (/\.(mp3|wav|flac|aac|ogg|m4a|opus|wma)$/.test(lower)) return 'audio';
  return 'video';
}

export async function scanDeviceMedia(): Promise<ScanResult> {
  if (isNativeAndroidOrIOS()) {
    const response = await MadaMediaStore.scanAllMedia();
    const mapped: MediaItem[] = (response.items || []).map((rec) => {
      const kind: MediaKind = rec.kind || inferMediaKind(rec.mimeType || '', rec.uri || rec.title);
      return {
        id: String(rec.id),
        title: rec.title || 'Untitled',
        artist: rec.artist || 'Unknown',
        album: rec.album || rec.folderName || 'Media',
        folderName: rec.folderName || 'Media',
        folderPath: rec.folderPath || '/Storage',
        filePath: rec.filePath,
        durationMs: Number(rec.durationMs) || 0,
        sizeBytes: Number(rec.sizeBytes) || 0,
        dateAdded: Number(rec.dateAdded) || Math.floor(Date.now() / 1000),
        uri: Capacitor.convertFileSrc(rec.uri),
        contentUri: rec.contentUri,
        thumbnailUri: rec.thumbnailUri ? Capacitor.convertFileSrc(rec.thumbnailUri) : undefined,
        artworkUri: rec.artworkUri ? Capacitor.convertFileSrc(rec.artworkUri) : undefined,
        artworkFilePath: rec.artworkFilePath,
        mimeType: rec.mimeType || (kind === 'video' ? 'video/mp4' : 'audio/mpeg'),
        kind,
      };
    });
    return {
      items: filterValidMediaDuration(mapped),
      source: 'capacitor-mediastore',
      scannedAt: response.scannedAt || Date.now(),
    };
  }

  return {
    items: [],
    source: 'web-local',
    scannedAt: Date.now(),
  };
}

export async function setNativeScreenOrientation(
  orientation: 'landscape' | 'portrait' | 'unlock'
): Promise<void> {
  if (isNativeAndroidOrIOS() && typeof MadaMediaStore.setScreenOrientation === 'function') {
    try {
      await MadaMediaStore.setScreenOrientation({ orientation });
    } catch {
      // Fall through to web Screen Orientation API fallback
    }
  }

  try {
    const orientationApi = (
      typeof screen !== 'undefined' ? screen.orientation : undefined
    ) as unknown as {
      lock?: (o: string) => Promise<void>;
      unlock?: () => void;
    };
    if (orientation === 'unlock') {
      orientationApi?.unlock?.();
    } else if (typeof orientationApi?.lock === 'function') {
      await orientationApi.lock(orientation).catch(() => undefined);
    }
  } catch {
    // Ignore unsupported web orientation API
  }
}

export async function setNativeImmersiveMode(enabled: boolean): Promise<void> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.setImmersiveMode !== 'function') {
    return;
  }
  try {
    await MadaMediaStore.setImmersiveMode({ enabled });
  } catch {
    // Ignore unsupported immersive mode errors
  }
}

export async function moveNativeMediaToTrash(options: {
  id: string;
  filePath?: string;
  uri: string;
  contentUri?: string;
  displayName?: string;
}): Promise<{
  moved: boolean;
  deletedFromDevice?: boolean;
  needsAllFilesPermission?: boolean;
  cancelled?: boolean;
  mode: 'staged' | 'metadata-hide';
  originalPath: string;
  contentUri?: string;
  stagedPath?: string;
  trashPath: string;
  uri: string;
}> {
  const fallback = {
    moved: false,
    deletedFromDevice: false,
    needsAllFilesPermission: false,
    cancelled: false,
    mode: 'metadata-hide' as const,
    originalPath: options.filePath || '',
    contentUri: options.contentUri,
    stagedPath: '',
    trashPath: '',
    uri: options.uri,
  };

  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.moveToTrash !== 'function' ||
    (!options.filePath && !options.contentUri && options.uri.startsWith('blob:'))
  ) {
    return fallback;
  }

  try {
    const res = await MadaMediaStore.moveToTrash({
      id: options.id,
      filePath: options.filePath,
      uri: options.uri,
      contentUri: options.contentUri,
      displayName: options.displayName,
    });
    const resolvedTrashPath = res.stagedPath || res.trashPath || '';
    return {
      moved: Boolean(res.moved),
      deletedFromDevice: Boolean(res.deletedFromDevice ?? res.moved),
      needsAllFilesPermission: Boolean(res.needsAllFilesPermission),
      cancelled: false,
      mode: res.mode === 'staged' ? 'staged' : 'metadata-hide',
      originalPath: res.originalPath || options.filePath || '',
      contentUri: res.contentUri || options.contentUri,
      stagedPath: resolvedTrashPath,
      trashPath: resolvedTrashPath,
      uri: res.uri ? Capacitor.convertFileSrc(res.uri) : options.uri,
    };
  } catch (err) {
    const code = (err as { code?: string; message?: string })?.code || '';
    const msg = (err as { message?: string })?.message || '';
    if (code === 'USER_CANCELLED' || msg.includes('USER_CANCELLED') || msg.toLowerCase().includes('cancelled')) {
      return {
        ...fallback,
        cancelled: true,
      };
    }
    return fallback;
  }
}

export async function restoreNativeMediaFromTrash(options: {
  trashPath?: string;
  originalPath?: string;
}): Promise<{ restored: boolean; filePath: string; uri: string; contentUri?: string }> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.restoreFromTrash !== 'function') {
    return {
      restored: true,
      filePath: options.originalPath || '',
      uri: '',
    };
  }

  try {
    const res = await MadaMediaStore.restoreFromTrash({
      trashPath: options.trashPath || '',
      originalPath: options.originalPath || '',
    });
    return {
      restored: Boolean(res.restored),
      filePath: res.filePath || options.originalPath || '',
      uri: res.uri ? Capacitor.convertFileSrc(res.uri) : '',
      contentUri: res.contentUri,
    };
  } catch {
    return {
      restored: false,
      filePath: options.originalPath || '',
      uri: '',
    };
  }
}

export async function permanentlyDeleteNativeMedia(options: {
  trashPath?: string;
  originalPath?: string;
  uri?: string;
  contentUri?: string;
}): Promise<boolean> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.permanentlyDeleteMedia !== 'function') {
    return false;
  }
  if (!options.trashPath && !options.originalPath && !options.contentUri && options.uri?.startsWith('blob:')) {
    return false;
  }

  try {
    const res = await MadaMediaStore.permanentlyDeleteMedia({
      trashPath: options.trashPath || '',
      originalPath: options.originalPath || '',
      uri: options.uri || '',
      contentUri: options.contentUri || '',
    });
    return Boolean(res.deleted);
  } catch {
    return false;
  }
}

export interface NativeDeviceVolumeResult {
  level: number;
  maxLevel: number;
  percent: number;
}

export async function getNativeDeviceVolume(): Promise<NativeDeviceVolumeResult | null> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.getDeviceVolume !== 'function') {
    return null;
  }
  try {
    const res = await MadaMediaStore.getDeviceVolume();
    return {
      level: Number(res.level) || 0,
      maxLevel: Math.max(1, Number(res.maxLevel) || 15),
      percent: Math.max(0, Math.min(100, Math.round(Number(res.percent) || 0))),
    };
  } catch {
    return null;
  }
}

export async function setNativeDeviceVolume(percent: number): Promise<NativeDeviceVolumeResult | null> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.setDeviceVolume !== 'function') {
    return null;
  }
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  try {
    const res = await MadaMediaStore.setDeviceVolume({ percent: clamped });
    return {
      level: Number(res.level) || 0,
      maxLevel: Math.max(1, Number(res.maxLevel) || 15),
      percent: Math.max(0, Math.min(100, Math.round(Number(res.percent) || clamped))),
    };
  } catch {
    return null;
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.requestNotificationPermission !== 'function'
  ) {
    return true;
  }
  try {
    const res = await MadaMediaStore.requestNotificationPermission();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function hasNativeAllFilesAccess(): Promise<boolean> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.hasAllFilesAccess !== 'function'
  ) {
    return true;
  }
  try {
    const res = await MadaMediaStore.hasAllFilesAccess();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function requestNativeAllFilesAccess(): Promise<boolean> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.requestAllFilesAccess !== 'function'
  ) {
    return true;
  }
  try {
    const res = await MadaMediaStore.requestAllFilesAccess();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function consumePendingExternalMedia(): Promise<ExternalMediaPayload | null> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.consumePendingExternalMedia !== 'function'
  ) {
    return null;
  }
  try {
    const res = await MadaMediaStore.consumePendingExternalMedia();
    if (!res || !res.media || typeof res.media.uri !== 'string' || !res.media.uri) {
      return null;
    }
    return res.media;
  } catch {
    return null;
  }
}

export function convertExternalUriToPlayableSrc(uri: string): string {
  const trimmed = (uri || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  try {
    return Capacitor.convertFileSrc(trimmed);
  } catch {
    return trimmed;
  }
}

export async function nativeAudioLoadAndPlay(
  payload: NativeAudioLoadPayload
): Promise<boolean> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.nativeAudioLoadAndPlay !== 'function'
  ) {
    return false;
  }
  try {
    const res = await MadaMediaStore.nativeAudioLoadAndPlay(payload);
    return Boolean(res.started);
  } catch {
    return false;
  }
}

export async function nativeAudioPause(): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.nativeAudioPause !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.nativeAudioPause();
  } catch {
    // Ignore native audio pause errors
  }
}

export async function nativeAudioResume(): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.nativeAudioResume !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.nativeAudioResume();
  } catch {
    // Ignore native audio resume errors
  }
}

export async function nativeAudioSeek(timeSec: number): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.nativeAudioSeek !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.nativeAudioSeek({ time: Math.max(0, timeSec) });
  } catch {
    // Ignore native audio seek errors
  }
}

export async function nativeAudioSetRate(rate: number): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.nativeAudioSetRate !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.nativeAudioSetRate({ rate });
  } catch {
    // Ignore native audio rate errors
  }
}

export async function nativeAudioStop(): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.nativeAudioStop !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.nativeAudioStop();
  } catch {
    // Ignore native audio stop errors
  }
}

export async function updateNativeMusicMediaSession(
  payload: NativeMusicSessionPayload
): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.updateMusicMediaSession !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.updateMusicMediaSession(payload);
  } catch {
    // Ignore native session update errors
  }
}

export async function clearNativeMusicMediaSession(): Promise<void> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.clearMusicMediaSession !== 'function'
  ) {
    return;
  }
  try {
    await MadaMediaStore.clearMusicMediaSession();
  } catch {
    // Ignore native session clear errors
  }
}

export async function vibrateOnceNative(): Promise<void> {
  if (!isNativeAndroidOrIOS()) return;
  try {
    if (typeof MadaMediaStore.vibrateOnce === 'function') {
      await MadaMediaStore.vibrateOnce();
      return;
    }
    if (typeof MadaMediaStore.triggerHaptic === 'function') {
      await MadaMediaStore.triggerHaptic();
    }
  } catch {
    // Never fall back to navigator.vibrate() on native Capacitor (avoids WebView double-buzz)
  }
}

export async function triggerNativeHaptic(): Promise<void> {
  if (isNativeAndroidOrIOS()) {
    await vibrateOnceNative();
    return;
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(18);
    }
  } catch {
    // Ignore unsupported web vibration API
  }
}

export async function downloadAndInstallNativeApk(
  url: string,
  version: string
): Promise<{ started: boolean; needsInstallPermission?: boolean; error?: string }> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.downloadAndInstallApk !== 'function') {
    return { started: false, error: 'Native installer unavailable' };
  }
  try {
    const res = await MadaMediaStore.downloadAndInstallApk({ url, version });
    return {
      started: Boolean(res.started),
      needsInstallPermission: Boolean(res.needsInstallPermission),
    };
  } catch (err) {
    return {
      started: false,
      error: err instanceof Error ? err.message : 'APK download failed',
    };
  }
}

export function subscribeApkDownloadProgress(
  listener: (event: ApkDownloadProgressEvent) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<Partial<ApkDownloadProgressEvent>>).detail;
    if (!detail || typeof detail.progress !== 'number') return;
    listener({
      progress: Math.max(0, Math.min(100, Math.round(detail.progress))),
      downloadedBytes: Number(detail.downloadedBytes) || 0,
      totalBytes: Number(detail.totalBytes) || 0,
    });
  };
  window.addEventListener('mada:apkDownloadProgress', handler);
  return () => {
    window.removeEventListener('mada:apkDownloadProgress', handler);
  };
}

export async function openNativeVideoPlayer(
  options: NativeVideoPlayerPayload
): Promise<NativeVideoPlayerResult | null> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.openNativeVideoPlayer !== 'function'
  ) {
    return null;
  }
  try {
    return await MadaMediaStore.openNativeVideoPlayer(options);
  } catch {
    return null;
  }
}

export async function openVideoInSystemPlayer(options: {
  contentUri?: string;
  filePath?: string;
  uri?: string;
  mimeType?: string;
}): Promise<boolean> {
  if (
    !isNativeAndroidOrIOS() ||
    typeof MadaMediaStore.openInSystemPlayer !== 'function'
  ) {
    return false;
  }
  try {
    const res = await MadaMediaStore.openInSystemPlayer(options);
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function finishNativeActivity(): Promise<void> {
  if (isNativeAndroidOrIOS() && typeof MadaMediaStore.finishActivity === 'function') {
    try {
      await MadaMediaStore.finishActivity();
      return;
    } catch {
      // Fall through to exitNativeApp
    }
  }
  await exitNativeApp();
}

export async function exitNativeApp(): Promise<void> {
  if (isNativeAndroidOrIOS() && typeof MadaMediaStore.exitApp === 'function') {
    try {
      await MadaMediaStore.exitApp();
      return;
    } catch {
      // Fall through to Capacitor App / window.close fallback
    }
  }

  if (isNativeAndroidOrIOS()) {
    try {
      const mod = await import('@capacitor/app');
      if (typeof mod.App?.exitApp === 'function') {
        await mod.App.exitApp();
        return;
      }
    } catch {
      // Fall through to window.close
    }
  }

  try {
    window.close();
  } catch {
    // Ignore browser window.close() restrictions
  }
}

export function subscribeNativeMusicMediaActions(
  listener: (event: NativeMusicActionEvent) => void
): () => void {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.addListener !== 'function') {
    return () => undefined;
  }
  let active = true;
  let handle: PluginListenerHandle | null = null;

  void MadaMediaStore.addListener('musicMediaAction', (event) => {
    if (active) listener(event);
  })
    .then((resolved) => {
      if (!active) {
        void resolved.remove();
      } else {
        handle = resolved;
      }
    })
    .catch(() => undefined);

  return () => {
    active = false;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

export async function deleteNativeMediaFiles(
  targets: Array<{ filePath?: string; uri: string }>
): Promise<number> {
  if (!isNativeAndroidOrIOS() || targets.length === 0) {
    return 0;
  }
  if (typeof MadaMediaStore.deleteMediaFile === 'function') {
    let deletedCount = 0;
    for (const target of targets) {
      if (!target.filePath && target.uri.startsWith('blob:')) continue;
      try {
        const res = await MadaMediaStore.deleteMediaFile({
          filePath: target.filePath,
          uri: target.uri,
        });
        if (res.deleted) deletedCount++;
      } catch {
        // Ignore individual file permission failures
      }
    }
    return deletedCount;
  }
  if (typeof MadaMediaStore.deleteMedia === 'function') {
    try {
      const res = await MadaMediaStore.deleteMedia({
        uris: targets.map((t) => t.filePath || t.uri),
      });
      return res.deletedCount || 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

export async function deleteNativeMediaUris(uris: string[]): Promise<number> {
  return deleteNativeMediaFiles(uris.map((uri) => ({ uri })));
}

export async function renameNativeMediaFile(
  target: { filePath?: string; uri: string },
  newTitle: string
): Promise<void> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.renameMediaFile !== 'function') {
    return;
  }
  if (!target.filePath && target.uri.startsWith('blob:')) return;
  try {
    await MadaMediaStore.renameMediaFile({
      filePath: target.filePath,
      uri: target.uri,
      newTitle,
    });
  } catch {
    // Graceful fallback when storage denies rename
  }
}

export async function moveNativeMediaFiles(
  targets: Array<{ filePath?: string; uri: string }>,
  targetFolderPath: string
): Promise<void> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.moveMediaFile !== 'function') {
    return;
  }
  for (const target of targets) {
    if (!target.filePath && target.uri.startsWith('blob:')) continue;
    try {
      await MadaMediaStore.moveMediaFile({
        filePath: target.filePath,
        uri: target.uri,
        targetFolderPath,
      });
    } catch {
      // Ignore failures cleanly
    }
  }
}

export async function copyNativeMediaFiles(
  targets: Array<{ filePath?: string; uri: string }>,
  targetFolderPath: string
): Promise<void> {
  if (!isNativeAndroidOrIOS() || typeof MadaMediaStore.copyMediaFile !== 'function') {
    return;
  }
  for (const target of targets) {
    if (!target.filePath && target.uri.startsWith('blob:')) continue;
    try {
      await MadaMediaStore.copyMediaFile({
        filePath: target.filePath,
        uri: target.uri,
        targetFolderPath,
      });
    } catch {
      // Ignore failures cleanly
    }
  }
}

function probeMediaDurationMs(objectUrl: string, kind: MediaKind): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';

    const cleanup = () => {
      el.onloadedmetadata = null;
      el.onerror = null;
      el.src = '';
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(1000); // fallback when codec metadata probe isn't supported in headless mode
    }, 1500);

    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const sec = Number.isFinite(el.duration) ? el.duration : 1;
      cleanup();
      resolve(Math.round(sec * 1000));
    };

    el.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(1000);
    };

    el.src = objectUrl;
  });
}

export async function importLocalMediaFiles(
  fileList: FileList | File[],
  overrideFolderName?: string
): Promise<MediaItem[]> {
  const files = Array.from(fileList);
  const mediaFiles = files.filter((file) => {
    const mime = file.type || '';
    if (mime.startsWith('video/') || mime.startsWith('audio/')) return true;
    return /\.(mp4|mkv|webm|mov|avi|m4v|mp3|wav|flac|aac|ogg|m4a|opus)$/i.test(file.name);
  });

  const imported: MediaItem[] = [];
  const entriesToPersist: SaveMediaEntry[] = [];

  for (let i = 0; i < mediaFiles.length; i++) {
    const file = mediaFiles[i];
    const mimeType = file.type || (/\.(mp3|wav|flac|aac|ogg|m4a|opus)$/i.test(file.name) ? 'audio/mpeg' : 'video/mp4');
    const kind = inferMediaKind(mimeType, file.name);
    const objectUrl = URL.createObjectURL(file);
    const durationMs = await probeMediaDurationMs(objectUrl, kind);

    if (durationMs < MIN_MEDIA_DURATION_MS) {
      URL.revokeObjectURL(objectUrl);
      continue;
    }

    const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const { folderName, folderPath } = relPath
      ? extractFolderFromRelativePath(relPath, overrideFolderName || 'Imported Media')
      : {
          folderName: overrideFolderName || (kind === 'video' ? 'Imported Videos' : 'Imported Music'),
          folderPath: `/${overrideFolderName || (kind === 'video' ? 'Imported Videos' : 'Imported Music')}`,
        };

    const title = file.name.replace(/\.[^/.]+$/, '');
    const item: MediaItem = {
      id: `local-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      artist: 'Local Device',
      album: folderName,
      folderName,
      folderPath,
      durationMs,
      sizeBytes: file.size,
      dateAdded: Math.floor((file.lastModified || Date.now()) / 1000),
      uri: objectUrl,
      mimeType,
      kind,
      posterGradient: 'from-emerald-950 via-zinc-900 to-zinc-950',
    };
    imported.push(item);
    entriesToPersist.push({ item, blob: file });
  }

  if (entriesToPersist.length > 0) {
    await saveMediaFilesToStore(entriesToPersist);
  }

  return imported;
}

interface FSADirectoryHandle {
  name: string;
  values(): AsyncIterable<FSAFileSystemHandle>;
}

interface FSAFileSystemHandle {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
}

export async function pickFolderWithFileSystemAccess(): Promise<{
  supported: boolean;
  items: MediaItem[];
  cancelled?: boolean;
}> {
  const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FSADirectoryHandle> })
    .showDirectoryPicker;

  if (typeof picker !== 'function') {
    return { supported: false, items: [] };
  }

  try {
    const dirHandle = await picker();
    const collectedFiles: File[] = [];

    for await (const entry of dirHandle.values()) {
      if (entry.kind === 'file' && entry.getFile) {
        const file = await entry.getFile();
        collectedFiles.push(file);
      }
    }

    const items = await importLocalMediaFiles(collectedFiles, dirHandle.name);
    return { supported: true, items };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return { supported: true, items: [], cancelled: isAbort };
  }
}
