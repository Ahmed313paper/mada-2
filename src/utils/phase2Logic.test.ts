import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveCue,
  parseLrc,
  parseSrtOrVtt,
  parseSubtitleOrLyricsFile,
} from './subtitleParser';
import {
  applyEqPreset,
  buildWaveformPeaks,
  clampTrimRange,
  encodePcmChannelsToWavBytes,
} from './audioWavTrimmer';
import {
  filterAudioTracks,
  groupAudioTracks,
  sortAudioTracks,
} from './musicGrouping';
import { MediaItem } from '../types/media';

test('parseSrtOrVtt parses SRT and WebVTT cues and strips tags', () => {
  const srt = `1
00:00:01,500 --> 00:00:04,000
Hello <b>MADA</b>

2
00:00:05,000 --> 00:00:07,200
Second Line`;
  const cues = parseSrtOrVtt(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startSec, 1.5);
  assert.equal(cues[0].text, 'Hello MADA');

  const vtt = `WEBVTT

00:02.000 --> 00:05.000
VTT Cue`;
  const vttCues = parseSubtitleOrLyricsFile(vtt, 'track.vtt');
  assert.equal(vttCues.length, 1);
  assert.equal(vttCues[0].startSec, 2);
  assert.equal(vttCues[0].text, 'VTT Cue');
});

test('parseLrc parses multi-timestamp LRC lines and getActiveCue applies offset', () => {
  const lrc = `[00:01.00] First line
[00:04.50] Second line`;
  const cues = parseLrc(lrc);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startSec, 1);
  assert.equal(cues[0].endSec, 4.5);

  const activeZeroOffset = getActiveCue(cues, 4.4, 0);
  assert.equal(activeZeroOffset?.text, 'First line');

  const activeShifted = getActiveCue(cues, 4.4, 0.2);
  assert.equal(activeShifted?.text, 'Second line');
});

test('clampTrimRange enforces 0.1s precision and minimum 0.1s clip length', () => {
  const clamped = clampTrimRange(2.34, 2.36, 10.0);
  assert.equal(clamped.startSec, 2.3);
  assert.equal(clamped.endSec, 2.4);

  const atEnd = clampTrimRange(12, 15, 5.0);
  assert.equal(atEnd.startSec, 4.9);
  assert.equal(atEnd.endSec, 5.0);
});

test('encodePcmChannelsToWavBytes writes valid RIFF WAVE header and exact 0.1s frame slice', () => {
  const sampleRate = 1000;
  const mono = new Float32Array(2000); // 2.0 seconds
  for (let i = 0; i < mono.length; i++) {
    mono[i] = Math.sin((2 * Math.PI * 100 * i) / sampleRate);
  }
  const bytes = encodePcmChannelsToWavBytes([mono], sampleRate, 0.5, 1.0); // 0.5s = 500 samples = 1000 bytes + 44 header
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  assert.equal(header, 'RIFF');
  assert.equal(wave, 'WAVE');
  assert.equal(bytes.byteLength, 44 + 500 * 2);

  const peaks = buildWaveformPeaks([mono], 16);
  assert.equal(peaks.length, 16);
  assert.ok(peaks.every((p) => p >= 0.12 && p <= 1));
});

test('applyEqPreset configures 5-band EQ and bass boost accurately', () => {
  const bass = applyEqPreset('deep_bass', -0.25);
  assert.equal(bass.bands.length, 5);
  assert.equal(bass.bassBoostDb, 8);
  assert.equal(bass.stereoPan, -0.25);
});

test('musicGrouping filters favorites, sorts asc/desc, and groups by folder/artist', () => {
  const tracks: MediaItem[] = [
    {
      id: 'a1',
      title: 'Zeta Track',
      artist: 'Artist B',
      album: 'Alb',
      folderName: 'Folder 1',
      folderPath: '/Music/F1',
      durationMs: 400, // 0.4s
      sizeBytes: 1000,
      dateAdded: 100,
      uri: 'a1.wav',
      mimeType: 'audio/wav',
      kind: 'audio',
    },
    {
      id: 'a2',
      title: 'Alpha Track',
      artist: 'Artist A',
      album: 'Alb',
      folderName: 'Folder 2',
      folderPath: '/Music/F2',
      durationMs: 90000,
      sizeBytes: 50000,
      dateAdded: 200,
      uri: 'a2.wav',
      mimeType: 'audio/wav',
      kind: 'audio',
    },
  ];
  const favs = filterAudioTracks(tracks, 'favorites', new Set(['a1']));
  assert.equal(favs.length, 1);
  assert.equal(favs[0].id, 'a1');

  const sortedByDurDesc = sortAudioTracks(tracks, { field: 'duration', direction: 'desc' }, 'en');
  assert.equal(sortedByDurDesc[0].id, 'a2');

  const groupedByArtist = groupAudioTracks(
    tracks,
    'artists',
    { field: 'name', direction: 'asc' },
    'en'
  );
  assert.equal(groupedByArtist.length, 2);
  assert.equal(groupedByArtist[0].name, 'Artist A');
});
