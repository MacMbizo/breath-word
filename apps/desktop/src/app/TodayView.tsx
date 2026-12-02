// FR-505 — Today's promise and the promises you kept (D1 §4.7 board F), desktop. The day's entry of
// Spurgeon's Faith's Checkbook, its verse in the reader's translation, and the user's own kept
// promises in rotation order. Data comes from the core stores.
import { useCallback, useEffect, useState } from 'react';

import { DAILY_PROMISE_POOL, keptItemFor, keptPromiseTag, type DailyPromiseView, type PrayerPoolItemView } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { KeepPromiseDialog } from './KeepPromiseDialog';
import { LABEL, PRIMARY, SECONDARY } from './promiseStyles';
import type { PrayRequest } from './ReaderView';
import { Icon } from './shell/Icon';
import { SignalSign, signalColor } from './study/SignalSign';
import { useCurrentUserId } from './study/useCurrentUserId';
import { useCoreStore } from './useCoreStore';

/** Kept promises shown before "See all". */
const KEPT_PREVIEW = 3;
const LINK = 'rounded-sm font-ui text-uiXs font-semibold text-accent hover:underline';

export interface TodayViewProps {
  readonly onPray: (request: PrayRequest) => void;
  /** Open a session over the kept promises, beginning with one of them when given. */
  readonly onPrayPromises: (firstItemId?: string) => void;
  readonly onOpenLibrary: () => void;
}

export function TodayView({ onPray, onPrayPromises, onOpenLibrary }: TodayViewProps) {
  const runtime = useCoreRuntime();
  const userId = useCurrentUserId();
  const { dailyPromise, dailyPromiseStatus } = useCoreStore(runtime.stores.signals);
  const { keptPromises } = useCoreStore(runtime.stores.prayer);
  const [today, setToday] = useState(() => new Date());
  const [keeping, setKeeping] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    const now = new Date();
    setToday(now);
    const reader = runtime.stores.reader.getState();
    if (reader.location === null && reader.translations.length === 0) await reader.loadTranslations();
    // The words come from the translation the reader has open, else the first one installed.
    const { location, translations } = runtime.stores.reader.getState();
    const source = location ?? translations[0];
    await runtime.stores.signals
      .getState()
      .loadDailyPromise(now, source === undefined ? undefined : { packId: source.packId, translationCode: source.translationCode });
    if (userId !== null) await runtime.stores.prayer.getState().loadKeptPromises(userId);
  }, [runtime, userId]);

  // Load now, and again when the window is returned to (the app may stay open past midnight).
  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const pray = async (promise: DailyPromiseView) => {
    const signal = await runtime.stores.signals.getState().prayerSignalForDaily(promise);
    onPray({ reference: promise.passageReference, text: promise.text ?? '', signal });
  };

  const shown = showAll ? keptPromises : keptPromises.slice(0, KEPT_PREVIEW);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-xl pb-xxl">
        <header className="flex flex-col gap-xxs">
          <span className="font-ui text-uiSm text-ink-secondary">
            {today.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
          <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">Today’s promise</h1>
        </header>

        {dailyPromiseStatus === 'ready' && dailyPromise === null && (
          <div className="flex flex-col items-start gap-md">
            <p className="font-scripture text-uiMd italic text-ink-secondary">
              Download the Scripture Signals pack from Library to receive a promise for each day.
            </p>
            <button type="button" onClick={onOpenLibrary} className={SECONDARY}>
              Open Library
            </button>
          </div>
        )}

        {dailyPromise !== null && (
          <>
            <PromiseOfTheDay
              key={`${dailyPromise.month}-${dailyPromise.day}`}
              promise={dailyPromise}
              kept={keptItemFor(keptPromises, dailyPromise) !== null}
              onPray={() => void pray(dailyPromise)}
              onKeep={() => setKeeping(true)}
            />

            <section className="flex flex-col gap-sm" aria-label="Promises you kept">
              <div className="flex items-baseline justify-between px-xs">
                <h2 className={`${LABEL} text-ink-secondary`}>Promises you kept</h2>
                {keptPromises.length > KEPT_PREVIEW && (
                  <button type="button" onClick={() => setShowAll((value) => !value)} className={LINK}>
                    {showAll ? 'Show fewer' : `See all ${keptPromises.length}`}
                  </button>
                )}
              </div>
              {keptPromises.length === 0 ? (
                <p className="px-xs font-scripture text-uiMd italic text-ink-secondary">
                  The promises you keep will gather here, ready to be prayed again.
                </p>
              ) : (
                <>
                  {shown.map((item) => (
                    <KeptRow key={item.itemId} item={item} onOpen={() => onPrayPromises(item.itemId)} />
                  ))}
                  <button
                    type="button"
                    onClick={() => onPrayPromises()}
                    className="mt-xs min-h-[44px] rounded-pill border border-accent px-lg font-ui text-uiSm font-semibold text-accent transition hover:bg-sunken"
                  >
                    Pray through my promises · 5 min
                  </button>
                </>
              )}
            </section>
          </>
        )}
      </div>

      {keeping && dailyPromise !== null && dailyPromise.translationCode !== null && (
        <KeepPromiseDialog
          circumstance={DAILY_PROMISE_POOL}
          promise={dailyPromise}
          translationCode={dailyPromise.translationCode}
          onClose={() => setKeeping(false)}
          onKept={() => {
            setKeeping(false);
            if (userId !== null) void runtime.stores.prayer.getState().loadKeptPromises(userId);
          }}
        />
      )}
    </div>
  );
}

