// FR-103 offline FTS5 search (desktop) — redesigned with progressive filter pills, 6-point states,
// and direct open-in-reader navigation. Zero SQL (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';

import {
  formatCanonicalRange,
  type BookSummary,
  type TranslationSummary,
} from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './shell/Icon';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

const TESTAMENT_OPTIONS: readonly { readonly value: '' | 'OT' | 'NT'; readonly label: string }[] = [
  { value: '', label: 'All' },
  { value: 'OT', label: 'OT' },
  { value: 'NT', label: 'NT' },
];

const SAMPLE_QUERIES = ['steadfast love', 'shepherd', 'living water', 'peace'] as const;

function renderSnippet(snippet: string): ReactNode[] {
  return snippet.split(/(\[\[.*?\]\])/g).map((part, index) =>
    part.startsWith('[[') && part.endsWith(']]') ? (
      <mark
        key={index}
        className="bg-transparent font-semibold text-ink-primary underline decoration-accent decoration-2 underline-offset-4"
      >
        {part.slice(2, -2)}
      </mark>
    ) : (
      part
    ),
  );
}

export function SearchView({
  onRead,
  onOpenLibrary,
}: {
  readonly onRead?: () => void;
  readonly onOpenLibrary?: () => void;
}) {
  const { stores } = useCoreRuntime();
  const {
    location,
    translations,
    books,
    searchQuery,
    searchResults,
    searchStatus,
    searchError,
  } = useCoreStore(stores.reader);

  const [selectedTranslation, setSelectedTranslation] = useState<TranslationSummary | null>(null);
  const [bookNumberFilter, setBookNumberFilter] = useState<number | null>(null);
  const [testament, setTestament] = useState<'' | 'OT' | 'NT'>('');
  const [text, setText] = useState(searchQuery);

  useEffect(() => {
    void stores.reader.getState().loadTranslations();
  }, [stores]);

  const activeTranslation = useMemo<TranslationSummary | null>(() => {
    if (selectedTranslation !== null) {
      const stillInstalled = translations.find(
        (t) => t.packId === selectedTranslation.packId && t.translationCode === selectedTranslation.translationCode,
      );
      if (stillInstalled !== undefined) return stillInstalled;
    }
    if (location !== null) {
      const fromLocation = translations.find(
        (t) => t.packId === location.packId && t.translationCode === location.translationCode,
      );
      if (fromLocation !== undefined) return fromLocation;
    }
    return translations[0] ?? null;
  }, [selectedTranslation, translations, location]);

  useEffect(() => {
    if (activeTranslation === null) return;
    void stores.reader.getState().loadBooks(activeTranslation.packId, activeTranslation.translationCode);
  }, [stores, activeTranslation]);

  const runSearch = useCallback(
    (
      overrideText?: string,
      overrideBookNumber?: number | null,
      overrideTestament?: '' | 'OT' | 'NT',
      overrideTr?: TranslationSummary | null,
    ) => {
      const tr = overrideTr !== undefined ? overrideTr : activeTranslation;
      if (tr === null) return;
      const queryText = (overrideText ?? text).trim();
      if (queryText === '') {
        stores.reader.getState().clearSearch();
        return;
      }
      const nextBookNumber = overrideBookNumber !== undefined ? overrideBookNumber : bookNumberFilter;
      const nextTestament = overrideTestament !== undefined ? overrideTestament : testament;
      void stores.reader.getState().search({
        packId: tr.packId,
        translationCode: tr.translationCode,
        text: queryText,
        bookNumber: nextBookNumber ?? undefined,
        testament: nextTestament === '' ? undefined : nextTestament,
      });
    },
    [activeTranslation, text, bookNumberFilter, testament, stores],
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runSearch();
  }

  const filteredBooks = useMemo<readonly BookSummary[]>(() => {
    if (testament === '') return books;
    return books.filter((b) => b.testament === testament);
  }, [books, testament]);

  const hasFilters =
    bookNumberFilter !== null ||
    testament !== '' ||
    (activeTranslation !== null && translations[0] !== undefined && activeTranslation.packId !== translations[0].packId);

  const clearFilters = () => {
    const base = translations[0] ?? null;
    setSelectedTranslation(base);
    setBookNumberFilter(null);
    setTestament('');
    runSearch(text, null, '', base);
  };

  const openHit = (canonicalVerseId: number, translationCode: string) => {
    const target =
      translations.find((t) => t.translationCode === translationCode) ?? activeTranslation;
    if (target === null) return;
    void stores.reader
      .getState()
      .openVerse({ packId: target.packId, translationCode: target.translationCode }, canonicalVerseId);
    onRead?.();
  };

  return (
    <section className="mx-auto flex h-full max-w-3xl flex-col gap-md overflow-hidden py-sm">
      <header className="flex items-baseline justify-between gap-md">
        <h2 className="font-display text-4xl font-normal text-ink-primary">Search Scripture</h2>
        <span className="font-ui text-uiXs text-ink-secondary">
          {`Instant offline search${activeTranslation !== null ? ` · ${activeTranslation.translationCode}` : ''}`}
        </span>
      </header>

      <OfflineBanner />

      <form onSubmit={onSubmit} className="flex flex-col gap-sm">
        <div className="flex flex-wrap items-center gap-sm">
          <div className="flex h-11 min-w-64 flex-1 items-center gap-sm rounded-pill border border-hairline-strong bg-surface px-md">
            <Icon name="search" size={16} className="shrink-0 text-ink-secondary" />
            <input
              className="w-full bg-transparent font-ui text-uiSm text-ink-primary outline-none placeholder:text-ink-secondary"
              value={text}
              placeholder="Search a word or phrase… (e.g. steadfast love, shepherd)"
              aria-label="Search scripture query"
              onChange={(e) => setText(e.target.value)}
            />
            {text.length > 0 && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => {
                  setText('');
                  stores.reader.getState().clearSearch();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-ink-secondary hover:text-ink-primary"
              >
                <Icon name="close" size={12} />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={activeTranslation === null}
            className="h-11 rounded-pill bg-accent px-xl font-ui text-uiSm font-medium text-ink-on-accent transition hover:opacity-90 disabled:opacity-40"
          >
            Search
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-xs">
          {translations.length > 0 && activeTranslation !== null && (
            <select
              aria-label="Search translation"
              className="h-9 rounded-pill border border-hairline bg-elevated px-md font-ui text-uiXs font-medium text-ink-primary outline-none focus:border-accent"
              value={`${activeTranslation.packId}:${activeTranslation.translationCode}`}
              onChange={(e) => {
                const next =
                  translations.find((t) => `${t.packId}:${t.translationCode}` === e.target.value) ?? null;
                setSelectedTranslation(next);
                setBookNumberFilter(null);
                runSearch(text, null, testament, next);
              }}
            >
              {translations.map((t) => (
                <option key={`${t.packId}:${t.translationCode}`} value={`${t.packId}:${t.translationCode}`}>
                  {t.name !== '' ? `${t.translationCode} · ${t.name}` : t.translationCode}
                </option>
              ))}
            </select>
          )}

          {books.length > 0 && (
            <select
              aria-label="Filter by book"
              className="h-9 rounded-pill border border-hairline bg-elevated px-md font-ui text-uiXs font-medium text-ink-primary outline-none focus:border-accent"
              value={bookNumberFilter === null ? '' : String(bookNumberFilter)}
              onChange={(e) => {
                const next = e.target.value === '' ? null : Number(e.target.value);
                setBookNumberFilter(next);
                runSearch(text, next, testament);
              }}
            >
              <option value="">All books</option>
              {filteredBooks.map((book) => (
                <option key={book.bookNumber} value={String(book.bookNumber)}>
                  {book.name}
                </option>
              ))}
            </select>
          )}

          <div
            role="tablist"
            aria-label="Filter by testament"
            className="inline-flex rounded-pill border border-hairline bg-sunken p-xxs"
          >
            {TESTAMENT_OPTIONS.map((option) => {
              const active = testament === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    const currentBook = books.find((b) => b.bookNumber === bookNumberFilter) ?? null;
                    const nextBookNum =
                      currentBook !== null && option.value !== '' && currentBook.testament !== option.value
                        ? null
                        : bookNumberFilter;
                    setTestament(option.value);
                    if (nextBookNum !== bookNumberFilter) setBookNumberFilter(nextBookNum);
                    runSearch(text, nextBookNum, option.value);
                  }}
                  className={`rounded-pill px-md py-xxs font-ui text-uiXs font-medium transition ${
                    active ? 'bg-surface text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-sm font-ui text-uiXs font-medium text-accent underline underline-offset-4 hover:opacity-80"
            >
              Clear all
            </button>
          )}
        </div>
      </form>

      <div className="flex-1 overflow-y-auto pr-xs">
        {translations.length === 0 && searchStatus !== 'loading' ? (
          <EmptyStateCard
            icon="library"
            title="Add a Bible to search"
            body="Download a Scripture translation once in the Library and search every verse offline."
            actionLabel={onOpenLibrary !== undefined ? 'Open Library' : undefined}
            onAction={onOpenLibrary}
          />
        ) : searchStatus === 'loading' ? (
          <div className="flex flex-col gap-sm">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </div>
        ) : searchError !== null ? (
          <ErrorStateCard
            title="Search needs attention"
            body={`We kept your query “${text || searchQuery}”. ${searchError.userMessage}`}
            retryLabel="Retry search"
            onRetry={() => runSearch()}
          />
        ) : searchStatus === 'idle' ? (
          <div className="flex flex-col gap-md">
            <EmptyStateCard
              icon="search"
              title="Search across Scripture"
              body="Runs instantly on your device. Enter any word or phrase, or try a starting search below."
            />
            <div className="flex flex-wrap justify-center gap-xs">
              {SAMPLE_QUERIES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setText(sample);
                    runSearch(sample);
                  }}
                  className="rounded-pill border border-hairline bg-surface px-md py-xs font-ui text-uiXs font-medium text-accent transition hover:border-accent"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        ) : searchResults.length === 0 ? (
          <EmptyStateCard
            icon="search"
            title="No matching verses"
            body={`Nothing matched “${searchQuery}”. Try fewer words or clear your active book and testament filters.`}
            actionLabel={hasFilters ? 'Clear filters' : undefined}
            onAction={hasFilters ? clearFilters : undefined}
          />
        ) : (
          <div className="flex flex-col gap-sm pb-lg">
            <div className="flex items-center justify-between font-ui text-uiXs text-ink-secondary">
              <span>{`${searchResults.length} verse${searchResults.length === 1 ? '' : 's'} in ${activeTranslation?.translationCode ?? 'BSB'}`}</span>
              <span>Select any verse to open in Reader</span>
            </div>
            <ul className="flex flex-col gap-sm">
              {searchResults.map((hit) => {
                const refLabel = formatCanonicalRange(hit.canonicalVerseId, hit.canonicalVerseId);
                return (
                  <li key={`${hit.canonicalVerseId}-${hit.translationCode}`}>
                    <button
                      type="button"
                      onClick={() => openHit(hit.canonicalVerseId, hit.translationCode)}
                      className="flex w-full items-center justify-between gap-md rounded-lg border border-hairline bg-surface px-lg py-md text-left transition hover:border-accent"
                    >
                      <div className="flex flex-col gap-xxs">
                        <div className="flex items-baseline gap-sm">
                          <span className="font-ui text-uiSm font-semibold text-ink-primary">
                            {refLabel}
                          </span>
                          <span className="font-ui text-uiXs text-ink-secondary">
                            {hit.translationCode}
                          </span>
                        </div>
                        <p className="font-scripture text-ink-primary">{renderSnippet(hit.snippet)}</p>
                      </div>
                      <span className="shrink-0 rounded-pill border border-hairline bg-elevated px-md py-xs font-ui text-uiXs font-medium text-ink-primary">
                        Open →
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
