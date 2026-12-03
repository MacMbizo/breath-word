import { describe, expect, it } from 'vitest';

import { groupVersesIntoParagraphs, type Verse } from '../src';

function verse(n: number, overrides: Partial<Verse> = {}): Verse {
  return {
    canonicalVerseId: 45_008_000 + n,
    translationCode: 'BSB',
    bookNumber: 45,
    chapter: 8,
    verse: n,
    plainText: `Verse ${n} text.`,
    spans: [{ type: 'text', text: `Verse ${n} text.` }],
    ...overrides,
  };
}

describe('groupVersesIntoParagraphs', () => {
  it('returns empty for empty input', () => {
    expect(groupVersesIntoParagraphs([])).toEqual([]);
  });

  it('splits at headings, paragraph_break spans, pilcrows, and poetry transitions', () => {
    const verses: Verse[] = [
      verse(1),
      verse(2),
      verse(3, { spans: [{ type: 'paragraph_break', text: '' }, { type: 'text', text: 'Next para.' }] }),
      verse(4, { plainText: '¶ Pilcrow start.' }),
      verse(5, {
        spans: [
          { type: 'heading', text: 'A Poem' },
          { type: 'poetry', text: 'First poetic line', indentLevel: 1 },
        ],
      }),
      verse(6, { spans: [{ type: 'poetry', text: 'Second poetic line', indentLevel: 2 }] }),
      verse(7),
    ];

    const groups = groupVersesIntoParagraphs(verses);
    expect(groups.map((g) => g.verses.map((v) => v.verse))).toEqual([
      [1, 2],
      [3],
      [4],
      [5, 6],
      [7],
    ]);
    expect(groups.map((g) => g.isPoetry)).toEqual([false, false, false, true, false]);
  });

  it('chunks prose every 4 verses when no explicit markers exist', () => {
    const verses = Array.from({ length: 9 }, (_, i) => verse(i + 1));
    const groups = groupVersesIntoParagraphs(verses);
    expect(groups.map((g) => g.verses.map((v) => v.verse))).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
      [9],
    ]);
  });
});
