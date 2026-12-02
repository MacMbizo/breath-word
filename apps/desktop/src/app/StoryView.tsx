// FR-508 — Unfolding Story, desktop (D1 §4.8): an era timeline, and the era's passages in the order they
// happened, with psalms standing in the moment their own titles name. Order, dates and places come from
// the pack; choosing a verse opens the reader on that same verse.
import { useEffect, useRef } from 'react';

import { storyDateLine, type StoryPassage } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { LABEL, PRIMARY, SECONDARY } from './promiseStyles';
import { Icon } from './shell/Icon';
import { useCoreStore } from './useCoreStore';

export interface StoryViewProps {
  /** A verse was chosen; the reader store already has it. */
  readonly onRead: () => void;
  readonly onOpenLibrary: () => void;
}

export function StoryView({ onRead, onOpenLibrary }: StoryViewProps) {
  const { stores } = useCoreRuntime();
  const { status, available, eras, eraId, passages, focusItemId, error } = useCoreStore(stores.story);
  const { location, translations } = useCoreStore(stores.reader);
  const scroller = useRef<HTMLDivElement>(null);

  const packId = location?.packId ?? translations[0]?.packId;
  const translationCode = location?.translationCode ?? translations[0]?.translationCode;
  const bookNumber = location?.bookNumber;
  const chapter = location?.chapter;
  const text = packId === undefined || translationCode === undefined ? undefined : { packId, translationCode };

  useEffect(() => {
    if (stores.reader.getState().translations.length === 0) void stores.reader.getState().loadTranslations();
  }, [stores]);

  useEffect(() => {
    void stores.story
      .getState()
      .enter(
        bookNumber === undefined || chapter === undefined ? undefined : { bookNumber, chapter },
        packId === undefined || translationCode === undefined ? undefined : { packId, translationCode },
      );
  }, [stores, packId, translationCode, bookNumber, chapter]);

  // Bring the passage the reader came from into view, once every passage above it has its words.
  const settled = passages.length > 0 && passages.every((passage) => passage.verses !== undefined);
  useEffect(() => {
    if (!settled || focusItemId === null) return;
    document.getElementById(`story-${focusItemId}`)?.scrollIntoView({ block: 'start' });
    stores.story.getState().clearFocus();
  }, [settled, focusItemId, stores]);

  const openEra = (id: string) => {
    scroller.current?.scrollTo({ top: 0 });
    void stores.story.getState().openEra(id, text);
  };

  const read = (verseId: number) => {
    if (text === undefined) return;
    void stores.reader.getState().openVerse(text, verseId);
    onRead();
  };

  const eraIndex = eras.findIndex((e) => e.eraId === eraId);
  const era = eras[eraIndex];
  const next = eraIndex < 0 ? undefined : eras[eraIndex + 1];

  return (
    <div className="mx-auto flex h-full max-w-[860px] flex-col gap-md">
      {error !== null && (
        <p role="alert" className="font-ui text-uiSm text-ink-primary">
          {error.userMessage}
        </p>
      )}
      {status === 'ready' && !available && error === null && (
        <div className="flex flex-col items-start gap-md">
          <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">Unfolding Story</h1>
          <p className="font-scripture text-uiMd italic text-ink-secondary">
            Download or update the Passage Guide & Factbook pack from Library to read the Bible in the order it happened.
          </p>
          <button type="button" onClick={onOpenLibrary} className={SECONDARY}>
            Open Library
          </button>
        </div>
      )}
      {eras.length > 0 && (
        <nav aria-label="Eras" className="relative shrink-0 px-sm pt-sm">
          <span aria-hidden="true" className="absolute inset-x-xl top-[19px] h-px bg-hairline" />
          <ol className="relative flex justify-between">
            {eras.map((e) => {
              const active = e.eraId === eraId;
              return (
                <li key={e.eraId}>
                  <button
                    type="button"
                    onClick={() => openEra(e.eraId)}
                    aria-current={active ? 'step' : undefined}
                    title={e.title}
                    className="flex min-h-[44px] flex-col items-center gap-xs px-xs"
                  >
                    <span
                      className={`mt-[5px] h-3 w-3 rounded-pill border ${active ? 'border-accent bg-accent' : 'border-ink-secondary bg-canvas'}`}
                    />
                    <span className={`font-ui text-uiXs ${active ? 'font-semibold text-accent' : 'text-ink-secondary'}`}>{e.shortTitle}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
      {era !== undefined && (
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[700px] flex-col gap-xxl pb-xxl pt-md">
            <header className="flex flex-col gap-xs">
              {era.years !== null && <p className={`${LABEL} text-ink-secondary`}>{era.years}</p>}
              <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">{era.title}</h1>
            </header>
            {passages.map((passage) => (
              <Passage key={passage.itemId} passage={passage} onRead={read} />
            ))}
            {next !== undefined && (
              <button type="button" onClick={() => openEra(next.eraId)} className={`${PRIMARY} self-center`}>
                {`Go on to ${next.title}`}
              </button>
            )}
            <p className="text-center font-ui text-[12px] leading-snug text-ink-secondary">
              Dates and places from Theographic Bible Metadata (CC BY-SA 4.0). It follows a traditional chronology; every date is
              approximate, and others date many events differently.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function Passage({ passage, onRead }: { passage: StoryPassage; onRead: (verseId: number) => void }) {
  const psalm = passage.kind === 'PSALM';
  const verses = passage.verses ?? [];
  return (
    <section
      id={`story-${passage.itemId}`}
      aria-label={`${passage.passageReference}, ${passage.title}`}
      className={`flex scroll-mt-md flex-col gap-sm ${psalm ? 'border-l-2 border-accent pl-lg' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-x-md gap-y-xxs font-ui text-uiXs text-ink-secondary">
        <span className="font-semibold">{passage.passageReference}</span>
        {passage.place !== null && (
          <span className="inline-flex items-center gap-xxs text-accent">
            <Icon name="place" size={14} />
            {passage.place.name}
          </span>
        )}
        {passage.years !== null && <span>{storyDateLine(passage.years, passage.dateBasis)}</span>}
      </div>
      <h2 className="font-display text-[27px] font-semibold leading-tight text-ink-primary">{passage.title}</h2>
      {passage.placedBy !== null && <p className="font-scripture text-uiSm italic text-ink-secondary">{`Its title: “${passage.placedBy}”`}</p>}
      {passage.note !== null && <p className="font-ui text-uiXs leading-relaxed text-ink-secondary">{passage.note}</p>}
      {passage.verses === undefined && <p className="font-ui text-uiSm text-ink-secondary">Loading…</p>}
      {verses.length > 0 && (
        <div className={`font-scripture text-[19px] leading-[1.75] text-ink-primary ${psalm ? 'flex flex-col gap-xs' : ''}`}>
          {verses.map((verse, index) => (
            <span key={verse.canonicalVerseId} className={psalm ? 'block' : undefined}>
              <button
                type="button"
                onClick={() => onRead(verse.canonicalVerseId)}
                aria-label={`Open chapter ${verse.chapter} verse ${verse.verse} in the reader`}
                className="mr-xxs rounded-sm px-[2px] align-super font-ui text-[11px] text-ink-secondary hover:bg-sunken hover:text-accent"
              >
                {index > 0 && verse.verse === 1 ? `${verse.chapter}:1` : verse.verse}
              </button>
              {`${verse.text} `}
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-sm">
        <button type="button" onClick={() => onRead(passage.nextVerseId ?? passage.startVerseId)} className={SECONDARY}>
          {passage.nextVerseId !== null ? `Read on in ${passage.passageReference}` : 'Open in the reader'}
        </button>
        {passage.parallels.length > 0 && <span className="font-ui text-uiXs text-ink-secondary">Also in</span>}
        {passage.parallels.map((parallel) => (
          <button
            key={parallel.startVerseId}
            type="button"
            onClick={() => onRead(parallel.startVerseId)}
            className="min-h-[40px] font-ui text-uiXs font-semibold text-accent hover:underline"
          >
            {parallel.passageReference}
          </button>
        ))}
      </div>
    </section>
  );
}
