// FR-502 — Collections, desktop (D1 §4.7): the passages gathered in the open book ("Promises in
// Romans") and the named collections (the Beatitudes, the "I AM" sayings …). Each opens as a list
// with a filter; choosing a passage opens the reader at that verse. Data comes from the core stores.
import { useEffect, useMemo, useState } from 'react';

import { bookName, filterPassages, PASSAGE_FILTER_MIN, SIGNAL_CATEGORY_ORDER, type PassageListKind } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { MyMarksView } from './MyMarksView';
import { LABEL, SECONDARY } from './promiseStyles';
import { Icon } from './shell/Icon';
import { PersonalSign } from './study/PersonalMarks';
import { SIGNAL_LABELS, SignalSign } from './study/SignalSign';
import { useCoreStore } from './useCoreStore';

/** Long passages are shown in part; the reference always names the whole range. */
const PREVIEW_CHARS = 320;

const ROW =
  'flex w-full items-center gap-md rounded-lg border border-hairline bg-surface px-lg py-md text-left transition hover:bg-sunken';

/** A gathered list, or the reader's own marks (FR-506). */
export type OpenCollection = PassageListKind | { readonly kind: 'mine' };

export interface CollectionsViewProps {
  /** The open list, or `null` for the overview. */
  readonly list: OpenCollection | null;
  readonly onOpenList: (list: OpenCollection | null) => void;
  /** A passage was chosen; the reader store already has its verse. */
  readonly onRead: () => void;
}

export function CollectionsView({ list, onOpenList, onRead }: CollectionsViewProps) {
  if (list?.kind === 'mine') return <MyMarksView onBack={() => onOpenList(null)} onRead={onRead} />;
  return list === null ? <Overview onOpenList={onOpenList} /> : <PassageList key={JSON.stringify(list)} list={list} onBack={() => onOpenList(null)} onRead={onRead} />;
}

