// Pure, DOM-free helpers for the in-app audio player. Tested in Vitest (node env).
import { chapterAudioKey, chapterTimingsKey, verseAudioKey, manifestKey, hasChapter } from "./contract.js";
import type { VoiceManifest, VerseTimings } from "./types";

export function mediaBaseUrl(): string | null {
  const base = process.env.NEXT_PUBLIC_AUDIO_BASE_URL;
  return base ? base.replace(/\/+$/, "") : null;
}

export function chapterAudioUrl(base: string, voiceId: string, abbrev: string, chapter: number): string {
  return `${base}/${chapterAudioKey(voiceId, abbrev, chapter)}`;
}

export function chapterTimingsUrl(base: string, voiceId: string, abbrev: string, chapter: number): string {
  return `${base}/${chapterTimingsKey(voiceId, abbrev, chapter)}`;
}

export function verseAudioUrl(
  base: string,
  voiceId: string,
  abbrev: string,
  chapter: number,
  verse: number,
): string {
  return `${base}/${verseAudioKey(voiceId, abbrev, chapter, verse)}`;
}

export function manifestUrl(base: string, voiceId: string): string {
  return `${base}/${manifestKey(voiceId)}`;
}

export function isChapterAvailable(
  manifest: VoiceManifest | null,
  abbrev: string,
  chapter: number,
): boolean {
  return !!manifest && hasChapter(manifest, abbrev, chapter);
}

/**
 * The voice that narrates abbrev/chapter: the first of `order` whose manifest has it.
 * A manifest not found (null) is skipped. One still loading (missing) makes the answer
 * "not yet" (null): a later voice must not be picked while a better one may arrive.
 */
export function voiceForChapter(
  order: readonly string[],
  manifests: Readonly<Record<string, VoiceManifest | null>>,
  abbrev: string,
  chapter: number,
): string | null {
  for (const id of order) {
    if (!(id in manifests)) return null;
    if (isChapterAvailable(manifests[id], abbrev, chapter)) return id;
  }
  return null;
}

/** One verse can play alone only for voices that ship per-verse MP3s. */
export function isVerseAudioAvailable(
  manifest: VoiceManifest | null,
  abbrev: string,
  chapter: number,
): boolean {
  return !!manifest?.verseAudio && hasChapter(manifest, abbrev, chapter);
}

/**
 * The verse whose [startMs, endMs) contains `ms`. During an inter-verse gap the
 * just-finished verse stays highlighted; past the end the last verse is kept.
 * Returns null only for empty timings.
 */
export function verseAtTime(timings: VerseTimings, ms: number): number | null {
  const nums = Object.keys(timings.verses)
    .map(Number)
    .sort((a, b) => a - b);
  if (nums.length === 0) return null;
  let fallback: number | null = null;
  for (const n of nums) {
    const span = timings.verses[String(n)];
    if (ms >= span.startMs && ms < span.endMs) return n;
    if (ms >= span.endMs) fallback = n; // already past this verse (gap or end)
    if (ms < span.startMs) break; // before this verse → stop; fallback holds the previous one
  }
  return fallback;
}

export function nextChapterWithin(
  manifest: VoiceManifest | null,
  abbrev: string,
  chapter: number,
): number | null {
  if (!manifest) return null;
  const next = chapter + 1;
  return hasChapter(manifest, abbrev, next) ? next : null;
}

export function prevChapterWithin(
  manifest: VoiceManifest | null,
  abbrev: string,
  chapter: number,
): number | null {
  if (!manifest || chapter <= 1) return null;
  const prev = chapter - 1;
  return hasChapter(manifest, abbrev, prev) ? prev : null;
}

/**
 * The verse number adjacent to `current` in chapter order, in the given
 * direction (+1 next, -1 previous). Verse numbers need not be contiguous —
 * we step through the sorted keys. Returns null at the edge (no such verse) or
 * when `current` isn't in the timings.
 */
export function adjacentVerse(
  timings: VerseTimings,
  current: number,
  dir: 1 | -1,
): number | null {
  const nums = Object.keys(timings.verses)
    .map(Number)
    .sort((a, b) => a - b);
  const idx = nums.indexOf(current);
  if (idx === -1) return null;
  const next = nums[idx + dir];
  return next === undefined ? null : next;
}

/** Smallest verse number in the timings, or null if empty. */
export function firstVerse(timings: VerseTimings): number | null {
  const nums = Object.keys(timings.verses).map(Number);
  return nums.length ? Math.min(...nums) : null;
}
