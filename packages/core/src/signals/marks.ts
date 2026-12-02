// Scripture Signals — which verses carry which signs on the page (D1 §4.7, owner rule 2026-11-29).
// Pure functions: the reader passes the chapter's signals and gets one entry per marked verse.

import type { SignalCategory, VerseSignal } from '../domain/types';

/** How the curated signs are drawn: quiet margin signs, labelled washes, or hidden (the reader's own marks stay). */
export type SignalsStyle = 'quiet' | 'labelled' | 'off';

/** In quiet style a range longer than this shows its sign on its first verse only. */
export const QUIET_RANGE_LIMIT = 3;

/** Display order when one verse carries several categories. */
export const SIGNAL_CATEGORY_ORDER: readonly SignalCategory[] = ['PROMISE', 'COMMAND', 'WARNING', 'WISDOM'];

export interface VerseMark {
  verseId: number;
  /** Distinct categories on this verse, in `SIGNAL_CATEGORY_ORDER`. */
  categories: SignalCategory[];
  /** The signals that put a sign here (for the card). */
  signalIds: number[];
}

function rangeLength(signal: VerseSignal): number {
  // Only meaningful inside one chapter; a cross-chapter range is long by definition.
  const sameChapter = Math.floor(signal.startVerseId / 1000) === Math.floor(signal.endVerseId / 1000);
  return sameChapter ? signal.endVerseId - signal.startVerseId + 1 : Number.POSITIVE_INFINITY;
}

/**
 * Marks for the verses `chapterVerseIds` (the verses actually present in the open translation).
 * Quiet style marks only the first verse of a range longer than `QUIET_RANGE_LIMIT`; labelled
 * style marks every verse. `only` limits the marks to one category (the focus pills, FR-502).
 */
export function computeVerseMarks(
  signals: readonly VerseSignal[],
  chapterVerseIds: readonly number[],
  style: SignalsStyle,
  only?: SignalCategory,
): Map<number, VerseMark> {
  const marks = new Map<number, VerseMark>();
  if (style === 'off' || chapterVerseIds.length === 0) return marks;
  const present = new Set(chapterVerseIds);
  const sorted = [...chapterVerseIds].sort((a, b) => a - b);

  for (const signal of signals) {
    if (only !== undefined && signal.category !== only) continue;
    const inChapter = sorted.filter((id) => id >= signal.startVerseId && id <= signal.endVerseId);
    if (inChapter.length === 0) continue;
    const targets =
      style === 'quiet' && rangeLength(signal) > QUIET_RANGE_LIMIT
        ? [present.has(signal.startVerseId) ? signal.startVerseId : (inChapter[0] as number)]
        : inChapter;
    for (const verseId of targets) {
      const mark = marks.get(verseId) ?? { verseId, categories: [], signalIds: [] };
      if (!mark.categories.includes(signal.category)) mark.categories.push(signal.category);
      mark.signalIds.push(signal.signalId);
      marks.set(verseId, mark);
    }
  }
  for (const mark of marks.values()) {
    mark.categories.sort((a, b) => SIGNAL_CATEGORY_ORDER.indexOf(a) - SIGNAL_CATEGORY_ORDER.indexOf(b));
  }
  return marks;
}

/** Pill counts (FR-502): how many verses in the chapter carry each category, every verse counted. */
export function countSignalVerses(
  signals: readonly VerseSignal[],
  chapterVerseIds: readonly number[],
): Record<SignalCategory, number> {
  const counts: Record<SignalCategory, number> = { PROMISE: 0, COMMAND: 0, WARNING: 0, WISDOM: 0 };
  for (const mark of computeVerseMarks(signals, chapterVerseIds, 'labelled').values()) {
    for (const category of mark.categories) counts[category] += 1;
  }
  return counts;
}
