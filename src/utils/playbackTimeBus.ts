import { useEffect, useState } from 'react';

export interface AudioPlaybackSnapshot {
  trackId: string | null;
  positionSec: number;
  durationSec: number;
}

type Listener = (snapshot: AudioPlaybackSnapshot) => void;

class PlaybackTimeBus {
  private snapshot: AudioPlaybackSnapshot = {
    trackId: null,
    positionSec: 0,
    durationSec: 1,
  };

  private listeners = new Set<Listener>();

  getSnapshot(): AudioPlaybackSnapshot {
    return this.snapshot;
  }

  publish(trackId: string | null, positionSec: number, durationSec?: number): void {
    const nextDuration =
      durationSec !== undefined && Number.isFinite(durationSec) && durationSec > 0
        ? durationSec
        : this.snapshot.durationSec;
    const nextPos = Number.isFinite(positionSec) && positionSec >= 0 ? positionSec : 0;

    if (
      this.snapshot.trackId === trackId &&
      Math.abs(this.snapshot.positionSec - nextPos) < 0.04 &&
      Math.abs(this.snapshot.durationSec - nextDuration) < 0.04
    ) {
      return;
    }

    this.snapshot = {
      trackId,
      positionSec: nextPos,
      durationSec: Math.max(0.2, nextDuration),
    };

    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  reset(): void {
    this.snapshot = {
      trackId: null,
      positionSec: 0,
      durationSec: 1,
    };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const audioPlaybackBus = new PlaybackTimeBus();

export interface NativeAudioStateDetail {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  trackId: string;
  ended: boolean;
}

/**
 * Subscribes to native Android MadaAudioService 250ms state broadcasts ('mada:nativeAudioState'),
 * automatically feeding live playback position/duration into audioPlaybackBus for zero-lag leaf UI updates.
 */
export function subscribeNativeAudioState(
  onState: (detail: NativeAudioStateDetail) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const handler = (event: Event) => {
    const detail = (event as CustomEvent<Partial<NativeAudioStateDetail>>).detail;
    if (!detail || typeof detail.trackId !== 'string') return;
    const normalized: NativeAudioStateDetail = {
      isPlaying: Boolean(detail.isPlaying),
      currentTime:
        typeof detail.currentTime === 'number' && Number.isFinite(detail.currentTime)
          ? Math.max(0, detail.currentTime)
          : 0,
      duration:
        typeof detail.duration === 'number' && Number.isFinite(detail.duration)
          ? Math.max(0, detail.duration)
          : 0,
      trackId: detail.trackId,
      ended: Boolean(detail.ended),
    };
    if (normalized.trackId) {
      audioPlaybackBus.publish(
        normalized.trackId,
        normalized.currentTime,
        normalized.duration > 0 ? normalized.duration : undefined
      );
    }
    onState(normalized);
  };

  window.addEventListener('mada:nativeAudioState', handler);
  return () => {
    window.removeEventListener('mada:nativeAudioState', handler);
  };
}

/**
 * Leaf hook that subscribes to high-frequency audio time updates without
 * triggering re-renders in parent App/list components.
 */
export function useAudioPlaybackTime(
  active: boolean,
  trackId: string | null | undefined,
  fallbackPositionSec: number,
  fallbackDurationSec: number
): { positionSec: number; durationSec: number } {
  const [time, setTime] = useState<{ positionSec: number; durationSec: number }>(() => {
    const snap = audioPlaybackBus.getSnapshot();
    if (trackId && snap.trackId === trackId) {
      return {
        positionSec: snap.positionSec,
        durationSec: Math.max(0.2, snap.durationSec),
      };
    }
    return {
      positionSec: fallbackPositionSec,
      durationSec: Math.max(0.2, fallbackDurationSec),
    };
  });

  useEffect(() => {
    const snap = audioPlaybackBus.getSnapshot();
    if (trackId && snap.trackId === trackId) {
      setTime({
        positionSec: snap.positionSec,
        durationSec: Math.max(0.2, snap.durationSec),
      });
    } else {
      setTime({
        positionSec: fallbackPositionSec,
        durationSec: Math.max(0.2, fallbackDurationSec),
      });
    }

    if (!active || !trackId) return;

    return audioPlaybackBus.subscribe((next) => {
      if (next.trackId === trackId) {
        setTime({
          positionSec: next.positionSec,
          durationSec: Math.max(0.2, next.durationSec),
        });
      }
    });
  }, [active, trackId, fallbackPositionSec, fallbackDurationSec]);

  return time;
}
