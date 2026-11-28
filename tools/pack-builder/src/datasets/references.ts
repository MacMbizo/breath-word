// Plain-English scripture references ("Psalm 121:1-8", "Isaiah 43:2, 3", "1Corinthians 15:55, 57",
// "Isaiah 52:13-53:12; 1 Peter 2:24") → canonical BBCCCVVV ranges. Used by the Scripture Signals
// parsers (SIG-SRC), whose sources cite verses in running text rather than OSIS.

import { BOOKS, toCanonicalVerseId } from '@breath-and-word/core';

import { packSourceInvalid } from '../pack-common';
import { USFM_BOOK_CODES } from '../usfm';

export interface VerseRange {
  start: number;
  end: number;
}

/** Books with one chapter: "Jude 24" means Jude 1:24. */
const SINGLE_CHAPTER = new Set([31, 57, 63, 64, 65]);

const ALIASES: Record<string, number> = {
  psalm: 19,
  ps: 19,
  songofsongs: 22,
  song: 22,
  canticles: 22,
  revelations: 66,
  // Abbreviations whose prefix is ambiguous ("Phil." could be Philemon; "Judg." vs "Jude").
  phil: 50,
  philem: 57,
  phm: 57,
  judg: 7,
  psa: 19,
  pss: 19,
  ezek: 26,
};

const BOOK_BY_KEY = new Map<string, number>();
for (const book of BOOKS) {
  BOOK_BY_KEY.set(bookKey(book.name), book.number);
  BOOK_BY_KEY.set(bookKey(book.osis), book.number);
}
// USFM codes as Nave (BibleData) writes them: "JHN 3:16", "PHP 4:6", "JUD 24".
USFM_BOOK_CODES.forEach((code, index) => BOOK_BY_KEY.set(code.toLowerCase(), index + 1));
for (const [key, number] of Object.entries(ALIASES)) BOOK_BY_KEY.set(key, number);

function bookKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(i{1,3})(?=\s)/, (roman) => String(roman.length))
    .replace(/[^a-z0-9]/g, '');
}

const NAME_KEYS = BOOKS.map((book) => ({ key: bookKey(book.name), number: book.number }));

/**
 * The canonical book number for a written book name or abbreviation ("Gen.", "1 Sam.", "Rom."),
 * or undefined. An abbreviation must be the start of exactly one book's name.
 */
export function bookNumber(name: string): number | undefined {
  const key = bookKey(name);
  const exact = BOOK_BY_KEY.get(key);
  if (exact !== undefined || key.replace(/^\d/, '').length < 2) return exact;
  const matches = NAME_KEYS.filter((book) => book.key.startsWith(key));
  return matches.length === 1 ? matches[0]?.number : undefined;
}

/** A reference that cannot be read with certainty (C3 `PACK_PARSE_FAILED`). */
function referenceInvalid(detail: string) {
  return packSourceInvalid(`scripture reference: ${detail}`);
}

function verse(book: number, chapter: number, verseNo: number, raw: string): number {
  if (!Number.isInteger(chapter) || !Number.isInteger(verseNo) || chapter < 1 || verseNo < 1 || chapter > 150 || verseNo > 176) {
    throw referenceInvalid(`bad chapter/verse in "${raw}"`);
  }
  return toCanonicalVerseId({ book, chapter, verse: verseNo });
}

export interface ReferenceOptions {
  /**
   * What a bare number list after ";" means. Clarke: "Ezekiel 18:21-23; 30-32" continues the
   * chapter's verses (`verses`, default). Nave: "1CH 6:3-15; 24" adds chapter 24 (`chapters`).
   */
  bareNumbersAfterSemicolon?: 'verses' | 'chapters';
  /** Last verse of each chapter, keyed `book:chapter`; needed to read whole-chapter references. */
  chapterExtents?: ReadonlyMap<string, number>;
}

