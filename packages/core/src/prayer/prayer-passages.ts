// FR-205 — passages Guided Prayer offers to begin with. Only references live here: the words are
// always read from an installed translation, so they are complete and credited to it.

import type { PrayerCategory } from '../domain/types';

export interface PrayerPassage {
  readonly reference: string;
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly category: PrayerCategory;
}

export const PRAYER_PASSAGES: readonly [PrayerPassage, ...PrayerPassage[]] = [
  { reference: 'Philippians 4:6–7', startVerseId: 50004006, endVerseId: 50004007, category: 'ANXIETY' },
  { reference: 'Psalm 23:1–3', startVerseId: 19023001, endVerseId: 19023003, category: 'GUIDANCE' },
  { reference: 'Isaiah 41:10', startVerseId: 23041010, endVerseId: 23041010, category: 'ANXIETY' },
  { reference: 'Proverbs 3:5–6', startVerseId: 20003005, endVerseId: 20003006, category: 'GUIDANCE' },
];
