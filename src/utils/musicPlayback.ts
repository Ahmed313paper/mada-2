import { AudioDspState, AudioRepeatMode, MediaItem } from '../types/media';
import { resolveSmartPreviousAction } from './playerControls';

export type AudioRowTapOutcome =
  | 'toggle-select'
  | 'open-now-playing'
  | 'play-in-mini';

/**
 * Pure two-step tap state resolver:
 * - In selection mode: toggle item selection
 * - 2nd tap on the active track: slide open full-screen Now Playing view
 * - 1st tap on any inactive track: immediately start playing & dock Mini-Player
 */
export function resolveAudioRowTapAction(
  activeTrackId: string | undefined,
  tappedTrackId: string,
  isSelectionActive: boolean
): AudioRowTapOutcome {
  if (isSelectionActive) {
    return 'toggle-select';
  }
  if (activeTrackId && activeTrackId === tappedTrackId) {
    return 'open-now-playing';
  }
  return 'play-in-mini';
}

/**
 * Builds an ordered or shuffled playback queue of track IDs,
 * ensuring an explicitly chosen startTrackId appears first when shuffling.
 */
export function buildMusicPlayQueue(
  tracks: Pick<MediaItem, 'id'>[],
  startTrackId?: string,
  shuffle: boolean = false,
  rng: () => number = Math.random
): string[] {
  const uniqueIds = Array.from(new Set(tracks.map((t) => t.id)));
  if (uniqueIds.length === 0) return [];

  if (!shuffle) {
    if (!startTrackId || !uniqueIds.includes(startTrackId)) {
      return uniqueIds;
    }
    return uniqueIds;
  }

  const remaining = startTrackId
    ? uniqueIds.filter((id) => id !== startTrackId)
    : [...uniqueIds];

  for (let i = remaining.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = remaining[i];
    remaining[i] = remaining[j];
    remaining[j] = tmp;
  }

  if (startTrackId && uniqueIds.includes(startTrackId)) {
    return [startTrackId, ...remaining];
  }
  return remaining;
}

export function resolveNextTrackInQueue(
  queueIds: string[],
  currentTrackId: string,
  repeatMode: AudioRepeatMode
): { nextId: string | null; restartCurrent: boolean } {
  if (queueIds.length === 0) {
    return { nextId: null, restartCurrent: false };
  }
  if (repeatMode === 'one') {
    return { nextId: currentTrackId, restartCurrent: true };
  }
  const idx = queueIds.indexOf(currentTrackId);
  if (idx < 0) {
    return { nextId: queueIds[0], restartCurrent: false };
  }
  if (idx + 1 < queueIds.length) {
    return { nextId: queueIds[idx + 1], restartCurrent: false };
  }
  if (repeatMode === 'all') {
    return { nextId: queueIds[0], restartCurrent: false };
  }
  return { nextId: null, restartCurrent: false };
}

export function resolvePrevTrackInQueue(
  queueIds: string[],
  currentTrackId: string,
  positionSec: number,
  repeatMode: AudioRepeatMode
): { prevId: string | null; restartCurrent: boolean } {
  if (queueIds.length === 0) {
    return { prevId: null, restartCurrent: false };
  }
  const idx = queueIds.indexOf(currentTrackId);
  const hasPrev = idx > 0 || (repeatMode === 'all' && queueIds.length > 1);
  const action = resolveSmartPreviousAction(positionSec, hasPrev);

  if (action === 'restart') {
    return { prevId: currentTrackId, restartCurrent: true };
  }
  if (idx > 0) {
    return { prevId: queueIds[idx - 1], restartCurrent: false };
  }
  if (repeatMode === 'all' && queueIds.length > 0) {
    return { prevId: queueIds[queueIds.length - 1], restartCurrent: false };
  }
  return { prevId: currentTrackId, restartCurrent: true };
}

export function cycleRepeatMode(current: AudioRepeatMode): AudioRepeatMode {
  if (current === 'off') return 'all';
  if (current === 'all') return 'one';
  return 'off';
}

export function isDspModified(
  dspState: AudioDspState,
  playbackRate: number,
  loopA: number | null,
  loopB: number | null
): boolean {
  if (dspState.preset !== 'normal') return true;
  if (dspState.bassBoostDb !== 0 || dspState.stereoPan !== 0 || dspState.preampDb !== 0) {
    return true;
  }
  if (dspState.bands.some((b) => b !== 0)) return true;
  if (Math.abs(playbackRate - 1) > 0.01) return true;
  if (loopA !== null || loopB !== null) return true;
  return false;
}
