// A2 §4.5 FR-501–FR-505 — headless Scripture Signals store (B3 §4.2 rule 2: UIs subscribe, no SQL).
//
// The reader loads a chapter's signals and turns them into page marks with `computeVerseMarks`;
// tapping a sign opens the cards for that verse. A missing `study_signals` pack is not an error
// the reader shows: the page simply has no signs, and `available` tells the UI to offer the Library.

import { createStore, type StoreApi } from 'zustand/vanilla';

import type { CircumstancePromise, DailyPromise, SignalCard, SignalCircumstance, VerseSignal } from '../domain/types';
import { asAppError, isAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type { PrayerSignal } from '../prayer/prompt-templates';
import { prayerSignalFromCard } from '../signals/parts-view';
import type { ReaderRepository } from '../repositories/reader-repository';
import type { SignalsRepository } from '../repositories/signals-repository';

import { readPassageText, readRawPassageText, type PromiseTextSource } from './passage-text';

const SIGNALS_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'Scripture Signals could not be loaded.',
};

const notAttached = (err: unknown): boolean => isAppError(err) && err.code === 'DB_CONTENT_PACK_NOT_ATTACHED';

/** FR-503 — a promise with its words in the reader's translation (`null` when that pack lacks them). */
export type CircumstancePromiseView = CircumstancePromise & { readonly text: string | null };

/** FR-505 — today's promise with its words in the reader's translation, when one is installed. */
export type DailyPromiseView = DailyPromise & {
  readonly text: string | null;
  readonly packId: string | null;
  readonly translationCode: string | null;
};

/** The open "Promises for when I'm…" list. */
export interface OpenCircumstance {
  readonly circumstance: SignalCircumstance;
  readonly translationCode: string | null;
  readonly promises: readonly CircumstancePromiseView[];
  /** The credit of each source the promises come from (shown under the list, FR-501). */
  readonly credits: readonly string[];
}

export interface SignalsState {
  /** False until a load finds the pack attached; the reader then shows no signs. */
  readonly available: boolean;
  /** `book:chapter` the `signals` belong to. */
  readonly chapterKey: string | null;
  readonly signals: readonly VerseSignal[];
  /** Cards for the tapped verse (`null` = closed). */
  readonly cards: readonly SignalCard[] | null;
  readonly cardVerseId: number | null;
  readonly dailyPromise: DailyPromiseView | null;
  /** `ready` with no `dailyPromise` means the pack is not installed (or has no daily promises). */
  readonly dailyPromiseStatus: 'idle' | 'ready';
  /** FR-503 — the circumstance choices; empty when the pack has none (before 0.6.0) or is absent. */
  readonly circumstances: readonly SignalCircumstance[];
  readonly circumstancesStatus: 'idle' | 'loading' | 'ready';
  readonly openCircumstance: OpenCircumstance | null;
  readonly error: AppError | null;
  loadChapter(book: number, chapter: number): Promise<void>;
  openCards(verseId: number, translationCode?: string): Promise<void>;
  closeCards(): void;
  /** FR-505 — the promise for `date`'s calendar day, with its words from `text` when given. */
  loadDailyPromise(date?: Date, text?: PromiseTextSource): Promise<void>;
  loadCircumstances(): Promise<void>;
  /** Load a circumstance's promises, with their words from `text` when given. */
  showCircumstance(code: string, text?: PromiseTextSource): Promise<void>;
  closeCircumstance(): void;
  /** FR-504 — the prayer shape for a listed promise (its parts and "For me" reading when the pack has them). */
  prayerSignalFor(promise: VerseSignal, text: PromiseTextSource | undefined): Promise<PrayerSignal>;
  /** FR-505 — the same for a daily promise, which is a promise even when no compilation marks it. */
  prayerSignalForDaily(promise: DailyPromiseView): Promise<PrayerSignal>;
}

export type SignalsStore = StoreApi<SignalsState>;

