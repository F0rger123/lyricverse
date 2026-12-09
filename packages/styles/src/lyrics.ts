/** Lyric timing: turn a LyricsResult into lines with per-word timing, and find the current word. */
import type { LyricsResult } from '@lyricverse/shared';
import type { LyricLine, LyricWord } from './types';

const MAX_LINE_MS = 8000;

function spreadWords(text: string, startMs: number, endMs: number): LyricWord[] {
  const parts = text.split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const dur = Math.max(1, endMs - startMs);
  // Words are sung across the line; a long held line still finishes its words in a natural time
  // and the last word is held until the line ends.
  const span = Math.min(dur * 0.95, parts.length * 720 + 500);
  const weights = parts.map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2);
  const total = weights.reduce((a, b) => a + b, 0);
  const out: LyricWord[] = [];
  let acc = 0;
  for (let i = 0; i < parts.length; i++) {
    const s = startMs + (acc / total) * span;
    acc += weights[i];
    const e = i === parts.length - 1 ? endMs : startMs + (acc / total) * span;
    out.push({ text: parts[i], startMs: Math.round(s), endMs: Math.round(e) });
  }
  return out;
}

export function buildLines(lyrics: LyricsResult, durationMs: number): LyricLine[] {
  if (!lyrics || lyrics.instrumental) return [];
  const dur = durationMs > 0 ? durationMs : 0;
  if (lyrics.synced && lyrics.synced.length) {
    const sorted = [...lyrics.synced].filter((l) => Number.isFinite(l.timeMs)).sort((a, b) => a.timeMs - b.timeMs);
    const lines: LyricLine[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const text = (sorted[i].text || '').trim();
      const prev = lines[lines.length - 1];
      // Blank LRC lines mark an instrumental gap: kept as a line with no words
      // (leading and repeated blanks are dropped).
      if (!text && (!prev || !prev.text)) continue;
      const start = Math.max(0, sorted[i].timeMs);
      const nextStart = i + 1 < sorted.length ? sorted[i + 1].timeMs : dur > start ? dur : start + MAX_LINE_MS;
      const end = Math.max(start + 200, Math.min(nextStart, start + MAX_LINE_MS));
      if (!text) lines.push({ text: '', startMs: start, endMs: Math.max(start + 200, nextStart), words: [] });
      else lines.push({ text, startMs: start, endMs: end, words: spreadWords(text, start, end) });
    }
    while (lines.length && !lines[lines.length - 1].text) lines.pop();
    return lines;
  }
  if (lyrics.plain && lyrics.plain.trim()) {
    const texts = lyrics.plain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^\[.*\]$/.test(l)); // drop "[Chorus]" style markers
    if (!texts.length) return [];
    const total = dur > 0 ? dur : texts.length * 3500;
    const step = total / texts.length;
    return texts.map((text, i) => {
      const s = Math.round(i * step);
      const e = Math.round((i + 1) * step);
      return { text, startMs: s, endMs: e, words: spreadWords(text, s, e) };
    });
  }
  return [];
}

/** Current line and word for a position. Between lines (a long instrumental gap) returns lineIndex -1. */
export function locate(lines: LyricLine[], positionMs: number): { lineIndex: number; wordIndex: number } {
  if (!lines.length || positionMs < lines[0].startMs) return { lineIndex: -1, wordIndex: -1 };
  let lo = 0;
  let hi = lines.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lines[mid].startMs <= positionMs) lo = mid;
    else hi = mid - 1;
  }
  const line = lines[lo];
  if (positionMs >= line.endMs) return { lineIndex: -1, wordIndex: -1 };
  let wi = -1;
  for (let i = 0; i < line.words.length; i++) {
    if (line.words[i].startMs <= positionMs) wi = i;
    else break;
  }
  return { lineIndex: lo, wordIndex: wi };
}
