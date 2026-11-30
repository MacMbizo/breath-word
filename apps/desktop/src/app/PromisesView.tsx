// FR-503 — "Promises for when I'm…" (D1 §4.7 board E), desktop. Choose a circumstance; the
// promises the source compilation lists under its own headings follow, each with Pray this
// (FR-504) and Keep (FR-201: Keep → Keep in <pool>, two clicks). Data comes from the core stores.
import { useEffect, useMemo, useState } from 'react';

import {
  circumstancePoolTitle,
  keepCircumstancePromise,
  poolForCircumstance,
  type CircumstancePromiseView,
  type PrayerPoolView,
  type SignalCircumstance,
} from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import type { PrayRequest } from './ReaderView';
import { Icon } from './shell/Icon';
import { SignalSign, signalColor } from './study/SignalSign';
import { useCurrentUserId } from './study/useCurrentUserId';
import { useCoreStore } from './useCoreStore';

const LABEL = 'font-ui text-[11px] font-semibold uppercase tracking-[0.08em]';
const CHIP = 'min-h-[40px] rounded-pill border px-lg font-ui text-uiSm transition';
const CHIP_OFF = 'border-hairline bg-surface text-ink-primary hover:bg-sunken';
const CHIP_ON = 'border-accent bg-accent font-semibold text-ink-on-accent';
const PRIMARY = 'min-h-[40px] rounded-pill bg-accent px-lg font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90 disabled:opacity-50';
const SECONDARY = 'min-h-[40px] rounded-pill border border-hairline bg-elevated px-lg font-ui text-uiSm text-ink-primary transition hover:bg-sunken';

/** Long passages are shown in part; the reference always names the whole range. */
const PREVIEW_CHARS = 420;

