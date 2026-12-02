// A2 §4.5 FR-508 — headless store for the Unfolding Story: the eras, and one era's passages in the order
// they happened with their words in the reader's translation. It supplies order and markers only; every
// verse keeps its canonical id, so leaving the mode is `ReaderStore.openVerse` on the same verse.

import { createStore, type StoreApi } from 'zustand/vanilla';

import type { StoryEra, StoryItem } from '../domain/types';
import { asAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type { ReaderRepository } from '../repositories/reader-repository';
import type { StudyRefsRepository } from '../repositories/study-refs-repository';

import type { PromiseTextSource } from './passage-text';

const STORY_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'The story could not be loaded.',
};

/** A passage up to this long is read in place; a longer one (a whole book) opens with its first verses. */
export const STORY_INLINE_VERSES = 80;
export const STORY_OPENING_VERSES = 12;
const TEXT_BATCH = 8;

export interface StoryVerse {
  readonly canonicalVerseId: number;
  readonly chapter: number;
  readonly verse: number;
  readonly text: string;
}

export interface StoryPassage extends StoryItem {
  /** `undefined` while loading; empty when the translation lacks the passage. */
  readonly verses: readonly StoryVerse[] | undefined;
  /** Where to read on when `verses` is only the opening of a longer passage, else `null`. */
  readonly nextVerseId: number | null;
}

export interface StoryState {
  readonly status: 'idle' | 'loading' | 'ready';
  /** False when the installed `study_refs` pack has no story (or there is none): offer the Library. */
  readonly available: boolean;
  readonly eras: readonly StoryEra[];
  readonly eraId: string | null;
  readonly passages: readonly StoryPassage[];
  /** The passage to bring into view: the one the reader came from, else `null`. */
  readonly focusItemId: number | null;
  readonly error: AppError | null;
  /** Open the story where the reader is: the era holding `chapter`, or the first one. */
  enter(chapter: { readonly bookNumber: number; readonly chapter: number } | undefined, text?: PromiseTextSource): Promise<void>;
  openEra(eraId: string, text?: PromiseTextSource): Promise<void>;
  clearFocus(): void;
}

export type StoryStore = StoreApi<StoryState>;

export function createStoryStore(repository: StudyRefsRepository, reader?: ReaderRepository): StoryStore {
  let request = 0;

  const readVerses = async (item: StoryItem, text: PromiseTextSource | undefined): Promise<Pick<StoryPassage, 'verses' | 'nextVerseId'>> => {
    if (reader === undefined || text === undefined) return { verses: [], nextVerseId: null };
    try {
      const rows = await reader.getVerseRange(text.packId, text.translationCode, item.startVerseId, item.endVerseId);
      const continues = rows.length > STORY_INLINE_VERSES;
      return {
        nextVerseId: continues ? (rows[STORY_OPENING_VERSES]?.canonicalVerseId ?? null) : null,
        verses: (continues ? rows.slice(0, STORY_OPENING_VERSES) : rows).map((row) => ({
          canonicalVerseId: row.canonicalVerseId,
          chapter: row.chapter,
          verse: row.verse,
          text: row.plainText.replace(/¶\s*/g, '').trim(),
        })),
      };
    } catch {
      return { verses: [], nextVerseId: null };
    }
  };

  return createStore<StoryState>((set, get) => {
    const load = async (mine: number, eraId: string, focusItemId: number | null, text: PromiseTextSource | undefined): Promise<void> => {
      const items = await repository.getStoryItems(eraId);
      if (mine !== request) return;
      set({
        status: 'ready',
        eraId,
        focusItemId,
        passages: items.map((item) => ({ ...item, verses: undefined, nextVerseId: null })),
      });
      // The passage in view first, then the rest in order, a few at a time.
      const focusIndex = Math.max(0, items.findIndex((item) => item.itemId === focusItemId));
      const order = [...items.slice(focusIndex), ...items.slice(0, focusIndex)];
      for (let i = 0; i < order.length; i += TEXT_BATCH) {
        const batch = await Promise.all(order.slice(i, i + TEXT_BATCH).map(async (item) => [item.itemId, await readVerses(item, text)] as const));
        if (mine !== request) return;
        const words = new Map(batch);
        set({ passages: get().passages.map((passage) => ({ ...passage, ...words.get(passage.itemId) })) });
      }
    };

    return {
      status: 'idle',
      available: false,
      eras: [],
      eraId: null,
      passages: [],
      focusItemId: null,
      error: null,

      async enter(chapter, text) {
        const mine = (request += 1);
        set({ status: 'loading', error: null });
        try {
          const eras = await repository.getStoryEras();
          const here = chapter === undefined ? null : await repository.findStoryItem(chapter.bookNumber, chapter.chapter);
          if (mine !== request) return;
          const eraId = here?.eraId ?? eras[0]?.eraId;
          set({ eras, available: eras.length > 0 });
          if (eraId === undefined) set({ status: 'ready', eraId: null, passages: [], focusItemId: null });
          else await load(mine, eraId, here?.itemId ?? null, text);
        } catch (error) {
          if (mine === request) set({ status: 'ready', error: asAppError(error, STORY_FAILURE) });
        }
      },

      async openEra(eraId, text) {
        const mine = (request += 1);
        set({ error: null });
        try {
          await load(mine, eraId, null, text);
        } catch (error) {
          if (mine === request) set({ error: asAppError(error, STORY_FAILURE) });
        }
      },

      clearFocus() {
        set({ focusItemId: null });
      },
    };
  });
}
