// The words of a passage in the reader's translation, for lists that show Scripture outside the
// reader (FR-502, FR-503, FR-505).

import type { ReaderRepository } from '../repositories/reader-repository';
import { withoutPilcrow } from '../signals/parts-view';

/** The translation the words are read from (the reader's current one). */
export interface PromiseTextSource {
  readonly packId: string;
  readonly translationCode: string;
}

/**
 * The passage exactly as the pack stores it: a split's offsets count every character, `¶` included.
 * `null` when no translation is given or it lacks the passage.
 */
export async function readRawPassageText(
  reader: ReaderRepository | undefined,
  passage: { readonly startVerseId: number; readonly endVerseId: number },
  text: PromiseTextSource | undefined,
): Promise<string | null> {
  if (reader === undefined || text === undefined) return null;
  try {
    const verses = await reader.getVerseRange(text.packId, text.translationCode, passage.startVerseId, passage.endVerseId);
    return verses.length === 0 ? null : verses.map((verse) => verse.plainText).join(' ');
  } catch {
    return null;
  }
}

/** The same words for display. Lists still show the reference when this is `null`. */
export async function readPassageText(
  reader: ReaderRepository | undefined,
  passage: { readonly startVerseId: number; readonly endVerseId: number },
  text: PromiseTextSource | undefined,
): Promise<string | null> {
  const raw = await readRawPassageText(reader, passage, text);
  return raw === null ? null : withoutPilcrow(raw);
}
