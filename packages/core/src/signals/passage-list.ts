// A2 §4.5 FR-502 — pure helpers for the browsable passage lists (collections, "Promises in Romans").

import type { SignalCategory } from '../domain/types';

export interface PassageListEntry {
  readonly key: string;
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly passageReference: string;
  /** The source's own heading or label, verbatim. */
  readonly heading: string | null;
  /** `undefined` while loading; `null` when the reader's translation lacks the passage. */
  readonly text: string | null | undefined;
}

export type PassageListKind =
  | { readonly kind: 'collection'; readonly collectionId: string }
  | { readonly kind: 'book'; readonly bookNumber: number; readonly category: SignalCategory };

/** Lists longer than this offer a filter. */
export const PASSAGE_FILTER_MIN = 12;

/** Entries whose reference, heading or words contain every word of `query` (any case). */
export function filterPassages(entries: readonly PassageListEntry[], query: string): readonly PassageListEntry[] {
  const words = query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '');
  if (words.length === 0) return entries;
  return entries.filter((entry) => {
    const haystack = `${entry.passageReference} ${entry.heading ?? ''} ${entry.text ?? ''}`.toLocaleLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
