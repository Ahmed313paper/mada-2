import { SubtitleCue } from '../types/media';

function parseTimeTagToSec(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]) || 0;
    const m = Number(parts[1]) || 0;
    const s = Number(parts[2]) || 0;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = Number(parts[0]) || 0;
    const s = Number(parts[1]) || 0;
    return m * 60 + s;
  }
  return Number(clean) || 0;
}

export function parseSrtOrVtt(content: string): SubtitleCue[] {
  if (!content || !content.trim()) return [];
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT[^\n]*\n?/i, '');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const lines = blocks[i]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const [rawStart, rawEndPart] = timeLine.split('-->');
    if (!rawStart || !rawEndPart) continue;

    const rawEnd = rawEndPart.trim().split(/\s+/)[0];
    const startSec = parseTimeTagToSec(rawStart);
    const endSec = Math.max(startSec + 0.2, parseTimeTagToSec(rawEnd));
    const text = lines
      .slice(timeLineIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (text) {
      cues.push({
        id: `cue-${cues.length + 1}`,
        startSec,
        endSec,
        text,
      });
    }
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

export function parseLrc(content: string): SubtitleCue[] {
  if (!content || !content.trim()) return [];
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const parsed: { timeSec: number; text: string }[] = [];
  const tagRegex = /\[(\d{1,3}):(\d{2}(?:[.,]\d{1,3})?)\]/g;

  for (const line of lines) {
    const matches = [...line.matchAll(tagRegex)];
    if (matches.length === 0) continue;
    const text = line.replace(tagRegex, '').trim();
    if (!text) continue;

    for (const match of matches) {
      const mins = Number(match[1]) || 0;
      const secs = Number(match[2].replace(',', '.')) || 0;
      parsed.push({
        timeSec: mins * 60 + secs,
        text,
      });
    }
  }

  parsed.sort((a, b) => a.timeSec - b.timeSec);

  return parsed.map((entry, idx) => {
    const nextTime = parsed[idx + 1]?.timeSec;
    const endSec =
      typeof nextTime === 'number' && nextTime > entry.timeSec
        ? nextTime
        : entry.timeSec + 4.0;
    return {
      id: `lrc-${idx + 1}`,
      startSec: entry.timeSec,
      endSec,
      text: entry.text,
    };
  });
}

export function parseSubtitleOrLyricsFile(
  content: string,
  fileName?: string
): SubtitleCue[] {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.lrc')) {
    return parseLrc(content);
  }
  if (lower.endsWith('.srt') || lower.endsWith('.vtt')) {
    return parseSrtOrVtt(content);
  }
  // Auto-detect format
  if (content.includes('-->')) {
    return parseSrtOrVtt(content);
  }
  if (/\[\d{1,3}:\d{2}/.test(content)) {
    return parseLrc(content);
  }
  return parseSrtOrVtt(content);
}

export function getActiveCue(
  cues: SubtitleCue[],
  currentTimeSec: number,
  offsetSec: number = 0
): SubtitleCue | null {
  if (!cues || cues.length === 0) return null;
  const effectiveTime = currentTimeSec + offsetSec;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (effectiveTime >= cue.startSec && effectiveTime <= cue.endSec) {
      return cue;
    }
  }
  return null;
}

const ARABIC_RTL_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function detectSubtitleDirection(text: string): 'rtl' | 'ltr' {
  if (!text) return 'ltr';
  return ARABIC_RTL_REGEX.test(text) ? 'rtl' : 'ltr';
}
