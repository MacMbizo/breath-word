// FR-507 — the Truth Chain beside the reading page (D1 §4.8): the open passage with its condition and
// promise, then a thread of linked passages, each naming the list it comes from. The page follows along:
// choosing a link opens it in the reader, and Back returns both.
import { useEffect, useRef, useState } from 'react';

import { CHAIN_FIRST_LINKS, personalMarkName, type ChainStop, type PersonalSignal, type PrayerSignal, type PromiseTextSource } from '@breath-and-word/core';

import { useCoreRuntime } from '../CoreRuntime';
import { LABEL, PRIMARY, SECONDARY } from '../promiseStyles';
import { Icon } from '../shell/Icon';
import { useCoreStore } from '../useCoreStore';

import { PersonalSign } from './PersonalMarks';
import { SIGNAL_LABELS, SignalSign, signalColor } from './SignalSign';

export interface TruthChainPanelProps {
  readonly source: PromiseTextSource;
  /** Bring a verse into view in the reader. */
  readonly onOpenVerse: (verseId: number) => void;
  readonly onPray: (reference: string, text: string, signal: PrayerSignal | undefined) => void;
}

const overlaps = (mark: PersonalSignal, stop: ChainStop): boolean => mark.startVerseId <= stop.endVerseId && mark.endVerseId >= stop.startVerseId;

