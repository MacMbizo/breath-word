// A2 §4.5 FR-507 — headless store for the Truth Chain: a passage, the condition and promise its own
// sentence holds, and the passages a published cross-reference list links to it. The links carry no
// type ("fulfilment", "contrast"): the source has none, so none is shown (D1 §4.8, SIG-SRC §2.5).
//
// The trail is the way the reader came. Following a link adds to it; `back` returns along it.

import { createStore, type StoreApi } from 'zustand/vanilla';

import { formatCanonicalRange } from '../domain/bbcccvvv';
import type { LinkedPassage, SignalCard, SignalCategory } from '../domain/types';
import { asAppError, isAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type { PrayerSignal } from '../prayer/prompt-templates';
import type { ReaderRepository } from '../repositories/reader-repository';
import type { SignalsRepository } from '../repositories/signals-repository';
import type { StudyRefsRepository } from '../repositories/study-refs-repository';
import { prayerSignalFromCard, signalPartsView, type SignalPartView } from '../signals/parts-view';

import { readPassageText, type PromiseTextSource } from './passage-text';

const CHAIN_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'The linked passages could not be loaded.',
};

/** The strongest links, by the source's own votes. */
const CHAIN_LINKS = 24;
/** How many the apps show before "Show more". */
export const CHAIN_FIRST_LINKS = 6;

interface PassageRange {
  readonly startVerseId: number;
  readonly endVerseId: number;
}

export interface ChainStop extends PassageRange {
  readonly passageReference: string;
}

export interface ChainLink extends LinkedPassage {
  /** `null` when the reader's translation lacks the passage. */
  readonly text: string | null;
  /** What the curated sources call this passage, if they list it. */
  readonly categories: readonly SignalCategory[];
}

export interface TruthChain extends ChainStop {
  readonly text: string | null;
  /** The condition and the promise, in order; empty when the sentence is not split. */
  readonly parts: readonly SignalPartView[];
  readonly categories: readonly SignalCategory[];
  /** The credit of the source that lists the passage, when one does. */
  readonly credit: string | null;
  readonly prayerSignal: PrayerSignal | undefined;
  readonly links: readonly ChainLink[];
  /** False when the cross-references are not installed: offer the Library. */
  readonly linksAvailable: boolean;
}

export interface TruthChainState {
  /** The passages followed so far; the last is the open one. Empty = closed. */
  readonly trail: readonly ChainStop[];
  /** The open passage, or `null` while it loads. */
  readonly chain: TruthChain | null;
  readonly error: AppError | null;
  /** Start a new trail at a passage. */
  open(passage: PassageRange, text?: PromiseTextSource): Promise<void>;
  /** Follow a link from the open passage. */
  follow(passage: PassageRange, text?: PromiseTextSource): Promise<void>;
  /** Return to the passage before; at the first one, nothing changes. */
  back(text?: PromiseTextSource): Promise<void>;
  /** Show the open passage again, in another translation. */
  reload(text?: PromiseTextSource): Promise<void>;
  close(): void;
}

export type TruthChainStore = StoreApi<TruthChainState>;

const withoutPilcrow = (words: string): string => words.replace(/¶\s*/g, '').trim();

/** An optional pack that is not installed leaves its part of the chain out. */
async function orWhenAbsent<T>(load: Promise<T>, fallback: T): Promise<T> {
  try {
    return await load;
  } catch (err) {
    if (isAppError(err) && err.code === 'DB_CONTENT_PACK_NOT_ATTACHED') return fallback;
    throw err;
  }
}

export function createTruthChainStore(studyRefs: StudyRefsRepository, signals: SignalsRepository, reader?: ReaderRepository): TruthChainStore {
  let request = 0;

  /** The passage exactly as the pack stores it: a split's offsets count every character, `¶` included. */
  const rawText = async (stop: PassageRange, text: PromiseTextSource | undefined): Promise<string | null> => {
    if (reader === undefined || text === undefined) return null;
    try {
      const verses = await reader.getVerseRange(text.packId, text.translationCode, stop.startVerseId, stop.endVerseId);
      return verses.length === 0 ? null : verses.map((verse) => verse.plainText).join(' ');
    } catch {
      return null;
    }
  };

  const load = async (stop: ChainStop, text: PromiseTextSource | undefined): Promise<TruthChain> => {
    const [raw, cards, linked] = await Promise.all([
      rawText(stop, text),
      orWhenAbsent<SignalCard[]>(signals.getSignalCards(stop.startVerseId, text?.translationCode), []),
      orWhenAbsent<LinkedPassage[] | null>(studyRefs.getLinkedPassages(stop.startVerseId, stop.endVerseId, CHAIN_LINKS), null),
    ]);
    const links = await Promise.all(
      (linked ?? []).map(async (link) => ({
        ...link,
        text: await readPassageText(reader, link, text),
        categories: await orWhenAbsent<SignalCategory[]>(signals.getPassageCategories(link.startVerseId, link.endVerseId), []),
      })),
    );

    const code = text?.translationCode ?? '';
    const partsOf = (card: SignalCard) => (raw === null ? [] : signalPartsView(card, raw, code));
    // Only a card for exactly this passage: another range's offsets and credit do not belong to it.
    const own = cards.filter((card) => card.startVerseId === stop.startVerseId && card.endVerseId === stop.endVerseId);
    const card = own.find((c) => partsOf(c).length > 0) ?? own[0];
    const signal = card === undefined ? undefined : prayerSignalFromCard(card, raw ?? '', code);
    return {
      ...stop,
      text: raw === null ? null : withoutPilcrow(raw),
      parts: card === undefined ? [] : partsOf(card).map((part) => ({ ...part, text: withoutPilcrow(part.text) })),
      categories: [...new Set(own.map((c) => c.category))],
      credit: card?.source.attributionText ?? null,
      prayerSignal:
        signal?.parts === undefined ? signal : { ...signal, parts: signal.parts.map((part) => ({ ...part, text: withoutPilcrow(part.text) })) },
      links,
      linksAvailable: linked !== null,
    };
  };

  const stopAt = ({ startVerseId, endVerseId }: PassageRange): ChainStop => ({
    startVerseId,
    endVerseId,
    passageReference: formatCanonicalRange(startVerseId, endVerseId),
  });

  return createStore<TruthChainState>((set, get) => {
    const show = async (trail: readonly ChainStop[], text: PromiseTextSource | undefined): Promise<void> => {
      const stop = trail[trail.length - 1];
      if (stop === undefined) return;
      const mine = (request += 1);
      set({ trail, chain: null, error: null });
      try {
        const chain = await load(stop, text);
        if (mine === request) set({ chain });
      } catch (err) {
        if (mine === request) set({ error: asAppError(err, CHAIN_FAILURE) });
      }
    };

    return {
      trail: [],
      chain: null,
      error: null,
      open: (passage, text) => show([stopAt(passage)], text),
      follow: (passage, text) => show([...get().trail, stopAt(passage)], text),
      async back(text) {
        const { trail } = get();
        if (trail.length > 1) await show(trail.slice(0, -1), text);
      },
      reload: (text) => show(get().trail, text),
      close() {
        request += 1;
        set({ trail: [], chain: null, error: null });
      },
    };
  });
}
