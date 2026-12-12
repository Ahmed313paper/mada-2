import { useCallback, useEffect, useRef } from 'react';
import { AudioDspState } from '../types/media';
import { EQ_BAND_FREQUENCIES } from '../utils/audioWavTrimmer';
import { AUDIO_FADE_DURATION_SEC } from '../utils/playerControls';

interface DspNodes {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  preampGain: GainNode;
  bassFilter: BiquadFilterNode;
  eqFilters: BiquadFilterNode[];
  panner: StereoPannerNode;
  fadeGain: GainNode;
}

export function useAudioDsp(
  audioRef: React.RefObject<HTMLAudioElement | null>,
  dspState: AudioDspState,
  active: boolean
) {
  const nodesRef = useRef<DspNodes | null>(null);
  const boundElRef = useRef<HTMLAudioElement | null>(null);
  const pauseTimerRef = useRef<number | null>(null);

  const ensureNodes = useCallback(() => {
    const el = audioRef.current;
    if (!el) return null;
    if (nodesRef.current && boundElRef.current === el) {
      return nodesRef.current;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);
      const preampGain = ctx.createGain();
      const bassFilter = ctx.createBiquadFilter();
      bassFilter.type = 'lowshelf';
      bassFilter.frequency.value = 95;

      const eqFilters = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : idx === EQ_BAND_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        return filter;
      });

      const panner = ctx.createStereoPanner();
      const fadeGain = ctx.createGain();
      fadeGain.gain.value = 1;

      source.connect(preampGain);
      preampGain.connect(bassFilter);
      let chainHead: AudioNode = bassFilter;
      for (const f of eqFilters) {
        chainHead.connect(f);
        chainHead = f;
      }
      chainHead.connect(panner);
      panner.connect(fadeGain);
      fadeGain.connect(ctx.destination);

      nodesRef.current = { ctx, source, preampGain, bassFilter, eqFilters, panner, fadeGain };
      boundElRef.current = el;
      return nodesRef.current;
    } catch {
      return null;
    }
  }, [audioRef]);

  useEffect(() => {
    if (!active) return;
    const nodes = ensureNodes();
    if (!nodes) return;

    if (nodes.ctx.state === 'suspended') {
      nodes.ctx.resume().catch(() => undefined);
    }

    // Convert dB (-12..+12) to linear gain
    const linearPreamp = Math.pow(10, dspState.preampDb / 20);
    nodes.preampGain.gain.setTargetAtTime(linearPreamp, nodes.ctx.currentTime, 0.015);
    nodes.bassFilter.gain.setTargetAtTime(dspState.bassBoostDb, nodes.ctx.currentTime, 0.015);
    nodes.eqFilters.forEach((filter, idx) => {
      filter.gain.setTargetAtTime(dspState.bands[idx] ?? 0, nodes.ctx.currentTime, 0.015);
    });
    nodes.panner.pan.setTargetAtTime(
      Math.max(-1, Math.min(1, dspState.stereoPan)),
      nodes.ctx.currentTime,
      0.015
    );
  }, [active, dspState, ensureNodes]);

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
      }
    };
  }, []);

  const resumeContext = useCallback(() => {
    const nodes = ensureNodes();
    if (nodes && nodes.ctx.state === 'suspended') {
      nodes.ctx.resume().catch(() => undefined);
    }
  }, [ensureNodes]);

  const fadeInAndPlay = useCallback(
    async (el: HTMLAudioElement) => {
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
      const nodes = ensureNodes();
      if (nodes) {
        if (nodes.ctx.state === 'suspended') {
          await nodes.ctx.resume().catch(() => undefined);
        }
        const now = nodes.ctx.currentTime;
        nodes.fadeGain.gain.cancelScheduledValues(now);
        nodes.fadeGain.gain.setValueAtTime(0.001, now);
        nodes.fadeGain.gain.linearRampToValueAtTime(1.0, now + AUDIO_FADE_DURATION_SEC);
      }
      return el.play();
    },
    [ensureNodes]
  );

  const fadeOutAndPause = useCallback(
    (el: HTMLAudioElement) => {
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
      const nodes = nodesRef.current;
      if (nodes && nodes.ctx.state === 'running' && !el.paused) {
        const now = nodes.ctx.currentTime;
        nodes.fadeGain.gain.cancelScheduledValues(now);
        nodes.fadeGain.gain.setValueAtTime(Math.max(0.001, nodes.fadeGain.gain.value), now);
        nodes.fadeGain.gain.linearRampToValueAtTime(0.0001, now + AUDIO_FADE_DURATION_SEC);
        pauseTimerRef.current = window.setTimeout(() => {
          pauseTimerRef.current = null;
          el.pause();
          // Reset gain cleanly after pause settles
          if (nodesRef.current) {
            const t = nodesRef.current.ctx.currentTime;
            nodesRef.current.fadeGain.gain.setValueAtTime(1.0, t);
          }
        }, Math.round(AUDIO_FADE_DURATION_SEC * 1000));
      } else {
        el.pause();
      }
    },
    []
  );

  return { resumeContext, fadeInAndPlay, fadeOutAndPause };
}
