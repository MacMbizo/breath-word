// Phase 4 — how a split verse is labelled on the signal card (D1 §4.7, owner decisions 2026-11-29).

import { describe, expect, it } from 'vitest';

import type { SignalCard } from '../src/domain/types';
import { parsePrayerSignal, partChips, prayerSignalFromCard, signalPartsView } from '../src/signals/parts-view';

const CHRON =
  'If my people, which are called by my name, shall humble themselves, and pray, and seek my face, and turn from their wicked ways; then will I hear from heaven, and will forgive their sin, and will heal their land.';
const SPLIT = CHRON.indexOf('then');

function card(over: Partial<SignalCard> = {}): SignalCard {
  return {
    signalId: 1,
    category: 'PROMISE',
    startVerseId: 14_007_014,
    endVerseId: 14_007_014,
    passageReference: '2 Chronicles 7:14',
    sourceId: 'clarke',
    headingId: null,
    headingTitle: null,
    entrySeq: 1,
    headingPath: [],
    source: { sourceId: 'clarke', title: 'T', compiler: 'C', attributionText: 'Credit.', sourceUrl: null },
    parts: [
      { translationCode: 'KJV', verseId: 14_007_014, seq: 1, startChar: 0, endChar: SPLIT, party: 'HUMAN', role: 'DO', rule: 'IF_CLAUSE' },
      { translationCode: 'KJV', verseId: 14_007_014, seq: 2, startChar: SPLIT, endChar: null, party: 'GOD', role: 'WILL_DO', rule: 'IF_CLAUSE' },
    ],
    context: { contextLine: 'God, to Solomon, by night, after the temple was dedicated', humanLabel: 'His people', reach: 'SHARED' },
    reading: { reading: 'God promises to hear from heaven…', reach: 'SHARED' },
    opening: { opening: 'Lord, You hear us.', closing: 'Keep me close to You.' },
    ...over,
  };
}

describe('signalPartsView', () => {
  it('names the human party from the passage and God always as God, with role words and chips', () => {
    const [human, god] = signalPartsView(card(), CHRON, 'KJV');
    expect([human?.label, human?.roleLabel, god?.label, god?.roleLabel]).toEqual(['His people', 'to do', 'God', 'will do']);
    expect(human?.chips).toEqual(['humble themselves', 'pray', 'seek my face', 'turn from their wicked ways']);
    expect(god?.chips).toEqual(['hear from heaven', 'forgive their sin', 'heal their land']);
    expect(god?.text).toBe('then will I hear from heaven, and will forgive their sin, and will heal their land.');
  });

  it('calls the human party "You" without a context, and a circumstance "When"', () => {
    const when = card({ context: null, parts: card().parts.map((p, i) => (i === 0 ? { ...p, role: 'WHEN' as const } : p)) });
    expect(signalPartsView(when, CHRON, 'KJV').map((p) => [p.label, p.roleLabel])).toEqual([
      ['When', ''],
      ['God', 'will do'],
    ]);
    expect(signalPartsView(card({ context: null }), CHRON, 'KJV')[0]?.label).toBe('You');
  });

  it('shows the verse whole in a translation without parts', () => {
    expect(signalPartsView(card(), CHRON, 'BSB')).toEqual([]);
  });

  it('gives chips only for a part that lists three or more short asks or acts', () => {
    expect(partChips('In all thy ways acknowledge him,')).toEqual([]);
    expect(partChips('and he shall direct thy paths.')).toEqual([]);
  });

  it('carries the labelled parts and the approved reading into prayer', () => {
    const signal = prayerSignalFromCard(card(), CHRON, 'KJV');
    expect(signal.parts?.map((p) => p.label)).toEqual(['His people', 'God']);
    expect(signal.reading).toBe('God promises to hear from heaven…');
    expect(signal).toMatchObject({ opening: 'Lord, You hear us.', closing: 'Keep me close to You.' });
    expect(prayerSignalFromCard(card({ reading: null, opening: null }), `¶ ${CHRON}`, 'BSB')).toEqual({ category: 'PROMISE', verse: CHRON });
  });
});

describe('parsePrayerSignal', () => {
  it('round-trips a card\'s signal through a route parameter', () => {
    const signal = prayerSignalFromCard(card(), CHRON, 'KJV');
    expect(parsePrayerSignal(JSON.stringify(signal))).toEqual(signal);
  });

  it('drops anything malformed rather than praying it', () => {
    expect(parsePrayerSignal(undefined)).toBeUndefined();
    expect(parsePrayerSignal('not json')).toBeUndefined();
    expect(parsePrayerSignal('{"category":"BLESSING"}')).toBeUndefined();
    const bad = JSON.stringify({ category: 'PROMISE', parts: [{ party: 'ANGEL', role: 'DO', label: 'x', text: 'y' }], reading: 7, opening: 7, verse: ' ' });
    expect(parsePrayerSignal(bad)).toEqual({ category: 'PROMISE' });
  });
});
