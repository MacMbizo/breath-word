// FR-504 — "A prayer to begin", desktop (D1 §4.8): the opening prayer with a blank the reader fills with
// what they bring. The words stay on this device and are not stored.
import { useState } from 'react';

import { openingPrayer, PRAYER_FOCUS_CHOICES, PRAYER_FOCUS_MAX, type PrayerSignal } from '@breath-and-word/core';

import { CHIP, CHIP_OFF, CHIP_ON, LABEL } from '../promiseStyles';

export function OpeningPrayer({ signal, reference, onFocus }: { signal: PrayerSignal; reference: string; onFocus: (words: string) => void }) {
  const [choosing, setChoosing] = useState(false);
  const { before, focus, after } = openingPrayer(signal, reference);
  const [own, setOwn] = useState(PRAYER_FOCUS_CHOICES.includes(focus) ? '' : focus);
  return (
    <div className="flex shrink-0 flex-col gap-sm rounded-md border border-hairline p-md">
      <span className={`${LABEL} text-ink-secondary`}>A prayer to begin</span>
      <p className="font-scripture text-uiSm italic leading-loose text-ink-primary">
        {before}
        <button
          type="button"
          onClick={() => setChoosing((open) => !open)}
          aria-expanded={choosing}
          aria-label={`${focus}. Change what you bring`}
          title="Change what you bring"
          className="rounded-sm border-b-2 border-accent bg-accent-wash px-xs text-left italic text-accent-on-wash transition hover:opacity-90"
        >
          {focus}
        </button>
        {after}
      </p>
      {choosing && (
        <div className="flex flex-col gap-sm not-italic" role="group" aria-label="What do you bring?">
          <div className="flex flex-wrap gap-xs">
            {PRAYER_FOCUS_CHOICES.map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={focus === choice}
                onClick={() => {
                  setOwn('');
                  onFocus(choice);
                  setChoosing(false);
                }}
                className={`${CHIP} ${focus === choice ? CHIP_ON : CHIP_OFF}`}
              >
                {choice}
              </button>
            ))}
          </div>
          <input
            value={own}
            maxLength={PRAYER_FOCUS_MAX}
            onChange={(event) => {
              setOwn(event.target.value);
              onFocus(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') setChoosing(false);
            }}
            placeholder="Or your own words: my son’s exams"
            aria-label="Your own words"
            className="h-11 rounded-pill border border-hairline bg-canvas px-lg font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
          />
        </div>
      )}
    </div>
  );
}