export function PromisesView({ onPray }: { onPray: (request: PrayRequest) => void }) {
  const runtime = useCoreRuntime();
  const { available, circumstances, circumstancesStatus, openCircumstance } = useCoreStore(runtime.stores.signals);
  const { location, translations } = useCoreStore(runtime.stores.reader);
  const [picked, setPicked] = useState<string | null>(null);
  const [keeping, setKeeping] = useState<CircumstancePromiseView | null>(null);
  const [kept, setKept] = useState<Readonly<Record<number, string>>>({});

  // The words come from the translation the reader has open, else the first one installed.
  const textSource = useMemo(() => {
    if (location !== null) return { packId: location.packId, translationCode: location.translationCode };
    const first = translations[0];
    return first === undefined ? undefined : { packId: first.packId, translationCode: first.translationCode };
  }, [location, translations]);

  useEffect(() => {
    void runtime.stores.signals.getState().loadCircumstances();
    if (runtime.stores.reader.getState().translations.length === 0) void runtime.stores.reader.getState().loadTranslations();
  }, [runtime]);

  useEffect(() => {
    if (picked === null) runtime.stores.signals.getState().closeCircumstance();
    else void runtime.stores.signals.getState().showCircumstance(picked, textSource);
  }, [runtime, picked, textSource]);

  const open = openCircumstance !== null && openCircumstance.circumstance.code === picked ? openCircumstance : null;
  const translationCode = open?.translationCode ?? textSource?.translationCode ?? null;

  const pray = async (promise: CircumstancePromiseView) => {
    const text = promise.text ?? '';
    const signal =
      translationCode === null ? { category: promise.category } : await runtime.stores.signals.getState().prayerSignalFor(promise, text, translationCode);
    onPray({ reference: promise.passageReference, text, signal });
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-lg pb-xxl">
        <header className="flex flex-col gap-xxs">
          <span className={`${LABEL} flex items-center gap-xs`} style={{ color: signalColor('PROMISE') }}>
            <SignalSign category="PROMISE" size={16} />
            Promises
          </span>
          <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">For when I’m…</h1>
        </header>

        {circumstancesStatus !== 'ready' && <p className="font-ui text-uiSm text-ink-secondary">Loading…</p>}
        {circumstancesStatus === 'ready' && !available && (
          <p className="font-scripture text-uiMd italic text-ink-secondary">
            Download the Scripture Signals pack from Library to see the promises gathered for each circumstance.
          </p>
        )}
        {circumstancesStatus === 'ready' && available && circumstances.length === 0 && (
          <p className="font-scripture text-uiMd italic text-ink-secondary">
            Your Scripture Signals pack is older than this page. Update it in Library to see promises by circumstance.
          </p>
        )}

        {circumstances.length > 0 && (
          <div className="flex flex-wrap gap-sm" role="radiogroup" aria-label="What are you carrying?">
            {circumstances.map((c) => {
              const on = c.code === picked;
              return (
                <button
                  key={c.code}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  title={`${c.promiseCount} promises`}
                  onClick={() => setPicked(on ? null : c.code)}
                  className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        )}

        {picked === null && circumstances.length > 0 && (
          <p className="font-scripture text-uiMd italic text-ink-secondary">Choose what you are carrying. The promises gathered under it will follow.</p>
        )}
        {picked !== null && open === null && <p className="font-ui text-uiSm text-ink-secondary">Loading…</p>}

        {open !== null && (
          <div className="flex flex-col gap-xl">
            {groupByHeading(open.promises).map((group) => (
              <section key={group.key} className="flex flex-col gap-sm" aria-label={group.title}>
                <h2 className="font-display text-[26px] font-semibold leading-tight text-ink-primary">{group.title}</h2>
                {group.promises.map((promise) => (
                  <PromiseCard
                    key={promise.signalId}
                    promise={promise}
                    keptIn={kept[promise.signalId] ?? null}
                    onPray={() => void pray(promise)}
                    onKeep={() => setKeeping(promise)}
                  />
                ))}
              </section>
            ))}
            {open.credits.map((credit) => (
              <p key={credit} className="text-center font-ui text-[12px] leading-snug text-ink-secondary">
                {credit}
              </p>
            ))}
          </div>
        )}
      </div>

      {open !== null && keeping !== null && translationCode !== null && (
        <KeepDialog
          circumstance={open.circumstance}
          promise={keeping}
          translationCode={translationCode}
          onClose={() => setKeeping(null)}
          onKept={(pool) => {
            setKept((current) => ({ ...current, [keeping.signalId]: pool.title }));
            setKeeping(null);
          }}
        />
      )}
    </div>
  );
}

function groupByHeading(promises: readonly CircumstancePromiseView[]) {
  const groups: { key: string; title: string; promises: CircumstancePromiseView[] }[] = [];
  for (const promise of promises) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last.key === promise.headingId) last.promises.push(promise);
    else groups.push({ key: promise.headingId ?? `h${groups.length}`, title: promise.headingTitle, promises: [promise] });
  }
  return groups;
}

function PromiseCard({
  promise,
  keptIn,
  onPray,
  onKeep,
}: {
  promise: CircumstancePromiseView;
  keptIn: string | null;
  onPray: () => void;
  onKeep: () => void;
}) {
  const text = promise.text ?? '';
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <article className="flex flex-col gap-sm rounded-lg border border-hairline bg-surface p-lg">
      <span className="font-ui text-uiXs font-semibold text-ink-secondary">{promise.passageReference}</span>
      {preview !== '' ? (
        <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{preview}</p>
      ) : (
        <p className="font-ui text-uiSm text-ink-secondary">Install a Bible in Library to read this passage here.</p>
      )}
      <div className="mt-xxs flex items-center gap-sm">
        <button type="button" onClick={onPray} className={PRIMARY} aria-label={`Pray ${promise.passageReference}`}>
          Pray this
        </button>
        {keptIn === null ? (
          <button type="button" onClick={onKeep} className={SECONDARY} aria-label={`Keep ${promise.passageReference}`}>
            Keep
          </button>
        ) : (
          <span className="flex items-center gap-xxs font-ui text-uiSm text-accent">
            <Icon name="check" size={16} />
            {`Kept in ${keptIn}`}
          </span>
        )}
      </div>
    </article>
  );
}

/** Keep → Keep in <pool>: the circumstance's pool is preselected (or offered as new). */
function KeepDialog({
  circumstance,
  promise,
  translationCode,
  onClose,
  onKept,
}: {
  circumstance: SignalCircumstance;
  promise: CircumstancePromiseView;
  translationCode: string;
  onClose: () => void;
  onKept: (pool: PrayerPoolView) => void;
}) {
  const runtime = useCoreRuntime();
  const userId = useCurrentUserId();
  const { pools, poolsStatus } = useCoreStore(runtime.stores.prayer);
  /** `undefined` = not chosen yet (use the suggestion); `null` = a new pool. */
  const [chosen, setChosen] = useState<PrayerPoolView | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (userId !== null) void runtime.stores.prayer.getState().loadPools(userId);
  }, [runtime, userId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const writable = pools.filter((pool) => pool.userRole !== 'MEMBER' || pool.allowMemberContributions);
  const suggested = poolForCircumstance(pools, circumstance);
  const target = chosen === undefined ? suggested : chosen;
  const newTitle = circumstancePoolTitle(circumstance);

  const keep = async () => {
    if (userId === null || saving) return;
    setSaving(true);
    setFailed(false);
    const pool = await keepCircumstancePromise(runtime.stores.prayer.getState(), {
      userId,
      circumstance,
      pool: target,
      promise,
      translationCode,
      text: promise.text ?? promise.passageReference,
    });
    setSaving(false);
    if (pool === null) setFailed(true);
    else onKept(pool);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Keep ${promise.passageReference}`}
        className="flex w-[440px] flex-col gap-md rounded-lg border border-hairline bg-surface p-xl shadow-sm"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-sm">
          <h2 className="font-display text-[26px] font-semibold leading-tight text-ink-primary">{`Keep ${promise.passageReference}`}</h2>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-pill text-ink-secondary hover:bg-sunken" aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <span className={`${LABEL} text-ink-secondary`}>In which prayer pool?</span>
        {poolsStatus === 'loading' && pools.length === 0 ? (
          <p className="font-ui text-uiSm text-ink-secondary">Loading pools…</p>
        ) : (
          <div className="flex flex-wrap gap-sm" role="radiogroup" aria-label="Prayer pool">
            {suggested === null && (
              <button type="button" role="radio" aria-checked={target === null} onClick={() => setChosen(null)} className={`${CHIP} ${target === null ? CHIP_ON : CHIP_OFF}`}>
                {`New: ${newTitle}`}
              </button>
            )}
            {writable.map((pool) => (
              <button
                key={pool.id}
                type="button"
                role="radio"
                aria-checked={target?.id === pool.id}
                onClick={() => setChosen(pool)}
                className={`${CHIP} ${target?.id === pool.id ? CHIP_ON : CHIP_OFF}`}
              >
                {pool.title}
              </button>
            ))}
          </div>
        )}
        {failed && <p className="font-ui text-uiSm text-ink-primary">That promise could not be kept. Please try again.</p>}
        <button type="button" onClick={() => void keep()} disabled={userId === null || saving} className={PRIMARY}>
          {saving ? 'Keeping…' : `Keep in ${target === null ? newTitle : target.title}`}
        </button>
      </div>
    </div>
  );
}
