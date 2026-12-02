// FR-101 / FR-102 — Desktop 3-Column Passage Popover (replaces native <select> dropdowns):
// Top bar: Ctrl+K Quick-Jump input ("rom 8:28", "ps 119:105") + Recent chips + Translation pills.
// Col 1 (Books): OT/NT + Canon/A-Z + Grid/List + literary section chunking.
// Col 2 (Chapters): Long-book landmark ranges (Psalms 150, Isaiah 66) + 5-col number grid.
// Col 3 (Verses): "Read from v.1" + long-chapter ranges (Psalm 119) + Live Verse Peek + Open CTA.
import { useEffect, useMemo, useState } from 'react';

import {
  bookName,
  bookSection,
  buildNumberRanges,
  parsePassageQuery,
  type BookSection,
  type BookSummary,
  type ChapterVersePreview,
  type TranslationSummary,
} from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './shell/Icon';
import { useCoreStoreSelector } from './useCoreStore';

type SortOrder = 'canonical' | 'az';

export interface PassagePopoverProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly translations: readonly TranslationSummary[];
  readonly packId: string;
  readonly translationCode: string;
  readonly books: readonly BookSummary[];
  readonly bookNumber: number;
  readonly chapter: number;
  readonly onSelectTranslation: (t: TranslationSummary) => void;
  readonly onSelectChapter: (bookNumber: number, chapter: number) => void;
  readonly onSelectVerse: (bookNumber: number, chapter: number, canonicalVerseId: number) => void;
}

