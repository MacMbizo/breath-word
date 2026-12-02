// FR-501 / FR-504 — the Scripture Signals card in the reader's right-hand column (D1 §4.8 desktop
// layout): heading, the verse, an opening prayer, "Pray this promise", and the source credit on
// every card. A split verse shows the "Relevance" layout (D1 §4.7, owner decisions 2026-11-29):
// IT SAYS — each part under its party ("You", "His people"… and always "God") with a role word and
// the specific asks and acts; THEN — who spoke, through whom, to whom; FOR ME — the approved reading.
import { useEffect, useState, type ReactNode } from 'react';

import {
  SIGNAL_READING_NOTE,
  prayerSignalFromCard,
  withoutPilcrow,
  withPrayerFocus,
  signalPartsView,
  type PrayerSignal,
  type SignalCard as SignalCardData,
} from '@breath-and-word/core';

import { Icon } from '../shell/Icon';

import { OpeningPrayer } from './OpeningPrayer';
import { SIGNAL_LABELS, SignalSign, signalColor } from './SignalSign';

export interface SignalCardProps {
  readonly cards: readonly SignalCardData[];
  readonly passageText: (startVerseId: number, endVerseId: number) => string;
  readonly translationCode: string;
  readonly onPray: (reference: string, text: string, signal: PrayerSignal) => void;
  readonly onKeep: () => void;
  /** FR-507 — open the Truth Chain on this passage. */
  readonly onLinks: (startVerseId: number, endVerseId: number) => void;
  readonly onClose: () => void;
  /** FR-506 — the reader's own marks on this verse, kept apart below the source credit. */
  readonly mine?: ReactNode;
}

const PREVIEW_CHARS = 600;
/** How far a promise reaches, as the "For me" box names it. */
const REACH_LABELS = { DIRECT: 'Spoken to you', SHARED: 'His people then and now', TRUTH: 'A truth about God' } as const;
const LABEL = 'font-ui text-[11px] font-semibold uppercase tracking-[0.08em]';

