// Pure-TS passage navigation domain tests: sections, range landmarks, query parsing, and MRU recents.
import { describe, expect, it } from 'vitest';

import { BOOKS } from '../src/domain/books';
import {
  bookSection,
  buildNumberRanges,
  parsePassageQuery,
  pushRecentPassage,
} from '../src/domain/passage-reference';
import type { BookSummary } from '../src/repositories/reader-repository';

const ALL_BOOK_SUMMARIES: readonly BookSummary[] = BOOKS.map((b) => ({
  bookNumber: b.number,
  name: b.name,
  testament: b.testament,
  chapterCount: b.number === 19 ? 150 : b.number === 45 ? 16 : b.number === 62 ? 5 : b.number === 20 ? 31 : 28,
}));

describe('bookSection', () => {
  it('maps Protestant books into their canonical literary sections', () => {
    expect(bookSection(1)).toBe('Law');
    expect(bookSection(10)).toBe('History');
    expect(bookSection(19)).toBe('Poetry & Wisdom');
    expect(bookSection(23)).toBe('Major Prophets');
    expect(bookSection(39)).toBe('Minor Prophets');
    expect(bookSection(43)).toBe('Gospels & Acts');
    expect(bookSection(45)).toBe("Paul's Letters");
    expect(bookSection(66)).toBe('General & Revelation');
  });
});

describe('buildNumberRanges', () => {
  it('partitions large chapter or verse counts into readable landmark ranges', () => {
    const ranges = buildNumberRanges(150, 30);
    expect(ranges.map((r) => r.label)).toEqual(['1–30', '31–60', '61–90', '91–120', '121–150']);
    expect(buildNumberRanges(176, 40).map((r) => r.label)).toEqual(['1–40', '41–80', '81–120', '121–160', '161–176']);
    expect(buildNumberRanges(0, 30)).toEqual([]);
  });
});

describe('parsePassageQuery', () => {
  it('parses abbreviations, numbered books, dot/colon separators, and chapter-only inputs', () => {
    expect(parsePassageQuery('rom 8:28', ALL_BOOK_SUMMARIES)).toMatchObject({
      book: { bookNumber: 45, name: 'Romans' },
      chapter: 8,
      verse: 28,
    });
    expect(parsePassageQuery('ps 119:105', ALL_BOOK_SUMMARIES)).toMatchObject({
      book: { bookNumber: 19, name: 'Psalms' },
      chapter: 119,
      verse: 105,
    });
    expect(parsePassageQuery('1 jn 1.9', ALL_BOOK_SUMMARIES)).toMatchObject({
      book: { bookNumber: 62, name: '1 John' },
      chapter: 1,
      verse: 9,
    });
    expect(parsePassageQuery('prov 3', ALL_BOOK_SUMMARIES)).toEqual({
      book: expect.objectContaining({ bookNumber: 20, name: 'Proverbs' }),
      chapter: 3,
    });
  });

  it('clamps out-of-range chapters and rejects unknown queries', () => {
    expect(parsePassageQuery('rom 99', ALL_BOOK_SUMMARIES)?.chapter).toBe(16);
    expect(parsePassageQuery('notabook 4:2', ALL_BOOK_SUMMARIES)).toBeNull();
    expect(parsePassageQuery('   ', ALL_BOOK_SUMMARIES)).toBeNull();
  });
});

describe('pushRecentPassage', () => {
  it('deduplicates by book/chapter/verse and caps the MRU list', () => {
    const base = { packId: 'core_bsb', translationCode: 'BSB' };
    let recents = pushRecentPassage([], { ...base, bookNumber: 45, chapter: 8, verse: 28 }, 3);
    recents = pushRecentPassage(recents, { ...base, bookNumber: 19, chapter: 23, verse: 1 }, 3);
    recents = pushRecentPassage(recents, { ...base, bookNumber: 20, chapter: 3, verse: 6 }, 3);
    recents = pushRecentPassage(recents, { ...base, bookNumber: 45, chapter: 8, verse: 28 }, 3);

    expect(recents.map((r) => `${r.bookNumber}:${r.chapter}:${r.verse}`)).toEqual([
      '45:8:28',
      '20:3:6',
      '19:23:1',
    ]);

    recents = pushRecentPassage(recents, { ...base, bookNumber: 62, chapter: 1, verse: 9 }, 3);
    expect(recents).toHaveLength(3);
    expect(recents[0]?.bookNumber).toBe(62);
  });
});
