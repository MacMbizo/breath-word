// FR-102 parallel multi-translation compare (desktop) — redesigned with Passage Popover pill,
// toggleable version pills, synchronized column grid, and 6-point states. Zero SQL (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';

import { bookName, fromCanonicalVerseId, type TranslationRef } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { PassagePopover } from './PassagePopover';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';
import { VerseSpans } from './VerseSpans';

const DEFAULT_BOOK = 45;
const DEFAULT_CHAPTER = 8;

function sameRef(a: TranslationRef, b: TranslationRef): boolean {
  return a.packId === b.packId && a.translationCode === b.translationCode;
}

export function CompareView({ onOpenLibrary }: { readonly onOpenLibrary?: () => void }) {
  const { stores } = useCoreRuntime();
  const {
    location,
    translations,
    books,
    comparisonRows,
    comparisonStatus,
  } = useCoreStore(stores.reader);

  const [bookNumber, setBookNumber] = useState<number>(() => location?.bookNumber ?? DEFAULT_BOOK);
  const [chapterNumber, setChapterNumber] = useState<number>(() => location?.chapter ?? DEFAULT_CHAPTER);
  const [selectedRefs, setSelectedRefs] = useState<TranslationRef[]>([]);
  const [passageOpen, setPassageOpen] = useState(false);

  useEffect(() => {
    void stores.reader.getState().loadTranslations();
  }, [stores]);

  useEffect(() => {
    if (translations.length === 0) return;
    setSelectedRefs((prev) => {
      const kept = prev.filter((ref) => translations.some((t) => sameRef(t, ref)));
      if (kept.length > 0) return kept;
      return translations.slice(0, Math.min(2, translations.length)).map((t) => ({
        packId: t.packId,
        translationCode: t.translationCode,
      }));
    });
  }, [translations]);

  const primaryRef = selectedRefs[0] ?? translations[0] ?? null;
  useEffect(() => {
    if (primaryRef === null) return;
    void stores.reader.getState().loadBooks(primaryRef.packId, primaryRef.translationCode);
  }, [stores, primaryRef]);

  const runCompare = useCallback(() => {
    if (selectedRefs.length === 0) return;
    void stores.reader.getState().compareChapters(selectedRefs, bookNumber, chapterNumber);
  }, [stores, selectedRefs, bookNumber, chapterNumber]);

  useEffect(() => {
    runCompare();
  }, [runCompare]);

  const toggleTranslation = (ref: TranslationRef) => {
    setSelectedRefs((prev) => {
      const exists = prev.some((item) => sameRef(item, ref));
      if (exists) {
        if (prev.length <= 1) return prev;
        return prev.filter((item) => !sameRef(item, ref));
      }
      return [...prev, ref];
    });
  };

  const pickChapter = (nextBook: number, nextChapter: number) => {
    setBookNumber(nextBook);
    setChapterNumber(nextChapter);
    setPassageOpen(false);
  };

  const passageLabel = useMemo(() => `${bookName(bookNumber)} ${chapterNumber}`, [bookNumber, chapterNumber]);
  const gridTemplateColumns = `2.25rem repeat(${Math.max(selectedRefs.length, 1)}, minmax(0, 1fr))`;

  return (
    <section className="mx-auto flex h-full max-w-5xl flex-col gap-md overflow-hidden py-sm">
      <header className="flex flex-wrap items-center justify-between gap-md border-b border-hairline pb-md">
        <div className="flex items-baseline gap-md">
          <h2 className="font-display text-4xl font-normal text-ink-primary">Compare</h2>
          {translations.length > 0 && (
            <button
              type="button"
              onClick={() => setPassageOpen(true)}
              className="rounded-pill border border-hairline bg-elevated px-lg py-xs font-ui text-uiSm font-medium text-ink-primary transition hover:border-accent"
            >
              {`${passageLabel} ▾`}
            </button>
          )}
        </div>

        {translations.length > 0 && (
          <div className="flex flex-wrap items-center gap-xs">
            <span className="mr-xs font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary">
              Versions
            </span>
            {translations.map((tr) => {
              const ref: TranslationRef = { packId: tr.packId, translationCode: tr.translationCode };
              const active = selectedRefs.some((item) => sameRef(item, ref));
              return (
                <button
                  key={`${tr.packId}:${tr.translationCode}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTranslation(ref)}
                  className={`rounded-pill border px-md py-xs font-ui text-uiXs font-semibold transition ${
                    active
                      ? 'border-accent bg-accent text-ink-on-accent'
                      : 'border-hairline bg-surface text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {tr.translationCode}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <OfflineBanner />

      <div className="flex-1 overflow-y-auto pr-xs">
        {translations.length === 1 && (
          <div className="mb-md flex items-center justify-between gap-md rounded-lg border border-hairline bg-sunken px-lg py-sm">
            <span className="font-ui text-uiXs text-ink-secondary">
              Only one Bible is on your device. Install another translation in Library to compare side by side.
            </span>
            {onOpenLibrary !== undefined && (
              <button
                type="button"
                onClick={onOpenLibrary}
                className="shrink-0 rounded-pill border border-hairline bg-surface px-md py-xxs font-ui text-uiXs font-semibold text-accent hover:border-accent"
              >
                Open Library
              </button>
            )}
          </div>
        )}

        {translations.length === 0 && comparisonStatus !== 'loading' ? (
          <EmptyStateCard
            icon="compare"
            title="Add Bibles to compare"
            body="Download two translations from Library to read chapters side by side offline."
            actionLabel={onOpenLibrary !== undefined ? 'Open Library' : undefined}
            onAction={onOpenLibrary}
          />
        ) : comparisonStatus === 'loading' ? (
          <div className="flex flex-col gap-md">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </div>
        ) : comparisonStatus === 'error' ? (
          <ErrorStateCard
            title="Couldn’t align columns"
            body="One of the selected chapters is unavailable in your installed packs."
            retryLabel="Try again"
            onRetry={runCompare}
          />
        ) : comparisonRows.length === 0 ? (
          <EmptyStateCard
            icon="compare"
            title="Chapter unavailable"
            body={`${passageLabel} wasn’t found in the selected versions. Choose another passage.`}
            actionLabel="Choose passage"
            onAction={() => setPassageOpen(true)}
          />
        ) : (
          <div className="flex flex-col pb-lg">
            <div
              className="sticky top-0 z-10 grid gap-lg border-b border-hairline bg-canvas pb-sm pt-xs"
              style={{ gridTemplateColumns }}
            >
              <span />
              {selectedRefs.map((ref) => (
                <span
                  key={`${ref.packId}:${ref.translationCode}`}
                  className="font-ui text-uiXs font-semibold uppercase tracking-wider text-accent"
                >
                  {ref.translationCode}
                </span>
              ))}
            </div>
            {comparisonRows.map((row) => (
              <div
                key={row.canonicalVerseId}
                className="grid items-start gap-lg border-b border-hairline py-md"
                style={{ gridTemplateColumns }}
              >
                <span className="font-ui text-uiXs font-semibold text-ink-verse">{row.verse}</span>
                {row.cells.map((cell, index) => (
                  <p
                    key={index}
                    className="font-scripture text-ink-primary"
                    style={{ lineHeight: 1.72 }}
                  >
                    {cell === undefined ? (
                      <span className="font-ui text-uiXs text-ink-secondary">—</span>
                    ) : (
                      <VerseSpans verseId={cell.canonicalVerseId} spans={cell.spans} />
                    )}
                  </p>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <PassagePopover
        visible={passageOpen}
        onClose={() => setPassageOpen(false)}
        translations={translations}
        packId={primaryRef?.packId ?? ''}
        translationCode={primaryRef?.translationCode ?? ''}
        books={books}
        bookNumber={bookNumber}
        chapter={chapterNumber}
        onSelectTranslation={(tr) => {
          setSelectedRefs((prev) => {
            if (prev.some((item) => sameRef(item, tr))) return prev;
            return [{ packId: tr.packId, translationCode: tr.translationCode }, ...prev];
          });
        }}
        onSelectChapter={pickChapter}
        onSelectVerse={(nextBook, nextChapter, canonical) => {
          const parsed = fromCanonicalVerseId(canonical);
          pickChapter(nextBook, parsed.chapter || nextChapter);
        }}
      />
    </section>
  );
}