function wholeChapters(book: number, tokens: string[], part: string, extents: ReadonlyMap<string, number> | undefined): VerseRange[] {
  if (extents === undefined) throw referenceInvalid(`whole-chapter reference "${part}" (no chapter lengths given)`);
  return tokens.map((token) => {
    const [from = '', to] = token.split('-');
    const first = Number(from);
    const last = to === undefined ? first : Number(to);
    const lastVerse = extents.get(`${book}:${last}`);
    if (!Number.isInteger(first) || lastVerse === undefined || !extents.has(`${book}:${first}`) || last < first) {
      throw referenceInvalid(`no such chapter in "${part}"`);
    }
    return { start: verse(book, first, 1, part), end: verse(book, last, lastVerse, part) };
  });
}

/**
 * Parse a reference list into contiguous verse ranges. Throws `PACK_PARSE_FAILED` for anything it
 * cannot read with certainty (whole chapters without chapter lengths, unknown books), so callers
 * can report it instead of guessing.
 */
export function parseReferenceList(input: string, options: ReferenceOptions = {}): VerseRange[] {
  const text = input.replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  const ranges: VerseRange[] = [];
  let book: number | undefined;
  let chapter: number | undefined;

  for (const rawPart of text.split(';')) {
    const part = rawPart.trim();
    if (part.length === 0) continue;
    const match = /^((?:[1-3]|I{1,3})?\s*[A-Za-z][A-Za-z .]*?)?\s*(\d[\d:,\- ]*[a-z]?)$/.exec(part);
    if (match === null) throw referenceInvalid(`cannot read "${part}"`);
    const [, bookName, numbers = ''] = match;
    if (bookName !== undefined && bookName.trim().length > 0) {
      const found = bookNumber(bookName.trim());
      if (found === undefined) throw referenceInvalid(`unknown book "${bookName.trim()}" in "${part}"`);
      book = found;
      chapter = undefined;
    }
    if (book === undefined) throw referenceInvalid(`no book for "${part}"`);
    const currentBook = book;

    const cleaned = numbers.replace(/(\d)[a-z]\b/g, '$1').replace(/\s/g, '');
    const namesBook = bookName !== undefined && bookName.trim().length > 0;
    if (!cleaned.includes(':')) {
      if (SINGLE_CHAPTER.has(currentBook)) {
        chapter = 1;
      } else if (namesBook || chapter === undefined || options.bareNumbersAfterSemicolon === 'chapters') {
        // "EXO 28", "NUM 17; HEB 9:4", "1CH 6:3; 24": whole chapters.
        const chapters = wholeChapters(currentBook, cleaned.split(',').filter((t) => t.length > 0), part, options.chapterExtents);
        ranges.push(...chapters);
        chapter = undefined;
        continue;
      }
      // Otherwise ("Ezekiel 18:21-23; 30-32") a bare verse list continues the same chapter.
    }
    for (const token of cleaned.split(',')) {
      if (token.length === 0) continue;
      const [from = '', to] = token.split('-');
      let startChapter: number;
      let startVerse: number;
      if (from.includes(':')) {
        const [c = '', v = ''] = from.split(':');
        startChapter = Number(c);
        startVerse = Number(v);
      } else {
        if (chapter === undefined) throw referenceInvalid(`verse without chapter in "${part}"`);
        startChapter = chapter;
        startVerse = Number(from);
      }
      let endChapter = startChapter;
      let endVerse = startVerse;
      if (to !== undefined) {
        if (to.includes(':')) {
          const [c = '', v = ''] = to.split(':');
          endChapter = Number(c);
          endVerse = Number(v);
        } else {
          endVerse = Number(to);
        }
      }
      chapter = endChapter;
      const start = verse(currentBook, startChapter, startVerse, part);
      const end = verse(currentBook, endChapter, endVerse, part);
      if (end < start) throw referenceInvalid(`range runs backwards in "${part}"`);
      ranges.push({ start, end });
    }
  }
  if (ranges.length === 0) throw referenceInvalid(`no verses in "${input}"`);
  return mergeAdjacent(ranges);
}

/** "Isaiah 43:2, 3" is one passage, 2–3; "1 Cor 15:55, 57" stays two. */
function mergeAdjacent(ranges: VerseRange[]): VerseRange[] {
  const merged: VerseRange[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range.start === last.end + 1) last.end = range.end;
    else merged.push({ ...range });
  }
  return merged;
}
