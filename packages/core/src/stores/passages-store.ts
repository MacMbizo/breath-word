// A2 §4.5 FR-502 — headless store for the browsable passage lists: named collections and one
// category across a book ("Promises in Romans"). A missing `study_signals` pack is not an error;
// `available` tells the UI to offer the Library.

import { createStore, type StoreApi } from 'zustand/vanilla';

import { bookName } from '../domain/bbcccvvv';
import type { SignalCategory, SignalCollection } from '../domain/types';
import { asAppError, isAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type { ReaderRepository } from '../repositories/reader-repository';
import type { SignalsRepository } from '../repositories/signals-repository';
import type { PassageListEntry, PassageListKind } from '../signals/passage-list';

import { readPassageText, type PromiseTextSource } from './passage-text';

const PASSAGES_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'These passages could not be loaded.',
};

/** Words arrive in batches, so a list of hundreds shows its references at once. */
const TEXT_BATCH = 40;

const CATEGORY_TITLES: Readonly<Record<SignalCategory, string>> = {
  PROMISE: 'Promises',
  COMMAND: 'Commands',
  WARNING: 'Warnings',
  WISDOM: 'Wisdom',
};

export type SignalCounts = Readonly<Record<SignalCategory, number>>;

export interface OpenPassageList {
  readonly list: PassageListKind;
  readonly title: string;
  readonly entries: readonly PassageListEntry[];
  /** The credit of each source the passages come from (FR-501). */
  readonly credits: readonly string[];
}

export interface PassagesState {
  readonly status: 'idle' | 'loading' | 'ready';
  readonly available: boolean;
  readonly collections: readonly SignalCollection[];
  /** The book `bookCounts` belongs to: how many passages of each category it holds. */
  readonly bookNumber: number | null;
  readonly bookCounts: SignalCounts | null;
  readonly open: OpenPassageList | null;
  readonly error: AppError | null;
  /** The collections and, when a book is given, its counts. */
  loadOverview(bookNumber?: number): Promise<void>;
  openList(list: PassageListKind, text?: PromiseTextSource): Promise<void>;
  closeList(): void;
}

export type PassagesStore = StoreApi<PassagesState>;

const rangeKey = (p: { startVerseId: number; endVerseId: number }): string => `${p.startVerseId}-${p.endVerseId}`;

export function createPassagesStore(repository: SignalsRepository, reader?: ReaderRepository): PassagesStore {
  let overviewRequest = 0;
  let listRequest = 0;

  const load = async (list: PassageListKind): Promise<OpenPassageList | null> => {
    const sources = await repository.getSources();
    const creditsOf = (ids: readonly string[]): string[] =>
      [...new Set(ids)].flatMap((id) => {
        const credit = sources.get(id)?.attributionText;
        return credit === undefined ? [] : [credit];
      });
    if (list.kind === 'collection') {
      const collection = (await repository.getCollections()).find((c) => c.collectionId === list.collectionId);
      if (collection === undefined) return null;
      const items = await repository.getCollectionItems(list.collectionId);
      return {
        list,
        title: collection.title,
        credits: creditsOf([collection.sourceId]),
        entries: items.map((item) => ({
          key: String(item.seq),
          startVerseId: item.startVerseId,
          endVerseId: item.endVerseId,
          passageReference: item.passageReference,
          heading: item.label,
          text: undefined,
        })),
      };
    }
    // Two sources (or two headings) may list one passage; it is one entry, under the first heading.
    const seen = new Set<string>();
    const passages = (await repository.getBookSignals(list.bookNumber, list.category)).filter((signal) => {
      const key = rangeKey(signal);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return {
      list,
      title: `${CATEGORY_TITLES[list.category]} in ${bookName(list.bookNumber)}`,
      credits: creditsOf(passages.map((signal) => signal.sourceId)),
      entries: passages.map((signal) => ({
        key: String(signal.signalId),
        startVerseId: signal.startVerseId,
        endVerseId: signal.endVerseId,
        passageReference: signal.passageReference,
        heading: signal.headingTitle,
        text: undefined,
      })),
    };
  };

  return createStore<PassagesState>((set) => ({
    status: 'idle',
    available: false,
    collections: [],
    bookNumber: null,
    bookCounts: null,
    open: null,
    error: null,

    async loadOverview(bookNumber) {
      const request = (overviewRequest += 1);
      set({ status: 'loading' });
      try {
        const collections = await repository.getCollections();
        const bookCounts = bookNumber === undefined ? null : await repository.getBookSignalCounts(bookNumber);
        if (request !== overviewRequest) return;
        set({ status: 'ready', available: true, collections, bookNumber: bookNumber ?? null, bookCounts, error: null });
      } catch (err) {
        if (request !== overviewRequest) return;
        const absent = isAppError(err) && err.code === 'DB_CONTENT_PACK_NOT_ATTACHED';
        set({
          status: 'ready',
          available: !absent,
          collections: [],
          bookNumber: null,
          bookCounts: null,
          error: absent ? null : asAppError(err, PASSAGES_FAILURE),
        });
      }
    },

    async openList(list, text) {
      const request = (listRequest += 1);
      set({ open: null, error: null });
      try {
        const open = await load(list);
        if (request !== listRequest) return;
        set({ open });
        if (open === null) return;
        let entries = open.entries;
        for (let from = 0; from < entries.length; from += TEXT_BATCH) {
          const words = await Promise.all(entries.slice(from, from + TEXT_BATCH).map((entry) => readPassageText(reader, entry, text)));
          if (request !== listRequest) return;
          entries = entries.map((entry, i) => (i >= from && i < from + TEXT_BATCH ? { ...entry, text: words[i - from] ?? null } : entry));
          set({ open: { ...open, entries } });
        }
      } catch (err) {
        if (request === listRequest) set({ open: null, error: asAppError(err, PASSAGES_FAILURE) });
      }
    },

    closeList() {
      listRequest += 1;
      set({ open: null });
    },
  }));
}
