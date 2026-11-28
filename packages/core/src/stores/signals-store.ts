// A2 §4.5 FR-501–FR-505 — headless Scripture Signals store (B3 §4.2 rule 2: UIs subscribe, no SQL).
//
// The reader loads a chapter's signals and turns them into page marks with `computeVerseMarks`;
// tapping a sign opens the cards for that verse. A missing `study_signals` pack is not an error
// the reader shows: the page simply has no signs, and `available` tells the UI to offer the Library.

import { createStore, type StoreApi } from 'zustand/vanilla';

import type { DailyPromise, SignalCard, VerseSignal } from '../domain/types';
import { asAppError, isAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type { SignalsRepository } from '../repositories/signals-repository';

const SIGNALS_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'Scripture Signals could not be loaded.',
};

const notAttached = (err: unknown): boolean => isAppError(err) && err.code === 'DB_CONTENT_PACK_NOT_ATTACHED';

export interface SignalsState {
  /** False until a load finds the pack attached; the reader then shows no signs. */
  readonly available: boolean;
  /** `book:chapter` the `signals` belong to. */
  readonly chapterKey: string | null;
  readonly signals: readonly VerseSignal[];
  /** Cards for the tapped verse (`null` = closed). */
  readonly cards: readonly SignalCard[] | null;
  readonly cardVerseId: number | null;
  readonly dailyPromise: DailyPromise | null;
  readonly error: AppError | null;
  loadChapter(book: number, chapter: number): Promise<void>;
  openCards(verseId: number, translationCode?: string): Promise<void>;
  closeCards(): void;
  loadDailyPromise(date?: Date): Promise<void>;
}

export type SignalsStore = StoreApi<SignalsState>;

export function createSignalsStore(repository: SignalsRepository): SignalsStore {
  let chapterRequest = 0;
  let cardRequest = 0;
  return createStore<SignalsState>((set) => ({
    available: false,
    chapterKey: null,
    signals: [],
    cards: null,
    cardVerseId: null,
    dailyPromise: null,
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

    async loadDailyPromise(date = new Date()) {
      try {
        set({ dailyPromise: await repository.getDailyPromise(date.getMonth() + 1, date.getDate()), error: null });
      } catch (err) {
        if (notAttached(err)) set({ dailyPromise: null });
        else set({ error: asAppError(err, SIGNALS_FAILURE) });
      }
    },
  }));
}
