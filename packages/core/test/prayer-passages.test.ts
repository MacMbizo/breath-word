// FR-205 — the passages Guided Prayer offers, and the translation their words come from.
import { describe, expect, it, vi } from 'vitest';

import { formatCanonicalRange } from '../src/domain/bbcccvvv';
import { PRAYER_PASSAGES } from '../src/prayer/prayer-passages';
import { currentTextSource } from '../src/stores/passage-text';
import type { ReaderStore } from '../src/stores/reader-store';

const BSB = { packId: 'core_bsb', translationCode: 'BSB' };
const KJV = { packId: 'trans_kjv', translationCode: 'KJV' };

function readerStore(location: typeof BSB | null, installed: readonly (typeof BSB)[]) {
  const state = {
    location,
    translations: [] as readonly (typeof BSB)[],
    loadTranslations: vi.fn(async () => {
      state.translations = installed;
    }),
  };
  return { getState: () => state } as unknown as ReaderStore;
}

describe('PRAYER_PASSAGES', () => {
  it('reads exactly the verses each reference names', () => {
    const plain = (text: string) => text.replace('Psalms', 'Psalm').replace(/[–-]/g, '-');
    for (const passage of PRAYER_PASSAGES) {
      expect(plain(formatCanonicalRange(passage.startVerseId, passage.endVerseId))).toBe(plain(passage.reference));
    }
  });
});

describe('currentTextSource', () => {
  it('prefers the open translation, then the first installed one', async () => {
    expect(await currentTextSource(readerStore(KJV, [BSB]))).toEqual(KJV);
    expect(await currentTextSource(readerStore(null, [BSB, KJV]))).toEqual(BSB);
    expect(await currentTextSource(readerStore(null, []))).toBeUndefined();
  });
});
