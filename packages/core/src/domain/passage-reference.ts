// Pure-TS passage navigation domain helpers: literary sections, range landmarks,
// type-to-jump reference parser, and recent-passage history (AGENTS.md rule 1).
import type { BookSummary } from '../repositories/reader-repository';

export type BookSection =
  | 'Law'
  | 'History'
  | 'Poetry & Wisdom'
  | 'Major Prophets'
  | 'Minor Prophets'
  | 'Gospels & Acts'
  | "Paul's Letters"
  | 'General & Revelation';

const SECTION_BOUNDS: readonly { readonly maxBook: number; readonly section: BookSection }[] = [
  { maxBook: 5, section: 'Law' },
  { maxBook: 17, section: 'History' },
  { maxBook: 22, section: 'Poetry & Wisdom' },
  { maxBook: 27, section: 'Major Prophets' },
  { maxBook: 39, section: 'Minor Prophets' },
  { maxBook: 44, section: 'Gospels & Acts' },
  { maxBook: 57, section: "Paul's Letters" },
  { maxBook: 66, section: 'General & Revelation' },
];

/** Canonical Protestant literary section for a book number `1..66`. */
export function bookSection(bookNumber: number): BookSection {
  for (const bound of SECTION_BOUNDS) {
    if (bookNumber <= bound.maxBook) return bound.section;
  }
  return 'General & Revelation';
}

export interface NumberRange {
  readonly start: number;
  readonly end: number;
  readonly label: string;
}

/** Partition `1..total` into contiguous landmark ranges of size `step` (e.g. `1–30`, `31–60`). */
export function buildNumberRanges(total: number, step: number): NumberRange[] {
  if (total <= 0 || step <= 0) return [];
  const ranges: NumberRange[] = [];
  for (let start = 1; start <= total; start += step) {
    const end = Math.min(total, start + step - 1);
    ranges.push({ start, end, label: `${start}–${end}` });
  }
  return ranges;
}

export interface ParsedPassageQuery {
  readonly book: BookSummary;
  readonly chapter: number;
  readonly verse?: number;
}

const BOOK_ALIASES: Readonly<Record<string, number>> = {
  gen: 1, ge: 1, gn: 1, genesis: 1,
  ex: 2, exo: 2, exod: 2, exodus: 2,
  lev: 3, le: 3, lv: 3, leviticus: 3,
  num: 4, nu: 4, nm: 4, numbers: 4,
  deut: 5, deu: 5, dt: 5, deuteronomy: 5,
  josh: 6, jos: 6, joshua: 6,
  judg: 7, jdg: 7, judges: 7,
  ruth: 8, ru: 8,
  '1sam': 9, '1sa': 9, '1 sam': 9, '1 samuel': 9,
  '2sam': 10, '2sa': 10, '2 sam': 10, '2 samuel': 10,
  '1kgs': 11, '1ki': 11, '1 kgs': 11, '1 kings': 11,
  '2kgs': 12, '2ki': 12, '2 kgs': 12, '2 kings': 12,
  '1chr': 13, '1ch': 13, '1 chr': 13, '1 chronicles': 13,
  '2chr': 14, '2ch': 14, '2 chr': 14, '2 chronicles': 14,
  ezra: 15, ezr: 15,
  neh: 16, ne: 16, nehemiah: 16,
  esth: 17, est: 17, esther: 17,
  job: 18, jb: 18,
  ps: 19, psa: 19, psalm: 19, psalms: 19,
  prov: 20, pro: 20, pr: 20, proverbs: 20,
  eccl: 21, ecc: 21, ec: 21, ecclesiastes: 21,
  song: 22, sos: 22, cant: 22, 'song of solomon': 22, 'song of songs': 22,
  isa: 23, is: 23, isaiah: 23,
  jer: 24, je: 24, jeremiah: 24,
  lam: 25, la: 25, lamentations: 25,
  ezek: 26, eze: 26, ezekiel: 26,
  dan: 27, da: 27, daniel: 27,
  hos: 28, ho: 28, hosea: 28,
  joel: 29, joe: 29,
  amos: 30, am: 30,
  obad: 31, ob: 31, obadiah: 31,
  jonah: 32, jon: 32,
  mic: 33, mi: 33, micah: 33,
  nah: 34, na: 34, nahum: 34,
  hab: 35, habakkuk: 35,
  zeph: 36, zep: 36, zephaniah: 36,
  hag: 37, haggai: 37,
  zech: 38, zec: 38, zechariah: 38,
  mal: 39, malachi: 39,
  matt: 40, mat: 40, mt: 40, matthew: 40,
  mark: 41, mrk: 41, mk: 41,
  luke: 42, luk: 42, lk: 42,
  john: 43, jhn: 43, jn: 43,
  acts: 44, act: 44, ac: 44,
  rom: 45, ro: 45, rm: 45, romans: 45,
  '1cor': 46, '1co': 46, '1 cor': 46, '1 corinthians': 46,
  '2cor': 47, '2co': 47, '2 cor': 47, '2 corinthians': 47,
  gal: 48, ga: 48, galatians: 48,
  eph: 49, ep: 49, ephesians: 49,
  phil: 50, php: 50, philippians: 50,
  col: 51, colossians: 51,
  '1thess': 52, '1th': 52, '1 thess': 52, '1 thessalonians': 52,
  '2thess': 53, '2th': 53, '2 thess': 53, '2 thessalonians': 53,
  '1tim': 54, '1ti': 54, '1 tim': 54, '1 timothy': 54,
  '2tim': 55, '2ti': 55, '2 tim': 55, '2 timothy': 55,
  titus: 56, tit: 56,
  phlm: 57, phm: 57, philemon: 57,
  heb: 58, hebrews: 58,
  jas: 59, jm: 59, james: 59,
  '1pet': 60, '1pe': 60, '1 pet': 60, '1 peter': 60,
  '2pet': 61, '2pe': 61, '2 pet': 61, '2 peter': 61,
  '1john': 62, '1jn': 62, '1 jn': 62, '1 john': 62,
  '2john': 63, '2jn': 63, '2 jn': 63, '2 john': 63,
  '3john': 64, '3jn': 64, '3 jn': 64, '3 john': 64,
  jude: 65, jud: 65,
  rev: 66, re: 66, revelation: 66,
};