function PromiseOfTheDay({
  promise,
  kept,
  onPray,
  onKeep,
}: {
  promise: DailyPromiseView;
  kept: boolean;
  onPray: () => void;
  onKeep: () => void;
}) {
  const [open, setOpen] = useState(false);
  const text = promise.text;
  const size = text === null || text.length <= 140 ? 'text-[34px]' : text.length <= 280 ? 'text-[28px]' : 'text-[23px]';
  return (
    <article className="flex flex-col gap-lg rounded-[22px] border border-hairline bg-surface p-xl">
      <span className={`${LABEL} flex items-center gap-xs`} style={{ color: signalColor('PROMISE') }}>
        <SignalSign category="PROMISE" size={18} />
        {promise.passageReference}
      </span>
      {text !== null ? (
        <p className={`font-display font-semibold leading-tight text-ink-primary ${size}`}>{text}</p>
      ) : (
        <p className="font-ui text-uiSm text-ink-secondary">Install a Bible in Library to read this promise here.</p>
      )}
      <div className="flex items-center gap-sm">
        <button type="button" onClick={onPray} className={PRIMARY}>
          Pray this promise
        </button>
        {kept ? (
          <span className="flex items-center gap-xxs px-sm font-ui text-uiSm text-accent">
            <Icon name="check" size={16} />
            Kept
          </span>
        ) : (
          text !== null && (
            <button type="button" onClick={onKeep} className={SECONDARY} aria-label={`Keep ${promise.passageReference}`}>
              Keep
            </button>
          )
        )}
      </div>
      <div className="flex flex-col items-start gap-sm border-t border-hairline pt-lg">
        <h2 className={`${LABEL} text-ink-secondary`}>{promise.title}</h2>
        <div className={`font-scripture text-uiMd leading-relaxed text-ink-primary ${open ? 'flex flex-col gap-md' : 'line-clamp-3'}`}>
          {open ? promise.reflection.split('\n\n').map((paragraph, i) => <p key={i}>{paragraph}</p>) : promise.reflection}
        </div>
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className={LINK}>
          {open ? 'Show less' : 'Read the reflection'}
        </button>
        <p className="font-ui text-[12px] leading-snug text-ink-secondary">{promise.source.attributionText}</p>
      </div>
    </article>
  );
}

function KeptRow({ item, onOpen }: { item: PrayerPoolItemView; onOpen: () => void }) {
  const answered = item.answeredAt !== undefined;
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Pray, beginning with this promise"
      className="flex items-center gap-md rounded-[16px] border border-hairline bg-surface px-lg py-md text-left transition hover:bg-sunken"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <span className="font-ui text-uiSm font-semibold text-ink-primary">{item.passageReference}</span>
        <span className="truncate font-scripture text-uiSm text-ink-secondary">{item.capturedText}</span>
      </span>
      <span
        className={`shrink-0 rounded-pill px-sm py-xxs font-ui text-[12px] font-semibold ${answered ? '' : 'bg-elevated text-ink-secondary'}`}
        style={answered ? { backgroundColor: 'var(--bw-accent-wash)', color: 'var(--bw-accent-on-wash)' } : undefined}
      >
        {keptPromiseTag(item)}
      </span>
    </button>
  );
}
