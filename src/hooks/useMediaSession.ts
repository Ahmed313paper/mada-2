import { useEffect, useRef } from 'react';
import { MediaItem } from '../types/media';

interface UseMediaSessionParams {
  enabled?: boolean;
  activeItem: MediaItem | null;
  isPlaying: boolean;
  headsetPauseOnDisconnect: boolean;
  seekStepSec?: number;
  onPlay: () => void;
  onPause: () => void;
  onSeekBy?: (deltaSec: number) => void;
  onNext?: () => void;
  onPrev?: () => void;
  onHeadsetDisconnectPause?: () => void;
}

export function useMediaSession({
  enabled = true,
  activeItem,
  isPlaying,
  headsetPauseOnDisconnect,
  seekStepSec = 10,
  onPlay,
  onPause,
  onSeekBy,
  onNext,
  onPrev,
  onHeadsetDisconnectPause,
}: UseMediaSessionParams) {
  const callbacksRef = useRef({
    onPlay,
    onPause,
    onSeekBy,
    onNext,
    onPrev,
    onHeadsetDisconnectPause,
    seekStepSec,
  });
  callbacksRef.current = {
    onPlay,
    onPause,
    onSeekBy,
    onNext,
    onPrev,
    onHeadsetDisconnectPause,
    seekStepSec,
  };

  // MediaSession Metadata + Lockscreen Action Handlers
  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    if (!activeItem) {
      ms.playbackState = 'none';
      return;
    }

    if (typeof MediaMetadata !== 'undefined') {
      try {
        ms.metadata = new MediaMetadata({
          title: activeItem.title,
          artist: activeItem.artist || 'MIRVA • ميرفا',
          album: activeItem.folderName || 'مَدى — MADA',
          artwork: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      } catch {
        // Ignore browsers restricting MediaMetadata construction
      }
    }

    ms.playbackState = isPlaying ? 'playing' : 'paused';

    const trySetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action on current browser
      }
    };

    trySetHandler('play', () => callbacksRef.current.onPlay());
    trySetHandler('pause', () => callbacksRef.current.onPause());
    trySetHandler('seekbackward', (details) => {
      const step = details.seekOffset ?? callbacksRef.current.seekStepSec;
      callbacksRef.current.onSeekBy?.(-Math.abs(step));
    });
    trySetHandler('seekforward', (details) => {
      const step = details.seekOffset ?? callbacksRef.current.seekStepSec;
      callbacksRef.current.onSeekBy?.(Math.abs(step));
    });
    trySetHandler('nexttrack', callbacksRef.current.onNext ? () => callbacksRef.current.onNext?.() : null);
    trySetHandler('previoustrack', callbacksRef.current.onPrev ? () => callbacksRef.current.onPrev?.() : null);

    return () => {
      trySetHandler('play', null);
      trySetHandler('pause', null);
      trySetHandler('seekbackward', null);
      trySetHandler('seekforward', null);
      trySetHandler('nexttrack', null);
      trySetHandler('previoustrack', null);
    };
  }, [enabled, activeItem?.id, activeItem?.title, activeItem?.artist, activeItem?.folderName, isPlaying]);

  // Headset / Audio Output Disconnect Auto-Pause
  const lastAudioOutputCountRef = useRef<number | null>(null);

  useEffect(() => {
    if (
      !enabled ||
      !headsetPauseOnDisconnect ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return;
    }

    let cancelled = false;

    const readAudioOutputCount = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        return devices.filter((d) => d.kind === 'audiooutput').length;
      } catch {
        return null;
      }
    };

    void readAudioOutputCount().then((count) => {
      if (!cancelled && count !== null) {
        lastAudioOutputCountRef.current = count;
      }
    });

    const handleDeviceChange = async () => {
      const nextCount = await readAudioOutputCount();
      if (cancelled || nextCount === null) return;
      const prevCount = lastAudioOutputCountRef.current;
      lastAudioOutputCountRef.current = nextCount;
      if (prevCount !== null && nextCount < prevCount && activeItem && isPlaying) {
        callbacksRef.current.onPause();
        callbacksRef.current.onHeadsetDisconnectPause?.();
      }
    };

    navigator.mediaDevices.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      cancelled = true;
      navigator.mediaDevices.removeEventListener?.('devicechange', handleDeviceChange);
    };
  }, [enabled, headsetPauseOnDisconnect, activeItem?.id, isPlaying]);
}