function matchBook(bookPart: string, books: readonly BookSummary[]): BookSummary | undefined {
  const byNumber = BOOK_ALIASES[bookPart] ?? BOOK_ALIASES[bookPart.replace(/\s+/g, '')];
  if (byNumber !== undefined) {
    const exact = books.find((b) => b.bookNumber === byNumber);
    if (exact !== undefined) return exact;
  }
  const normalized = bookPart.toLowerCase();
  return (
    books.find((b) => b.name.toLowerCase() === normalized) ??
    books.find((b) => b.name.toLowerCase().startsWith(normalized)) ??
    books.find((b) => b.name.toLowerCase().replace(/\s+/g, '').startsWith(normalized.replace(/\s+/g, '')))
  );
}

/**
 * Parse a type-to-jump passage reference (e.g. `"rom 8:28"`, `"ps 119:105"`, `"1 jn 1:9"`,
 * `"prov 3.5"`, `"gen 1"`) against the installed book list.
 */
export function parsePassageQuery(raw: string, books: readonly BookSummary[]): ParsedPassageQuery | null {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (cleaned.length === 0 || books.length === 0) return null;

  const match = /^([1-3]?\s?[a-z]+(?:\s+of\s+[a-z]+)?)\s*(?:(\d+)(?:[:.](\d+))?)?$/i.exec(cleaned);
  if (match === null) return null;

  const bookPart = match[1]?.trim() ?? '';
  if (bookPart.length === 0) return null;

  const book = matchBook(bookPart, books);
  if (book === undefined) return null;

  const rawChapter = match[2] !== undefined ? Number.parseInt(match[2], 10) : 1;
  const chapter = Math.max(1, Math.min(book.chapterCount, Number.isFinite(rawChapter) ? rawChapter : 1));

  if (match[3] === undefined) {
    return { book, chapter };
  }
  const rawVerse = Number.parseInt(match[3], 10);
  const verse = Number.isFinite(rawVerse) && rawVerse >= 1 ? rawVerse : 1;
  return { book, chapter, verse };
}

export interface RecentPassageLike {
  readonly packId: string;
  readonly translationCode: string;
  readonly bookNumber: number;
  readonly chapter: number;
  readonly verse?: number;
}

/** Prepend a passage to a bounded MRU list, deduplicating by `(bookNumber, chapter, verse)`. */
export function pushRecentPassage<T extends RecentPassageLike>(list: readonly T[], entry: T, max = 6): T[] {
  const key = (item: RecentPassageLike) => `${item.bookNumber}:${item.chapter}:${item.verse ?? 0}`;
  const targetKey = key(entry);
  const filtered = list.filter((item) => key(item) !== targetKey);
  return [entry, ...filtered].slice(0, Math.max(1, max));
}
