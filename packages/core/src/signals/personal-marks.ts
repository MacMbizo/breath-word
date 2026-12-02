// FR-506 — the reader's own marks: pure helpers shared by both apps. Curated signals are never mixed
// in here; they stay in `marks.ts` with their own page setting.

import type { PersonalSignal, SignalCategory } from '../domain/types';

/** Longest name a reader can give a mark of their own. */
export const PERSONAL_MARK_NAME_MAX = 40;
/** Longest note on a mark (longer writing belongs in study notes). */
export const PERSONAL_MARK_NOTE_MAX = 2000;

const CATEGORY_NAMES: Readonly<Record<SignalCategory, string>> = {
  PROMISE: 'Promise',
  COMMAND: 'Command',
  WARNING: 'Warning',
  WISDOM: 'Wisdom',
};

/** What the mark is called on screen: its category, or the reader's own name for it. */
export function personalMarkName(mark: Pick<PersonalSignal, 'category' | 'label'>): string {
  return mark.category === 'CUSTOM' ? (mark.label ?? 'My mark') : CATEGORY_NAMES[mark.category];
}

/** The reader's marks on each verse of the open chapter, whatever style the curated signs use. */
export function personalMarksByVerse(
  marks: readonly PersonalSignal[],
  chapterVerseIds: readonly number[],
): Map<number, PersonalSignal[]> {
  const byVerse = new Map<number, PersonalSignal[]>();
  for (const mark of marks) {
    for (const verseId of chapterVerseIds) {
      if (verseId < mark.startVerseId || verseId > mark.endVerseId) continue;
      byVerse.set(verseId, [...(byVerse.get(verseId) ?? []), mark]);
    }
  }
  return byVerse;
}

/** Names the reader has already used, most recent first, to offer again. */
export function personalMarkNames(marks: readonly PersonalSignal[]): string[] {
  const names = new Map<string, string>();
  for (const mark of [...marks].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (mark.category !== 'CUSTOM' || mark.label === null) continue;
    const key = mark.label.toLowerCase();
    if (!names.has(key)) names.set(key, mark.label);
  }
  return [...names.values()];
}

/** Marks whose name, reference, note or words hold every word typed. */
export function filterPersonalMarks(
  marks: readonly PersonalSignal[],
  texts: ReadonlyMap<string, string>,
  query: string,
): PersonalSignal[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '');
  if (words.length === 0) return [...marks];
  return marks.filter((mark) => {
    const haystack = [personalMarkName(mark), mark.passageReference, mark.note ?? '', texts.get(mark.id) ?? '']
      .join(' ')
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