export function PassagePopover(props: PassagePopoverProps) {
  const { visible, onClose, translations, packId, translationCode, books, bookNumber, chapter } = props;
  const runtime = useCoreRuntime();
  const prefs = useCoreStoreSelector(runtime.stores.appearance, (state) => state.prefs);

  const [query, setQuery] = useState('');
  const [testament, setTestament] = useState<'OT' | 'NT'>('OT');
  const [sortOrder, setSortOrder] = useState<SortOrder>('canonical');
  const [chosenBookNumber, setChosenBookNumber] = useState<number>(bookNumber);
  const [chosenChapter, setChosenChapter] = useState<number>(chapter);
  const [chapterRangeIdx, setChapterRangeIdx] = useState(0);
  const [verseRangeIdx, setVerseRangeIdx] = useState(0);
  const [verses, setVerses] = useState<readonly ChapterVersePreview[]>([]);
  const [versesLoading, setVersesLoading] = useState(false);
  const [selectedVerse, setSelectedVerse] = useState<ChapterVersePreview | null>(null);

  // Sync initial selection whenever the popover opens.
  useEffect(() => {
    if (!visible) return;
    const currentBook = books.find((b) => b.bookNumber === bookNumber);
    setQuery('');
    setTestament(currentBook?.testament ?? 'OT');
    setChosenBookNumber(bookNumber);
    setChosenChapter(chapter);
    setChapterRangeIdx(Math.floor(Math.max(0, chapter - 1) / 30));
    setVerseRangeIdx(0);
  }, [visible, books, bookNumber, chapter]);

  // Escape closes the popover.
  useEffect(() => {
    if (!visible) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  const chosenBook = useMemo(
    () => books.find((b) => b.bookNumber === chosenBookNumber) ?? books[0] ?? null,
    [books, chosenBookNumber],
  );

  // Load verse previews for the active book + chapter.
  useEffect(() => {
    if (!visible || chosenBook === null || translationCode === '') return;
    let alive = true;
    setVersesLoading(true);
    setVerses([]);
    setSelectedVerse(null);
    void runtime.repositories.reader
      .listChapterVerses(packId, translationCode, chosenBook.bookNumber, chosenChapter)
      .then((rows) => {
        if (!alive) return;
        setVerses(rows);
        setSelectedVerse(rows[0] ?? null);
      })
      .catch(() => {
        if (!alive) return;
        setVerses([]);
      })
      .finally(() => {
        if (alive) setVersesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, chosenBook, chosenChapter, packId, translationCode, runtime]);

  const parsedJump = useMemo(() => parsePassageQuery(query, books), [query, books]);

  const filteredBooks = useMemo(() => {
    const inTestament = books.filter((b) => b.testament === testament);
    if (sortOrder === 'az') {
      return [...inTestament].sort((a, b) => a.name.localeCompare(b.name));
    }
    return inTestament;
  }, [books, testament, sortOrder]);

  const bookGroups = useMemo(() => {
    if (sortOrder === 'az') {
      return [{ title: testament === 'OT' ? 'Old Testament A–Z' : 'New Testament A–Z', books: filteredBooks }];
    }
    const groups: { title: BookSection; books: BookSummary[] }[] = [];
    for (const book of filteredBooks) {
      const section = bookSection(book.bookNumber);
      let group = groups.find((g) => g.title === section);
      if (group === undefined) {
        group = { title: section, books: [] };
        groups.push(group);
      }
      group.books.push(book);
    }
    return groups;
  }, [filteredBooks, sortOrder, testament]);

  const chapterRanges = useMemo(
    () => (chosenBook !== null && chosenBook.chapterCount > 40 ? buildNumberRanges(chosenBook.chapterCount, 30) : null),
    [chosenBook],
  );
  const visibleChapters = useMemo(() => {
    if (chosenBook === null) return [];
    const active = chapterRanges !== null ? chapterRanges[Math.min(chapterRangeIdx, chapterRanges.length - 1)] : undefined;
    const start = active?.start ?? 1;
    const end = active?.end ?? chosenBook.chapterCount;
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [chosenBook, chapterRanges, chapterRangeIdx]);

  const verseRanges = useMemo(
    () => (verses.length > 50 ? buildNumberRanges(verses.length, 40) : null),
    [verses.length],
  );
  const visibleVerses = useMemo(() => {
    if (verseRanges === null) return verses;
    const active = verseRanges[Math.min(verseRangeIdx, verseRanges.length - 1)];
    if (active === undefined) return verses;
    return verses.filter((v) => v.verse >= active.start && v.verse <= active.end);
  }, [verses, verseRanges, verseRangeIdx]);

  if (!visible) return null;

  const commitJump = () => {
    if (parsedJump === null) return;
    if (parsedJump.verse !== undefined) {
      const canonical = parsedJump.book.bookNumber * 1_000_000 + parsedJump.chapter * 1_000 + parsedJump.verse;
      props.onSelectVerse(parsedJump.book.bookNumber, parsedJump.chapter, canonical);
    } else {
      props.onSelectChapter(parsedJump.book.bookNumber, parsedJump.chapter);
    }
  };

  const commitSelected = () => {
    if (chosenBook === null) return;
    if (selectedVerse !== null && selectedVerse.verse > 1) {
      props.onSelectVerse(chosenBook.bookNumber, chosenChapter, selectedVerse.canonicalVerseId);
    } else {
      props.onSelectChapter(chosenBook.bookNumber, chosenChapter);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-lg backdrop-blur-sm"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Choose a passage"
      onClick={onClose}
    >
      <div
        className="flex h-[580px] w-full max-w-[920px] flex-col overflow-hidden rounded-lg border border-hairline-strong bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar: Quick Jump + Recent + Translation */}
        <div className="flex flex-col gap-sm border-b border-hairline px-lg py-md">
          <div className="flex items-center gap-sm">
            <div className="flex h-10 flex-1 items-center gap-sm rounded-pill border border-hairline-strong bg-canvas px-md">
              <Icon name="search" size={16} className="text-ink-secondary" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && parsedJump !== null) {
                    e.preventDefault();
                    commitJump();
                  }
                }}
                placeholder='Jump to passage… e.g. "rom 8:28", "ps 119:105", "1 jn 1:9"'
                aria-label="Quick jump passage reference"
                className="flex-1 bg-transparent font-ui text-uiSm text-ink-primary outline-none placeholder:text-ink-secondary"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear quick jump"
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  <Icon name="close" size={14} />
                </button>
              )}
            </div>
            {parsedJump !== null && (
              <button
                type="button"
                onClick={commitJump}
                className="h-10 shrink-0 rounded-pill bg-accent px-lg font-ui text-uiXs font-semibold text-ink-on-accent transition hover:opacity-90"
              >
                {`Jump to ${parsedJump.book.name} ${parsedJump.chapter}${parsedJump.verse !== undefined ? `:${parsedJump.verse}` : ''} →`}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close passage picker"
              className="flex h-9 w-9 items-center justify-center rounded-pill text-ink-secondary transition hover:bg-sunken hover:text-ink-primary"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-sm">
            <div className="flex flex-wrap items-center gap-xs">
              {prefs.recentPassages.length > 0 && (
                <span className="font-ui text-uiXs text-ink-secondary">Recent:</span>
              )}
              {prefs.recentPassages.map((recent) => {
                const label = `${bookName(recent.bookNumber)} ${recent.chapter}${recent.verse !== undefined ? `:${recent.verse}` : ''}`;
                return (
                  <button
                    key={`${recent.bookNumber}:${recent.chapter}:${recent.verse ?? 0}`}
                    type="button"
                    onClick={() => {
                      if (recent.verse !== undefined) {
                        const canonical = recent.bookNumber * 1_000_000 + recent.chapter * 1_000 + recent.verse;
                        props.onSelectVerse(recent.bookNumber, recent.chapter, canonical);
                      } else {
                        props.onSelectChapter(recent.bookNumber, recent.chapter);
                      }
                    }}
                    className="rounded-pill border border-hairline bg-elevated px-sm py-[2px] font-ui text-uiXs text-ink-primary transition hover:border-accent"
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {translations.length > 0 && (
              <div className="flex items-center gap-xxs">
                {translations.map((t) => {
                  const active = t.packId === packId && t.translationCode === translationCode;
                  return (
                    <button
                      key={`${t.packId}:${t.translationCode}`}
                      type="button"
                      onClick={() => props.onSelectTranslation(t)}
                      aria-pressed={active}
                      title={t.name}
                      className={`rounded-pill border px-sm py-[2px] font-ui text-uiXs font-semibold transition ${
                        active
                          ? 'border-accent bg-accent text-ink-on-accent'
                          : 'border-hairline bg-elevated text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {t.translationCode}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 3-Column Master-Detail Body */}
        {books.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-xl">
            <p className="font-ui text-uiSm text-ink-secondary">Install a Bible from the Library to browse books.</p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-[295px_260px_1fr] divide-x divide-hairline">
            {/* Column 1: Books */}
            <div className="flex min-h-0 flex-col">
              <div className="flex items-center justify-between gap-xs border-b border-hairline px-md py-sm">
                <div className="flex rounded-pill bg-sunken p-[2px]" role="tablist">
                  {(
                    [
                      ['OT', 'OT'],
                      ['NT', 'NT'],
                    ] as const
                  ).map(([val, lbl]) => {
                    const active = testament === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTestament(val)}
                        className={`rounded-pill px-md py-xxs font-ui text-uiXs transition ${
                          active ? 'bg-surface font-semibold text-ink-primary shadow-sm' : 'text-ink-secondary'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-xxs">
                  <button
                    type="button"
                    onClick={() => setSortOrder((s) => (s === 'canonical' ? 'az' : 'canonical'))}
                    className="rounded-pill border border-hairline bg-sunken px-sm py-xxs font-ui text-[11px] text-ink-secondary hover:text-ink-primary"
                  >
                    {sortOrder === 'canonical' ? 'Canon' : 'A–Z'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runtime.stores.appearance
                        .getState()
                        .update({ bookPickerStyle: prefs.bookPickerStyle === 'grid' ? 'list' : 'grid' })
                    }
                    className="rounded-pill border border-hairline bg-sunken px-sm py-xxs font-ui text-[11px] text-ink-secondary hover:text-ink-primary"
                  >
                    {prefs.bookPickerStyle === 'grid' ? 'Grid' : 'List'}
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-md overflow-y-auto p-md">
                {bookGroups.map((group) => (
                  <div key={group.title} className="space-y-xs">
                    <div className="flex items-center justify-between px-xxs font-ui text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
                      <span>{group.title}</span>
                      <span>{group.books.length}</span>
                    </div>
                    {prefs.bookPickerStyle === 'list' ? (
                      <div className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-canvas">
                        {group.books.map((book) => {
                          const active = book.bookNumber === chosenBook?.bookNumber;
                          return (
                            <button
                              key={book.bookNumber}
                              type="button"
                              onClick={() => {
                                setChosenBookNumber(book.bookNumber);
                                setChosenChapter(1);
                                setChapterRangeIdx(0);
                                setVerseRangeIdx(0);
                              }}
                              className={`flex w-full items-center justify-between px-md py-xs text-left font-ui text-uiXs transition ${
                                active ? 'bg-accent-wash font-semibold text-accent-on-wash' : 'text-ink-primary hover:bg-sunken'
                              }`}
                            >
                              <span className="truncate">{book.name}</span>
                              <span className="shrink-0 opacity-75">{`${book.chapterCount} ch`}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-xxs">
                        {group.books.map((book) => {
                          const active = book.bookNumber === chosenBook?.bookNumber;
                          return (
                            <button
                              key={book.bookNumber}
                              type="button"
                              onClick={() => {
                                setChosenBookNumber(book.bookNumber);
                                setChosenChapter(1);
                                setChapterRangeIdx(0);
                                setVerseRangeIdx(0);
                              }}
                              className={`flex min-h-[42px] flex-col justify-between rounded-sm border px-xs py-[4px] text-left transition ${
                                active
                                  ? 'border-accent bg-accent text-ink-on-accent'
                                  : 'border-hairline bg-canvas text-ink-primary hover:border-hairline-strong'
                              }`}
                            >
                              <span className="truncate font-ui text-[11.5px] font-medium leading-tight">{book.name}</span>
                              <span className="font-ui text-[10px] opacity-75">{`${book.chapterCount} ch`}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Column 2: Chapters */}
            <div className="flex min-h-0 flex-col">
              <div className="space-y-xs border-b border-hairline px-md py-sm">
                <div className="flex items-baseline justify-between">
                  <span className="font-ui text-uiSm font-semibold text-ink-primary">{chosenBook?.name ?? ''}</span>
                  <span className="font-ui text-uiXs text-ink-secondary">{`${chosenBook?.chapterCount ?? 0} ch`}</span>
                </div>
                {chapterRanges !== null && (
                  <div className="flex flex-wrap gap-xxs">
                    {chapterRanges.map((range, idx) => {
                      const active = idx === Math.min(chapterRangeIdx, chapterRanges.length - 1);
                      return (
                        <button
                          key={range.label}
                          type="button"
                          onClick={() => setChapterRangeIdx(idx)}
                          className={`rounded-pill border px-sm py-[2px] font-ui text-[11px] transition ${
                            active
                              ? 'border-accent bg-accent text-ink-on-accent font-semibold'
                              : 'border-hairline bg-sunken text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {range.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-md">
                <div className="grid grid-cols-5 gap-xxs">
                  {visibleChapters.map((n) => {
                    const active = n === chosenChapter;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setChosenChapter(n);
                          setVerseRangeIdx(0);
                        }}
                        className={`h-10 rounded-md border font-ui text-uiXs font-medium tabular-nums transition ${
                          active
                            ? 'border-accent bg-accent text-ink-on-accent font-semibold'
                            : 'border-hairline bg-canvas text-ink-primary hover:border-hairline-strong'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Column 3: Verses + Live Peek */}
            <div className="flex min-h-0 flex-col">
              <div className="space-y-xs border-b border-hairline px-md py-sm">
                <div className="flex items-center justify-between">
                  <span className="font-ui text-uiSm font-semibold text-ink-primary">
                    {`Chapter ${chosenChapter} · ${verses.length} v`}
                  </span>
                  {chosenBook !== null && (
                    <button
                      type="button"
                      onClick={() => props.onSelectChapter(chosenBook.bookNumber, chosenChapter)}
                      className="font-ui text-uiXs font-semibold text-accent hover:underline"
                    >
                      Read from v.1
                    </button>
                  )}
                </div>
                {verseRanges !== null && (
                  <div className="flex flex-wrap gap-xxs">
                    {verseRanges.map((range, idx) => {
                      const active = idx === Math.min(verseRangeIdx, verseRanges.length - 1);
                      return (
                        <button
                          key={range.label}
                          type="button"
                          onClick={() => setVerseRangeIdx(idx)}
                          className={`rounded-pill border px-sm py-[2px] font-ui text-[11px] transition ${
                            active
                              ? 'border-accent bg-accent text-ink-on-accent font-semibold'
                              : 'border-hairline bg-sunken text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {range.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-md">
                {versesLoading ? (
                  <p className="font-ui text-uiXs text-ink-secondary">Loading verses…</p>
                ) : (
                  <div className="grid grid-cols-5 gap-xxs">
                    {visibleVerses.map((v) => {
                      const active = selectedVerse?.verse === v.verse;
                      return (
                        <button
                          key={v.canonicalVerseId}
                          type="button"
                          onClick={() => setSelectedVerse(v)}
                          onDoubleClick={() => {
                            if (chosenBook !== null) {
                              props.onSelectVerse(chosenBook.bookNumber, chosenChapter, v.canonicalVerseId);
                            }
                          }}
                          className={`h-10 rounded-md border font-ui text-uiXs font-medium tabular-nums transition ${
                            active
                              ? 'border-accent bg-accent text-ink-on-accent font-semibold'
                              : 'border-hairline bg-canvas text-ink-primary hover:border-hairline-strong'
                          }`}
                        >
                          {v.verse}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-sm border-t border-hairline bg-sunken p-md">
                {selectedVerse !== null && (
                  <p className="line-clamp-2 font-scripture text-uiXs leading-relaxed text-ink-primary">
                    {`${selectedVerse.verse}. ${selectedVerse.plainText}`}
                  </p>
                )}
                <button
                  type="button"
                  disabled={chosenBook === null}
                  onClick={commitSelected}
                  className="w-full rounded-pill bg-accent py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90 disabled:opacity-40"
                >
                  {chosenBook !== null
                    ? `Open ${chosenBook.name} ${chosenChapter}${selectedVerse !== null ? `:${selectedVerse.verse}` : ''}`
                    : 'Open passage'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
