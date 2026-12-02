// FR-506 — headless store for the reader's own marks (B3 §4.2 rule 2: UIs subscribe, no SQL).
//
// It holds every mark of the current user, so the reader, the mark sheet and "Your marks" show the
// same list. The runtime calls `reload()` when the vault locks or unlocks (a locked note must leave
// memory) and after a sync.

import { createStore, type StoreApi } from 'zustand/vanilla';

import type { PersonalSignal } from '../domain/types';
import { asAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import type { PersonalSignalInput, PersonalSignalsRepository } from '../repositories/personal-signals-repository';
import type { ReaderRepository } from '../repositories/reader-repository';

import { readPassageText, type PromiseTextSource } from './passage-text';

const SAVE_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'NONE',
  userMessage: 'Your mark could not be saved. Please try again.',
};
const LOAD_FAILURE: AppErrorFallback = { ...SAVE_FAILURE, userMessage: 'Your marks could not be loaded.' };

export interface PersonalSignalsState {
  readonly status: 'idle' | 'ready';
  /** All the reader's marks, in Bible order. */
  readonly marks: readonly PersonalSignal[];
  /** The words of each mark in the reader's translation, once `loadTexts` has run. */
  readonly texts: ReadonlyMap<string, string>;
  readonly error: AppError | null;
  load(): Promise<void>;
  /** Read again, but only if the marks are in use. */
  reload(): Promise<void>;
  /** Create a mark, or change the one with `id`. `false` leaves the reason in `error`. */
  save(input: PersonalSignalInput, id?: string): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  loadTexts(text: PromiseTextSource): Promise<void>;
  clearError(): void;
}

export type PersonalSignalsStore = StoreApi<PersonalSignalsState>;

export function createPersonalSignalsStore(
  repository: PersonalSignalsRepository,
  currentUserId: () => Promise<string>,
  reader?: ReaderRepository,
): PersonalSignalsStore {
  let request = 0;
  let textRequest = 0;

  return createStore<PersonalSignalsState>((set, get) => {
    const change = async (write: (userId: string) => Promise<void>): Promise<boolean> => {
      try {
        await write(await currentUserId());
      } catch (err) {
        set({ error: asAppError(err, SAVE_FAILURE) });
        return false;
      }
      await get().load();
      return true;
    };

    return {
      status: 'idle',
      marks: [],
      texts: new Map(),
      error: null,

      async load() {
        const mine = (request += 1);
        try {
          const marks = await repository.list(await currentUserId());
          if (mine === request) set({ status: 'ready', marks, error: null });
        } catch (err) {
          if (mine === request) set({ status: 'ready', marks: [], error: asAppError(err, LOAD_FAILURE) });
        }
      },

      async reload() {
        if (request > 0) await get().load();
      },

      save(input, id) {
        return change((userId) =>
          id === undefined ? repository.create(userId, input) : repository.update(id, userId, input),
        );
      },

      remove(id) {
        return change((userId) => repository.remove(id, userId));
      },

      async loadTexts(text) {
        const mine = (textRequest += 1);
        const found = await Promise.all(
          get().marks.map(async (mark) => [mark.id, await readPassageText(reader, mark, text)] as const),
        );
        if (mine !== textRequest) return;
        const texts = new Map<string, string>();
        for (const [id, words] of found) if (words !== null) texts.set(id, words);
        set({ texts });
      },

      clearError() {
        set({ error: null });
      },
    };
  });
}