export function createSignalsStore(repository: SignalsRepository, reader?: ReaderRepository): SignalsStore {
  let chapterRequest = 0;
  let cardRequest = 0;
  let circumstanceRequest = 0;
  let dailyRequest = 0;

  /** A card's prayer shape, split from the stored words; without them the verse is prayed whole. */
  const prayerFromCard = async (card: SignalCard, text: PromiseTextSource | undefined): Promise<PrayerSignal> => {
    const raw = await readRawPassageText(reader, card, text);
    return prayerSignalFromCard(card, raw ?? '', raw === null ? '' : (text?.translationCode ?? ''));
  };

  return createStore<SignalsState>((set, get) => ({
    available: false,
    chapterKey: null,
    signals: [],
    cards: null,
    cardVerseId: null,
    dailyPromise: null,
    dailyPromiseStatus: 'idle',
    circumstances: [],
    circumstancesStatus: 'idle',
    openCircumstance: null,
    error: null,

    async loadChapter(book, chapter) {
      const request = (chapterRequest += 1);
      const chapterKey = `${book}:${chapter}`;
      try {
        const signals = await repository.getChapterSignals(book, chapter);
        if (request === chapterRequest) set({ available: true, chapterKey, signals, error: null });
      } catch (err) {
        if (request !== chapterRequest) return;
        if (notAttached(err)) set({ available: false, chapterKey, signals: [], error: null });
        else set({ chapterKey, signals: [], error: asAppError(err, SIGNALS_FAILURE) });
      }
    },

    async openCards(verseId, translationCode) {
      const request = (cardRequest += 1);
      set({ cardVerseId: verseId });
      try {
        const cards = await repository.getSignalCards(verseId, translationCode);
        if (request === cardRequest) set({ cards, error: null });
      } catch (err) {
        if (request === cardRequest) set({ cards: null, cardVerseId: null, error: asAppError(err, SIGNALS_FAILURE) });
      }
    },

    closeCards() {
      cardRequest += 1;
      set({ cards: null, cardVerseId: null });
    },

    async loadDailyPromise(date = new Date(), text) {
      const request = (dailyRequest += 1);
      try {
        const promise = await repository.getDailyPromise(date.getMonth() + 1, date.getDate());
        const words = promise === null ? null : await readPassageText(reader, promise, text);
        if (request !== dailyRequest) return;
        const dailyPromise = promise === null ? null : { ...promise, text: words, packId: text?.packId ?? null, translationCode: text?.translationCode ?? null };
        set({ dailyPromise, dailyPromiseStatus: 'ready', error: null });
      } catch (err) {
        if (request !== dailyRequest) return;
        set({ dailyPromise: null, dailyPromiseStatus: 'ready', error: notAttached(err) ? null : asAppError(err, SIGNALS_FAILURE) });
      }
    },

    async loadCircumstances() {
      set({ circumstancesStatus: 'loading' });
      try {
        const circumstances = await repository.getCircumstances();
        set({ available: true, circumstances, circumstancesStatus: 'ready', error: null });
      } catch (err) {
        if (notAttached(err)) set({ available: false, circumstances: [], circumstancesStatus: 'ready', error: null });
        else set({ circumstances: [], circumstancesStatus: 'ready', error: asAppError(err, SIGNALS_FAILURE) });
      }
    },

    async showCircumstance(code, text) {
      const request = (circumstanceRequest += 1);
      try {
        const known = get().circumstances.find((c) => c.code === code);
        const circumstance = known ?? (await repository.getCircumstances()).find((c) => c.code === code);
        if (circumstance === undefined) {
          if (request === circumstanceRequest) set({ openCircumstance: null });
          return;
        }
        const promises = await repository.getCircumstancePromises(code);
        const views = await Promise.all(promises.map(async (p) => ({ ...p, text: await readPassageText(reader, p, text) })));
        const sources = await repository.getSources();
        const credits = [...new Set(promises.map((p) => p.sourceId))].flatMap((id) => {
          const credit = sources.get(id)?.attributionText;
          return credit === undefined ? [] : [credit];
        });
        if (request === circumstanceRequest) {
          set({ openCircumstance: { circumstance, translationCode: text?.translationCode ?? null, promises: views, credits }, error: null });
        }
      } catch (err) {
        if (request === circumstanceRequest) set({ openCircumstance: null, error: asAppError(err, SIGNALS_FAILURE) });
      }
    },

    closeCircumstance() {
      circumstanceRequest += 1;
      set({ openCircumstance: null });
    },

    async prayerSignalFor(promise, text) {
      try {
        const cards = await repository.getSignalCards(promise.startVerseId, text?.translationCode);
        const card = cards.find((c) => c.signalId === promise.signalId);
        if (card !== undefined) return await prayerFromCard(card, text);
      } catch {
        // Fall through: the category alone still shapes the prayer.
      }
      return { category: promise.category };
    },

    async prayerSignalForDaily(promise) {
      if (promise.packId !== null && promise.translationCode !== null) {
        try {
          const cards = await repository.getSignalCards(promise.startVerseId, promise.translationCode);
          const card = cards.find(
            (c) => c.category === 'PROMISE' && c.startVerseId === promise.startVerseId && c.endVerseId === promise.endVerseId,
          );
          if (card !== undefined) return await prayerFromCard(card, { packId: promise.packId, translationCode: promise.translationCode });
        } catch {
          // Fall through: the passage's own words still shape the prayer.
        }
      }
      const written = await repository.getPassageOpening(promise.startVerseId, promise.endVerseId).catch(() => null);
      return {
        category: 'PROMISE',
        ...(written === null ? {} : { opening: written.opening, ...(written.closing === null ? {} : { closing: written.closing }) }),
        ...(promise.text ? { verse: promise.text } : {}),
      };
    },
  }));
}
