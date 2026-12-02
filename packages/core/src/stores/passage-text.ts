// The words of a passage in the reader's translation, for lists that show Scripture outside the
// reader (FR-502, FR-503, FR-505).

import type { ReaderRepository } from '../repositories/reader-repository';

/** The translation the words are read from (the reader's current one). */
export interface PromiseTextSource {
  readonly packId: string;
  readonly translationCode: string;
}

/** `null` when no translation is given or it lacks the passage: lists still show the reference. */
export async function readPassageText(
  reader: ReaderRepository | undefined,
  passage: { readonly startVerseId: number; readonly endVerseId: number },
  text: PromiseTextSource | undefined,
): Promise<string | null> {
  if (reader === undefined || text === undefined) return null;
  try {
    const verses = await reader.getVerseRange(text.packId, text.translationCode, passage.startVerseId, passage.endVerseId);
    // The KJV's paragraph marks (¶) are typesetting, not words to read or pray.
    return verses.length === 0 ? null : verses.map((verse) => verse.plainText.replace(/¶\s*/g, '')).join(' ').trim();
  } catch {
    return null;
  }
}
