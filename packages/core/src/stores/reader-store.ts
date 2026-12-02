// B3 §4.1 / §4.2 rule 2 — headless reader store (FR-101..103).
//
// A framework-free `zustand/vanilla` store that UI screens subscribe to (React via
// `useStore(store, selector)`); `packages/core` stays 100% pure TypeScript because nothing
// here touches React or the DOM. All reads go through `ReaderRepository` — the store never
// writes SQL (AGENTS.md rule 1) and never throws (failures land in `error` state as a
// canonical `AppError`, AGENTS.md rule 7).

import { createStore, type StoreApi } from 'zustand/vanilla';

import { fromCanonicalVerseId } from '../domain/bbcccvvv';
import { alignChapterVerses, type AlignedVerseRow } from '../domain/verse-alignment';
import { asAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type {
  BookSummary,
  Chapter,
  ReaderRepository,
  SearchHit,
  SearchQuery,
  TranslationRef,
  TranslationSummary,
} from '../repositories/reader-repository';

import type { AsyncStatus } from './types';

const READER_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'This passage could not be loaded. Please try again.',
};

/** The chapter currently open in the reader (FR-101). */
export interface ReaderLocation {
  readonly packId: string;
  readonly translationCode: string;
  readonly bookNumber: number;
  readonly chapter: number;
}

export interface ReaderStoreState {
  /** Chapter, status and error for the primary column. */
  readonly location: ReaderLocation | null;
  readonly chapter: Chapter | null;
  readonly status: AsyncStatus;
  readonly error: AppError | null;
  /** FR-502 — a verse the reader should bring into view, then clear with `clearFocusVerse`. */
  readonly focusVerseId: number | null;
  /** FR-101 — the navigable books of the active translation (canon-wide book picker). */
  readonly books: readonly BookSummary[];
  /** Installed translations (all attached TRANSLATION packs). */
  readonly translations: readonly TranslationSummary[];
  readonly booksStatus: AsyncStatus;
  /** FR-102 — the last chapter compare: one `Chapter` per requested column, in column order. */
  readonly comparisonColumns: readonly Chapter[];
  /** FR-102 — `comparisonColumns` projected onto one row-per-verse grid (see `alignChapterVerses`). */
  readonly comparisonRows: readonly AlignedVerseRow[];
  readonly comparisonStatus: AsyncStatus;
  /** FR-103 — the last search's query, hits and status. */
  readonly searchQuery: string;
  readonly searchResults: readonly SearchHit[];
  readonly searchStatus: AsyncStatus;
  readonly searchError: AppError | null;
}

export interface ReaderStoreActions {
  /** FR-101 — load a chapter into the store. */
  openChapter(location: ReaderLocation): Promise<void>;
  /** FR-502 — open a verse's chapter (unless it is already open) and ask the reader to bring it into view. */
  openVerse(translation: Pick<ReaderLocation, 'packId' | 'translationCode'>, canonicalVerseId: number): Promise<void>;
  clearFocusVerse(): void;
  /** FR-101 / FR-105 — load the installed translations for the passage picker. */
  loadTranslations(): Promise<readonly TranslationSummary[]>;
  /** FR-101 — load the translation's navigable books for the book picker. */
  loadBooks(packId: string, translationCode: string): Promise<readonly BookSummary[]>;
  /** FR-102 — load one chapter across several translations for verse-synchronized columns. */
  compareChapters(
    refs: readonly TranslationRef[],
    bookNumber: number,
    chapter: number,
  ): Promise<readonly AlignedVerseRow[]>;
  /** FR-103 — run a local FTS5 search. */
  search(query: SearchQuery): Promise<readonly SearchHit[]>;
  /** Clear the search panel back to its empty state. */
  clearSearch(): void;
}

export type ReaderStore = StoreApi<ReaderStoreState & ReaderStoreActions>;

const INITIAL_STATE: ReaderStoreState = {
  location: null,
  chapter: null,
  status: 'idle',
  error: null,
  focusVerseId: null,
  books: [],
  translations: [],
  booksStatus: 'idle',
  comparisonColumns: [],
  comparisonRows: [],
  comparisonStatus: 'idle',
  searchQuery: '',
  searchResults: [],
  searchStatus: 'idle',
  searchError: null,
};

export function createReaderStore(reader: ReaderRepository): ReaderStore {
  let chapterRequest = 0;

  return createStore<ReaderStoreState & ReaderStoreActions>()((set, get) => ({
    ...INITIAL_STATE,

    async openChapter(location) {
      const request = (chapterRequest += 1);
      set({ location, status: 'loading', error: null, focusVerseId: null });
      try {
        const chapter = await reader.getChapter(
          location.packId,
          location.translationCode,
          location.bookNumber,
          location.chapter,
        );
        if (request === chapterRequest) set({ chapter, status: 'ready' });
      } catch (error) {
        if (request === chapterRequest) set({ chapter: null, status: 'error', error: asAppError(error, READER_FAILURE) });
      }
    },

    async openVerse(translation, canonicalVerseId) {
      const { book, chapter } = fromCanonicalVerseId(canonicalVerseId);
      const { location, status } = get();
      const sameTranslation = location?.packId === translation.packId && location.translationCode === translation.translationCode;
      if (sameTranslation && location.bookNumber === book && location.chapter === chapter && status !== 'error') {
        set({ focusVerseId: canonicalVerseId });
        return;
      }
      const opening = get().openChapter({
        packId: translation.packId,
        translationCode: translation.translationCode,
        bookNumber: book,
        chapter,
      });
      set({ focusVerseId: canonicalVerseId });
      if (!sameTranslation) await get().loadBooks(translation.packId, translation.translationCode);
      await opening;
    },

    clearFocusVerse() {
      set({ focusVerseId: null });
    },

    async loadTranslations() {
      try {
        const translations = await reader.listTranslations();
        set({ translations });
        return translations;
      } catch {
        set({ translations: [] });
        return [];
      }
    },

    async loadBooks(packId, translationCode) {
      set({ booksStatus: 'loading' });
      try {
        const books = await reader.listBooks(packId, translationCode);
        set({ books, booksStatus: 'ready' });
        return books;
      } catch (error) {
        set({ books: [], booksStatus: 'error', error: asAppError(error, READER_FAILURE) });
        return [];
      }
    },

    async compareChapters(refs, bookNumber, chapter) {
      set({ comparisonStatus: 'loading' });
      try {
        const columns = await reader.compareChapters(refs, bookNumber, chapter);
        const comparisonRows = alignChapterVerses(columns);
        set({ comparisonColumns: columns, comparisonRows, comparisonStatus: 'ready' });
        return comparisonRows;
      } catch {
        set({ comparisonColumns: [], comparisonRows: [], comparisonStatus: 'error' });
        return [];
      }
    },

    async search(query) {
      set({ searchQuery: query.text, searchStatus: 'loading', searchError: null });
      try {
        const searchResults = await reader.search(query);
        set({ searchResults, searchStatus: 'ready' });
        return searchResults;
      } catch (error) {
        set({ searchResults: [], searchStatus: 'error', searchError: asAppError(error, READER_FAILURE) });
        return [];
      }
    },

    clearSearch() {
      set({ searchQuery: '', searchResults: [], searchStatus: 'idle', searchError: null });
    },
  }));
}
