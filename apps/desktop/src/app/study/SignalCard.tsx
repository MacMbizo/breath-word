// FR-501 / FR-504 — the Scripture Signals card in the reader's right-hand column (D1 §4.8 desktop
// layout): heading, the verse, "your part / his promise" when the pack carries the split for this
// translation, an opening prayer, "Pray this promise", and the source credit on every card.
import { useEffect, useState } from 'react';

import { signalOpeningPrayer, type PrayerSignal, type SignalCard as SignalCardData } from '@breath-and-word/core';

import { Icon } from '../shell/Icon';

import { SIGNAL_LABELS, SignalSign, signalColor } from './SignalSign';

export interface SignalCardProps {
  readonly cards: readonly SignalCardData[];
  readonly passageText: (startVerseId: number, endVerseId: number) => string;
  readonly translationCode: string;
  readonly onPray: (reference: string, text: string, signal: PrayerSignal) => void;
  readonly onKeep: () => void;
  readonly onClose: () => void;
}

const PREVIEW_CHARS = 600;
const LABEL = 'font-ui text-[11px] font-semibold uppercase tracking-[0.08em]';

export function SignalCard({ cards, passageText, translationCode, onPray, onKeep, onClose }: SignalCardProps) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [cards]);
  const card = cards[Math.min(index, cards.length - 1)];
  if (card === undefined) return null;

  const full = passageText(card.startVerseId, card.endVerseId);
  const text = full.length > PREVIEW_CHARS ? `${full.slice(0, PREVIEW_CHARS).trimEnd()}…` : full;
  const condition = card.category === 'PROMISE' ? card.conditions.find((c) => c.translationCode === translationCode) : undefined;
  const yourPart = condition === undefined ? '' : text.slice(0, condition.conditionEndChar).trim();
  const hisPromise = condition === undefined ? '' : text.slice(condition.conditionEndChar).trim();
  const signal: PrayerSignal = condition === undefined ? { category: card.category } : { category: card.category, condition: { yourPart, hisPromise } };
  const heading = card.headingPath[card.headingPath.length - 1] ?? card.headingTitle;
  const label = SIGNAL_LABELS[card.category].one;

  return (
    <aside className="flex w-full flex-col gap-md overflow-y-auto rounded-lg border border-hairline bg-surface p-xl shadow-sm" aria-label={`${label}, ${card.passageReference}`}>
      <div className="flex items-center gap-sm">
        <SignalSign category={card.category} />
        <span className={`${LABEL} flex-1`} style={{ color: signalColor(card.category) }}>
          {condition === undefined ? label : `${label} with a condition`}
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

      {condition !== undefined ? (
        <div className="flex flex-col gap-xs">
          <span className={`${LABEL} text-ink-secondary`}>Your part</span>
          <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{yourPart}</p>
          <div className="mt-xs flex flex-col gap-xxs rounded-md bg-sunken p-md">
            <span className={LABEL} style={{ color: signalColor(card.category) }}>His promise</span>
            <p className="font-display text-[24px] font-semibold leading-snug text-ink-primary">{hisPromise}</p>
          </div>
          <span className="font-ui text-[11px] text-ink-secondary">Split where the sentence itself sets the condition.</span>
        </div>
      ) : (
        text !== '' && <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{text}</p>
      )}

      <div className="flex flex-col gap-xxs rounded-md border border-hairline p-md">
        <span className={`${LABEL} text-ink-secondary`}>A prayer to begin</span>
        <p className="font-scripture text-uiSm italic leading-relaxed text-ink-primary">{signalOpeningPrayer(signal, card.passageReference)}</p>
      </div>

      <button
        type="button"
        onClick={() => onPray(card.passageReference, full, signal)}
        className="rounded-pill bg-accent py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90"
      >
        {card.category === 'PROMISE' ? 'Pray this promise' : 'Pray this'}
      </button>
      <button type="button" onClick={onKeep} className="rounded-pill bg-elevated py-sm font-ui text-uiSm text-ink-primary transition hover:bg-sunken">
        Keep in a prayer pool
      </button>
      <p className="text-center font-ui text-[12px] leading-snug text-ink-secondary">{card.source.attributionText}</p>
    </aside>
  );
}