export function TruthChainPanel({ source, onOpenVerse, onPray }: TruthChainPanelProps) {
  const { stores } = useCoreRuntime();
  const { trail, chain, error } = useCoreStore(stores.truthChain);
  const { marks } = useCoreStore(stores.personalSignals);
  const [all, setAll] = useState(false);
  const top = useRef<HTMLElement>(null);
  const stop = trail[trail.length - 1];
  const previous = trail[trail.length - 2];
  const { packId, translationCode } = source;

  useEffect(() => {
    setAll(false);
    top.current?.scrollTo({ top: 0 });
  }, [trail]);
  const shownIn = useRef(`${packId}|${translationCode}`);
  useEffect(() => {
    const now = `${packId}|${translationCode}`;
    if (shownIn.current === now) return;
    shownIn.current = now;
    void stores.truthChain.getState().reload({ packId, translationCode });
  }, [stores, packId, translationCode]);

  if (stop === undefined) return null;
  const own = marks.filter((mark) => overlaps(mark, stop));
  const links = chain === null ? [] : all ? chain.links : chain.links.slice(0, CHAIN_FIRST_LINKS);

  return (
    <aside ref={top} className="flex w-full flex-col gap-md overflow-y-auto rounded-lg border border-hairline bg-surface p-xl shadow-sm" aria-label={`Truth Chain, ${stop.passageReference}`}>
      <div className="flex items-center gap-sm">
        <span className={`${LABEL} flex-1 text-accent`}>Truth Chain</span>
        <button
          type="button"
          onClick={() => stores.truthChain.getState().close()}
          className="flex h-8 w-8 items-center justify-center rounded-pill text-ink-secondary hover:bg-sunken"
          aria-label="Close"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      {previous !== undefined && (
        <button
          type="button"
          onClick={() => {
            void stores.truthChain.getState().back(source);
            onOpenVerse(previous.startVerseId);
          }}
          className={`${SECONDARY} flex items-center gap-xs self-start`}
        >
          <Icon name="back" size={16} />
          {`Back to ${previous.passageReference}`}
        </button>
      )}

      <div className="flex items-center gap-sm">
        <h3 className="flex-1 font-display text-[26px] font-semibold leading-tight text-ink-primary">{stop.passageReference}</h3>
        {chain?.categories.map((category) => (
          <span key={category} className="flex items-center gap-xxs font-ui text-[12px]" style={{ color: signalColor(category) }}>
            <SignalSign category={category} size={16} />
            {SIGNAL_LABELS[category].one}
          </span>
        ))}
      </div>
      {error !== null && (
        <p role="alert" className="font-ui text-uiSm text-ink-primary">
          {error.userMessage}
        </p>
      )}

      {chain !== null && (
        <>
          {chain.parts.length > 0 ? (
            chain.parts.map((part, i) => (
              <div key={i} className="grid grid-cols-[88px_1fr] gap-md">
                <div className="flex flex-col gap-[2px] pt-[3px]">
                  <span className="font-scripture text-uiSm font-semibold" style={{ color: signalColor(part.party === 'GOD' ? 'PROMISE' : 'COMMAND') }}>
                    {part.label}
                  </span>
                  {part.roleLabel !== '' && <span className="font-ui text-[12px] text-ink-secondary">{part.roleLabel}</span>}
                </div>
                <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{part.text}</p>
              </div>
            ))
          ) : (
            <p className="line-clamp-[10] font-scripture text-uiMd leading-relaxed text-ink-primary">
              {chain.text ?? 'This translation does not have these words.'}
            </p>
          )}
          {chain.credit !== null && <p className="font-ui text-[12px] leading-snug text-ink-secondary">{chain.credit}</p>}
          {own.map((mark) => (
            <div key={mark.id} className="flex items-start gap-sm rounded-md bg-sunken px-md py-sm font-ui text-uiSm text-ink-primary">
              <PersonalSign category={mark.category} size={22} />
              <span className="flex min-w-0 flex-col gap-[2px]">
                <span className="font-semibold">{personalMarkName(mark)}</span>
                {mark.note !== null && <span className="whitespace-pre-wrap break-words leading-snug">{mark.note}</span>}
              </span>
            </div>
          ))}
          {chain.text !== null && (
            <button type="button" onClick={() => onPray(chain.passageReference, chain.text ?? '', chain.prayerSignal)} className={PRIMARY}>
              {chain.prayerSignal?.category === 'PROMISE' ? 'Pray this promise' : 'Pray this'}
            </button>
          )}

          <span className={`${LABEL} mt-sm text-ink-secondary`}>Linked passages</span>
          {!chain.linksAvailable && (
            <p className="font-ui text-uiSm text-ink-secondary">Download the Passage Guide &amp; Factbook pack from Library to see linked passages.</p>
          )}
          {chain.linksAvailable && chain.links.length === 0 && <p className="font-ui text-uiSm text-ink-secondary">No passages are linked to this one.</p>}
          {links.length > 0 && (
            <ul className="ml-[6px] flex flex-col gap-sm border-l border-accent pl-lg">
              {links.map((link) => (
                <li key={`${link.startVerseId}-${link.endVerseId}`} className="relative">
                  <span aria-hidden="true" className="absolute -left-[22px] top-[18px] h-[11px] w-[11px] rounded-pill border-2 border-accent bg-surface" />
                  <button
                    type="button"
                    onClick={() => {
                      void stores.truthChain.getState().follow(link, source);
                      onOpenVerse(link.startVerseId);
                    }}
                    className="flex w-full flex-col gap-xxs rounded-md border border-hairline px-md py-sm text-left transition hover:bg-sunken"
                  >
                    <span className="flex w-full items-center gap-xs font-ui text-uiSm font-semibold text-ink-primary">
                      <span className="flex-1">{link.passageReference}</span>
                      {link.categories.map((category) => (
                        <span key={category} role="img" aria-label={SIGNAL_LABELS[category].one} title={SIGNAL_LABELS[category].one}>
                          <SignalSign category={category} size={16} />
                        </span>
                      ))}
                    </span>
                    {link.text !== null && <span className="line-clamp-3 font-scripture text-uiSm leading-relaxed text-ink-primary">{link.text}</span>}
                    <span className="font-ui text-[12px] text-ink-secondary">{link.sourceName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!all && chain.links.length > CHAIN_FIRST_LINKS && (
            <button type="button" onClick={() => setAll(true)} className="min-h-[36px] self-center rounded-pill px-lg font-ui text-uiSm font-semibold text-accent transition hover:bg-sunken">
              {`Show ${chain.links.length - CHAIN_FIRST_LINKS} more`}
            </button>
          )}
        </>
      )}
    </aside>
  );
}