export function SignalCard({ cards, passageText, translationCode, onPray, onKeep, onLinks, onClose, mine }: SignalCardProps) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [cards]);
  /** What the reader brings to the opening prayer; each card starts afresh. */
  const [focus, setFocus] = useState('');
  useEffect(() => setFocus(''), [cards, index]);
  const card = cards[Math.min(index, cards.length - 1)];
  if (card === undefined) return null;

  const full = passageText(card.startVerseId, card.endVerseId);
  const words = withoutPilcrow(full);
  const text = words.length > PREVIEW_CHARS ? `${words.slice(0, PREVIEW_CHARS).trimEnd()}…` : words;
  // Parts are offsets into the whole verse, so they are cut from the full text, never the preview.
  const parts = card.category === 'PROMISE' ? signalPartsView(card, full, translationCode) : [];
  const signal: PrayerSignal = withPrayerFocus(prayerSignalFromCard(card, full, translationCode), focus);
  const heading = card.headingPath[card.headingPath.length - 1] ?? card.headingTitle;
  const label = SIGNAL_LABELS[card.category].one;

  return (
    <aside className="flex w-full flex-col gap-md overflow-y-auto rounded-lg border border-hairline bg-surface p-xl shadow-sm" aria-label={`${label}, ${card.passageReference}`}>
      <div className="flex items-center gap-sm">
        <SignalSign category={card.category} />
        <span className={`${LABEL} flex-1`} style={{ color: signalColor(card.category) }}>
          {label}
        </span>
        <span className="font-ui text-uiXs font-semibold text-ink-secondary">{card.passageReference}</span>
        <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-pill text-ink-secondary hover:bg-sunken" aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </div>

      {cards.length > 1 && (
        <div className="flex flex-wrap gap-xs" role="tablist" aria-label="Signals on this verse">
          {cards.map((c, i) => (
            <button
              key={c.signalId}
              type="button"
              role="tab"
              aria-selected={i === index}
              onClick={() => setIndex(i)}
              className={`flex items-center gap-xxs rounded-pill border px-md py-xxs font-ui text-uiXs transition ${
                i === index ? 'border-ink-secondary bg-elevated text-ink-primary' : 'border-hairline text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <SignalSign category={c.category} size={14} />
              {c.headingPath[c.headingPath.length - 1] ?? SIGNAL_LABELS[c.category].one}
            </button>
          ))}
        </div>
      )}

      {heading !== null && heading !== undefined && <h3 className="font-display text-[26px] font-semibold leading-tight text-ink-primary">{heading}</h3>}

      {parts.length > 0 ? (
        <div className="flex flex-col gap-sm">
          <span className={`${LABEL} text-ink-secondary`}>It says</span>
          {parts.map((part, i) => (
            <div key={i} className="grid grid-cols-[88px_1fr] gap-md">
              <div className="flex flex-col gap-[2px] pt-[3px]">
                <span
                  className="font-scripture text-uiSm font-semibold"
                  style={{ color: signalColor(part.party === 'GOD' ? 'PROMISE' : 'COMMAND') }}
                >
                  {part.label}
                </span>
                {part.roleLabel !== '' && <span className="font-ui text-[12px] text-ink-secondary">{part.roleLabel}</span>}
              </div>
              <div className="flex flex-col gap-xs">
                <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{part.text}</p>
                {part.chips.length > 0 && (
                  <ul className="flex flex-wrap gap-xxs" aria-label={part.party === 'GOD' ? 'What God does' : 'What is asked'}>
                    {part.chips.map((chip) => (
                      <li
                        key={chip}
                        className="rounded-pill border bg-sunken px-sm py-[3px] font-ui text-[12px] text-ink-primary"
                        style={{ borderColor: signalColor(part.party === 'GOD' ? 'PROMISE' : 'COMMAND') }}
                      >
                        {chip}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        text !== '' && <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{text}</p>
      )}

      {card.context !== null && (
        <div className="flex flex-col gap-xxs">
          <span className={`${LABEL} text-ink-secondary`}>{parts.length > 0 ? 'Then' : 'Spoken'}</span>
          <p className="font-ui text-uiSm leading-relaxed text-ink-primary">{card.context.contextLine}</p>
        </div>
      )}

      {card.reading !== null && (
        <div className="flex flex-col gap-xs rounded-md bg-sunken p-md">
          <div className="flex items-center justify-between gap-sm">
            <span className={`${LABEL} text-accent`}>For me</span>
            <span className="font-ui text-[12px] text-ink-secondary">{REACH_LABELS[card.reading.reach]}</span>
          </div>
          <p className="font-scripture text-[19px] leading-relaxed text-ink-primary">{card.reading.reading}</p>
          <span className="font-ui text-[11px] text-ink-secondary">{SIGNAL_READING_NOTE}</span>
        </div>
      )}

      <OpeningPrayer key={card.signalId} signal={signal} reference={card.passageReference} onFocus={setFocus} />

      <button
        type="button"
        onClick={() => onPray(card.passageReference, words, signal)}
        className="rounded-pill bg-accent py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90"
      >
        {card.category === 'PROMISE' ? 'Pray this promise' : 'Pray this'}
      </button>
      <button type="button" onClick={onKeep} className="rounded-pill bg-elevated py-sm font-ui text-uiSm text-ink-primary transition hover:bg-sunken">
        Keep in a prayer pool
      </button>
      <button
        type="button"
        onClick={() => onLinks(card.startVerseId, card.endVerseId)}
        className="rounded-pill bg-elevated py-sm font-ui text-uiSm text-ink-primary transition hover:bg-sunken"
      >
        Linked passages
      </button>
      <p className="text-center font-ui text-[12px] leading-snug text-ink-secondary">{card.source.attributionText}</p>
      {mine !== undefined && <div className="border-t border-hairline pt-md">{mine}</div>}
    </aside>
  );
}