function Overview({ onOpenList }: { onOpenList: (list: OpenCollection) => void }) {
  const { stores } = useCoreRuntime();
  const { status, available, collections, bookNumber, bookCounts, error } = useCoreStore(stores.passages);
  const { location } = useCoreStore(stores.reader);
  const { marks } = useCoreStore(stores.personalSignals);
  const openBook = location?.bookNumber;

  useEffect(() => {
    void stores.passages.getState().loadOverview(openBook);
    void stores.personalSignals.getState().load();
  }, [stores, openBook]);

  const categories = bookCounts === null ? [] : SIGNAL_CATEGORY_ORDER.filter((category) => bookCounts[category] > 0);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-lg pb-xxl">
        <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">Collections</h1>
        <button type="button" onClick={() => onOpenList({ kind: 'mine' })} className={ROW}>
          <PersonalSign category="CUSTOM" size={22} />
          <span className="flex-1 font-display text-[22px] font-semibold leading-tight text-ink-primary">Your marks</span>
          <span className="font-ui text-uiSm text-ink-secondary">{marks.length}</span>
        </button>
        {error !== null && (
          <p role="alert" className="font-ui text-uiSm text-ink-primary">
            {error.userMessage}
          </p>
        )}
        {status === 'ready' && !available && (
          <p className="font-scripture text-uiMd italic text-ink-secondary">
            Download the Scripture Signals pack from Library to see the passages gathered here.
          </p>
        )}
        {bookNumber !== null && categories.length > 0 && bookCounts !== null && (
          <section className="flex flex-col gap-sm" aria-label={`In ${bookName(bookNumber)}`}>
            <h2 className={`${LABEL} text-ink-secondary`}>{`In ${bookName(bookNumber)}`}</h2>
            {categories.map((category) => (
              <button key={category} type="button" onClick={() => onOpenList({ kind: 'book', bookNumber, category })} className={ROW}>
                <SignalSign category={category} size={20} />
                <span className="flex-1 font-display text-[22px] font-semibold leading-tight text-ink-primary">{SIGNAL_LABELS[category].many}</span>
                <span className="font-ui text-uiSm text-ink-secondary">{bookCounts[category]}</span>
              </button>
            ))}
          </section>
        )}
        {collections.length > 0 && (
          <section className="flex flex-col gap-sm" aria-label="Across the Bible">
            <h2 className={`${LABEL} text-ink-secondary`}>Across the Bible</h2>
            {collections.map((collection) => (
              <button
                key={collection.collectionId}
                type="button"
                onClick={() => onOpenList({ kind: 'collection', collectionId: collection.collectionId })}
                className={ROW}
              >
                <span className="flex-1 font-display text-[22px] font-semibold leading-tight text-ink-primary">{collection.title}</span>
                <span className="font-ui text-uiSm text-ink-secondary">{passages(collection.itemCount)}</span>
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function PassageList({ list, onBack, onRead }: { list: PassageListKind; onBack: () => void; onRead: () => void }) {
  const { stores } = useCoreRuntime();
  const { open, error } = useCoreStore(stores.passages);
  const { location, translations } = useCoreStore(stores.reader);
  const [query, setQuery] = useState('');

  // The words come from the translation the reader has open, else the first one installed.
  const packId = location?.packId ?? translations[0]?.packId;
  const translationCode = location?.translationCode ?? translations[0]?.translationCode;

  useEffect(() => {
    if (stores.reader.getState().translations.length === 0) void stores.reader.getState().loadTranslations();
  }, [stores]);

  useEffect(() => {
    void stores.passages
      .getState()
      .openList(list, packId === undefined || translationCode === undefined ? undefined : { packId, translationCode });
    return () => stores.passages.getState().closeList();
  }, [stores, list, packId, translationCode]);

  const entries = useMemo(() => filterPassages(open?.entries ?? [], query), [open, query]);

  const read = (verseId: number) => {
    if (packId === undefined || translationCode === undefined) return;
    void stores.reader.getState().openVerse({ packId, translationCode }, verseId);
    onRead();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-lg pb-xxl">
        <button type="button" onClick={onBack} className={`${SECONDARY} flex items-center gap-xs self-start`}>
          <Icon name="back" size={16} />
          Collections
        </button>
        {error !== null && (
          <p role="alert" className="font-ui text-uiSm text-ink-primary">
            {error.userMessage}
          </p>
        )}
        {open === null && error === null && <p className="font-ui text-uiSm text-ink-secondary">Loading…</p>}
        {open !== null && (
          <>
            <header className="flex flex-col gap-xs">
              <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">{open.title}</h1>
              <p className="font-ui text-uiSm text-ink-secondary" aria-live="polite">
                {query.trim() === '' ? passages(open.entries.length) : `${entries.length} of ${passages(open.entries.length)}`}
              </p>
            </header>
            {open.entries.length > PASSAGE_FILTER_MIN && (
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a word or reference"
                aria-label="Find in this list"
                className="h-11 rounded-pill border border-hairline bg-surface px-lg font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
              />
            )}
            {entries.length === 0 && <p className="font-scripture text-uiMd italic text-ink-secondary">No passage here has those words.</p>}
            <ul className="flex flex-col gap-sm">
              {entries.map((entry) => (
                <li key={entry.key}>
                  <button
                    type="button"
                    disabled={packId === undefined}
                    onClick={() => read(entry.startVerseId)}
                    aria-label={`Read ${entry.passageReference}`}
                    className={`${ROW} flex-col !items-start !gap-xxs`}
                  >
                    <span className="font-ui text-uiXs font-semibold text-ink-secondary">{entry.passageReference}</span>
                    {entry.heading !== null && <span className="font-ui text-uiSm font-medium text-ink-primary">{entry.heading}</span>}
                    {typeof entry.text === 'string' && (
                      <span className="font-scripture text-uiMd leading-relaxed text-ink-primary">
                        {entry.text.length > PREVIEW_CHARS ? `${entry.text.slice(0, PREVIEW_CHARS).trimEnd()}…` : entry.text}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {open.credits.map((credit) => (
              <p key={credit} className="text-center font-ui text-[12px] leading-snug text-ink-secondary">
                {credit}
              </p>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function passages(count: number): string {
  return count === 1 ? '1 passage' : `${count} passages`;
}
