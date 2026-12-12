import { AudioDspState, EqualizerPresetId } from '../types/media';

export const EQ_BAND_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_BAND_LABELS = ['60Hz', '230Hz', '910Hz', '3.6kHz', '14kHz'] as const;

export const EQ_PRESET_BANDS: Record<
  Exclude<EqualizerPresetId, 'custom'>,
  { bands: [number, number, number, number, number]; bassBoostDb: number; preampDb: number }
> = {
  normal: { bands: [0, 0, 0, 0, 0], bassBoostDb: 0, preampDb: 0 },
  deep_bass: { bands: [7, 4, 0, 1, 2], bassBoostDb: 8, preampDb: -1 },
  lecture_clarity: { bands: [-4, -1, 5, 6, 3], bassBoostDb: 0, preampDb: 2 },
  surround: { bands: [3, 1, -2, 4, 6], bassBoostDb: 3, preampDb: 1 },
};

export const DEFAULT_AUDIO_DSP_STATE: AudioDspState = {
  preset: 'normal',
  bands: [0, 0, 0, 0, 0],
  bassBoostDb: 0,
  stereoPan: 0,
  preampDb: 0,
};

export function applyEqPreset(
  preset: Exclude<EqualizerPresetId, 'custom'>,
  prevPan: number = 0
): AudioDspState {
  const cfg = EQ_PRESET_BANDS[preset];
  return {
    preset,
    bands: [...cfg.bands] as [number, number, number, number, number],
    bassBoostDb: cfg.bassBoostDb,
    stereoPan: prevPan,
    preampDb: cfg.preampDb,
  };
}

export function roundToTenthSecond(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  return Math.round(sec * 10) / 10;
}

export function clampTrimRange(
  startSec: number,
  endSec: number,
  totalDurationSec: number
): { startSec: number; endSec: number } {
  const safeTotal = Math.max(0.1, roundToTenthSecond(totalDurationSec));
  const clampedStart = Math.max(0, Math.min(roundToTenthSecond(startSec), safeTotal - 0.1));
  const clampedEnd = Math.max(
    roundToTenthSecond(clampedStart + 0.1),
    Math.min(roundToTenthSecond(endSec), safeTotal)
  );
  return {
    startSec: roundToTenthSecond(clampedStart),
    endSec: roundToTenthSecond(clampedEnd),
  };
}

/**
 * Encodes multi-channel PCM float samples into a standard 16-bit PCM WAV Blob/Uint8Array
 * sliced to exact 0.1s start/end boundaries.
 */
export function encodePcmChannelsToWavBytes(
  channels: Float32Array[],
  sampleRate: number,
  startSec: number,
  endSec: number
): Uint8Array {
  const numChannels = Math.max(1, channels.length);
  const totalSamples = channels[0]?.length || 0;
  const startSample = Math.max(0, Math.min(totalSamples - 1, Math.floor(startSec * sampleRate)));
  const endSample = Math.max(
    startSample + 1,
    Math.min(totalSamples, Math.ceil(endSec * sampleRate))
  );
  const frameCount = Math.max(1, endSample - startSample);

  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Audio format = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const sampleIndex = startSample + i;
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channels[ch]?.[sampleIndex] ?? 0;
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

export function createWavBlobFromAudioBuffer(
  audioBuffer: AudioBuffer,
  startSec: number,
  endSec: number
): Blob {
  const channels: Float32Array[] = [];
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }
  const bytes = encodePcmChannelsToWavBytes(
    channels,
    audioBuffer.sampleRate,
    startSec,
    endSec
  );
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
}

export function buildWaveformPeaks(
  channels: Float32Array[],
  barCount: number = 64
): number[] {
  const data = channels[0];
  if (!data || data.length === 0) {
    return Array.from({ length: barCount }, () => 0.25);
  }
  const blockSize = Math.max(1, Math.floor(data.length / barCount));
  const rawPeaks: number[] = [];
  let globalMax = 0;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    let maxAmp = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(data[j]);
      if (abs > maxAmp) maxAmp = abs;
    }
    rawPeaks.push(maxAmp);
    if (maxAmp > globalMax) globalMax = maxAmp;
  }

  const safeMax = globalMax > 0.0001 ? globalMax : 1;
  // Detect nearly flat constant-amplitude sine/tone signals and add subtle RMS-style dynamic visual cadence
  const minRaw = Math.min(...rawPeaks);
  const isUniformTone = globalMax > 0.0001 && globalMax - minRaw < globalMax * 0.08;

  return rawPeaks.map((amp, idx) => {
    if (isUniformTone) {
      const wave = 0.52 + 0.34 * Math.abs(Math.sin(idx * 0.45 + 0.4));
      return Math.round(wave * 100) / 100;
    }
    const normalized = amp / safeMax;
    return Math.max(0.16, Math.min(0.96, normalized * 0.92));
  });
}
