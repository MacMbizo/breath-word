// FR-503 — "Promises for when I'm…" (D1 §4.7 board E, 2026-12-03 redesign), desktop.
// 2-pane Sanctuary split: persistent 4-cluster index + offline search on the left; Featured Anchor
// promise card, verbatim Samuel Clarke heading filter pills, 1-click Reader jump, and 2-click Keep
// dialog on the right. Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  groupCircumstancesIntoClusters,
  type CircumstancePromiseView,
} from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { KeepPromiseDialog } from './KeepPromiseDialog';
import { LABEL, PRIMARY, SECONDARY } from './promiseStyles';
import type { PrayRequest } from './ReaderView';
import { Icon } from './shell/Icon';
import { SignalSign, signalColor } from './study/SignalSign';
import { EmptyStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

/** Long passages are shown in part; the reference always names the whole range. */
const PREVIEW_CHARS = 420;

export interface PromisesViewProps {
  readonly onPray: (request: PrayRequest) => void;
  readonly onRead?: () => void;
  readonly onOpenLibrary?: () => void;
}

export function PromisesView({ onPray, onRead, onOpenLibrary }: PromisesViewProps) {
  const runtime = useCoreRuntime();
  const { available, circumstances, circumstancesStatus, openCircumstance } = useCoreStore(runtime.stores.signals);
  const { location, translations } = useCoreStore(runtime.stores.reader);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [activeHeading, setActiveHeading] = useState<string>('All');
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

  // Populate the 2-pane desktop split immediately once circumstances arrive.
  useEffect(() => {
    if (picked === null && circumstances.length > 0) {
      setPicked(circumstances[0]!.code);
    }
  }, [picked, circumstances]);

  useEffect(() => {
    if (picked === null) runtime.stores.signals.getState().closeCircumstance();
    else void runtime.stores.signals.getState().showCircumstance(picked, textSource);
  }, [runtime, picked, textSource]);

  const clusters = useMemo(() => groupCircumstancesIntoClusters(circumstances, query), [circumstances, query]);
  const open = openCircumstance !== null && openCircumstance.circumstance.code === picked ? openCircumstance : null;
  const translationCode = open?.translationCode ?? textSource?.translationCode ?? null;

  const anchorPromise = open !== null && open.promises.length > 0 ? open.promises[0]! : null;
  const headingTitles = useMemo(() => {
    if (open === null) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of open.promises) {
      if (!seen.has(p.headingTitle)) {
        seen.add(p.headingTitle);
        list.push(p.headingTitle);
      }
    }
    return list;
  }, [open]);

  const listPromises = useMemo(() => {
    if (open === null) return [];
    if (activeHeading !== 'All') {
      return open.promises.filter((p) => p.headingTitle === activeHeading);
    }
    return open.promises.length > 1 ? open.promises.slice(1) : [];
  }, [open, activeHeading]);

  const grouped = useMemo(() => groupByHeading(listPromises), [listPromises]);

  const selectCircumstance = (code: string) => {
    setPicked(code);
    setActiveHeading('All');
  };

  const pray = async (promise: CircumstancePromiseView) => {
    const signal = await runtime.stores.signals.getState().prayerSignalFor(promise, textSource);
    onPray({ reference: promise.passageReference, text: promise.text ?? '', signal });
  };

  const readPassage = useCallback(
    (promise: CircumstancePromiseView) => {
      if (textSource !== undefined) {
        void runtime.stores.reader.getState().openVerse(textSource, promise.startVerseId);
      }
      onRead?.();
    },
    [runtime, textSource, onRead],
  );

  if (circumstancesStatus === 'ready' && !available) {
    return (
      <div className="mx-auto max-w-[640px] py-xxl">
        <EmptyStateCard
          icon="sparkle"
          tone="wash"
          title="Scripture Signals pack needed"
          body="Download the Scripture Signals pack from Library to see the promises gathered for each circumstance."
          {...(onOpenLibrary !== undefined ? { actionLabel: 'Open Library', onAction: onOpenLibrary } : {})}
        />
      </div>
    );
  }

  if (circumstancesStatus === 'ready' && available && circumstances.length === 0) {
    return (
      <div className="mx-auto max-w-[640px] py-xxl">
        <EmptyStateCard
          icon="sparkle"
          tone="wash"
          title="Update Scripture Signals"
          body="Your Scripture Signals pack is older than this page. Update it in Library to see promises by circumstance."
          {...(onOpenLibrary !== undefined ? { actionLabel: 'Open Library', onAction: onOpenLibrary } : {})}
        />
      </div>
    );
  }

  return (
    <div className="-mx-xl -my-lg flex h-[calc(100%+2*var(--bw-space-lg))] min-h-0">
      {/* Left Persistent Clustered Index */}
      <aside className="flex w-[296px] shrink-0 flex-col gap-md overflow-y-auto border-r border-hairline bg-sunken p-lg">
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-secondary">
            <Icon name="search" size={14} />
          </span>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter circumstances…"
            aria-label="Filter circumstances"
            className="h-10 w-full rounded-pill border border-hairline bg-surface pl-9 pr-8 font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
          />
          {query !== '' && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-secondary hover:text-ink-primary"
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        {circumstancesStatus !== 'ready' && (
          <div className="flex flex-col gap-sm">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        )}

        {circumstancesStatus === 'ready' && clusters.length === 0 && (
          <p className="px-xs font-ui text-uiSm text-ink-secondary">
            {`No circumstance matched “${query.trim()}”.`}
          </p>
        )}

        <div className="flex flex-col gap-lg">
          {clusters.map((cluster) => (
            <section key={cluster.id} className="flex flex-col gap-xs" aria-label={cluster.title}>
              <span className={`${LABEL} px-xs text-ink-secondary`}>{cluster.title}</span>
              <div className="flex flex-col gap-[3px]">
                {cluster.items.map((c) => {
                  const on = c.code === picked;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => selectCircumstance(c.code)}
                      aria-pressed={on}
                      className={`flex items-center justify-between gap-sm rounded-lg border px-md py-sm text-left transition ${
                        on
                          ? 'border-accent bg-surface font-semibold text-ink-primary shadow-sm'
                          : 'border-transparent text-ink-secondary hover:bg-surface hover:text-ink-primary'
                      }`}
                    >
                      <span className="font-ui text-uiSm">{c.label}</span>
                      <span
                        className={`rounded-pill px-xs py-[1px] font-ui text-[11px] ${
                          on ? 'bg-accent-wash text-accent-on-wash' : 'bg-elevated text-ink-secondary'
                        }`}
                      >
                        {c.promiseCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </aside>

      {/* Right Editorial Canvas */}
      <div className="min-w-0 flex-1 overflow-y-auto px-xl py-lg">
        <div className="mx-auto flex max-w-[720px] flex-col gap-lg pb-xxl">
          <OfflineBanner />

          <header className="flex flex-col gap-xxs">
            <span className={`${LABEL} flex items-center gap-xs`} style={{ color: signalColor('PROMISE') }}>
              <SignalSign category="PROMISE" size={16} />
              Promises for when I’m…
            </span>
            <h1 className="font-display text-[42px] font-semibold leading-tight text-ink-primary">
              {open?.circumstance.label ??
                circumstances.find((c) => c.code === picked)?.label ??
                'Choosing…'}
            </h1>
          </header>

          {picked !== null && open === null && (
            <div className="flex flex-col gap-md">
              <SkeletonCard lines={4} />
              <SkeletonCard lines={3} />
            </div>
          )}

          {open !== null && anchorPromise === null && (
            <EmptyStateCard
              icon="sparkle"
              tone="wash"
              title="No promises listed yet"
              body="Select another circumstance from the left list to continue reading."
            />
          )}

          {open !== null && anchorPromise !== null && (
            <div className="flex flex-col gap-lg">
              <FeaturedAnchorCard
                promise={anchorPromise}
                keptIn={kept[anchorPromise.signalId] ?? null}
                onPray={() => void pray(anchorPromise)}
                onKeep={() => setKeeping(anchorPromise)}
                onRead={() => readPassage(anchorPromise)}
              />

              {headingTitles.length > 1 && (
                <div className="flex flex-wrap items-center gap-xs" role="tablist" aria-label="Headings">
                  {['All', ...headingTitles].map((heading) => {
                    const active = activeHeading === heading;
                    return (
                      <button
                        key={heading}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveHeading(heading)}
                        className={`rounded-pill border px-md py-xxs font-ui text-uiXs font-medium transition ${
                          active
                            ? 'border-accent bg-accent text-ink-on-accent'
                            : 'border-hairline bg-surface text-ink-secondary hover:border-hairline-strong hover:text-ink-primary'
                        }`}
                      >
                        {heading}
                      </button>
                    );
                  })}
                </div>
              )}

              {grouped.map((group) => (
                <section key={group.key} className="flex flex-col gap-sm" aria-label={group.title}>
                  <h2 className="font-display text-[26px] font-semibold leading-tight text-ink-primary">{group.title}</h2>
                  {group.promises.map((promise) => (
                    <PromiseCard
                      key={promise.signalId}
                      promise={promise}
                      keptIn={kept[promise.signalId] ?? null}
                      onPray={() => void pray(promise)}
                      onKeep={() => setKeeping(promise)}
                      onRead={() => readPassage(promise)}
                    />
                  ))}
                </section>
              ))}

              {open.credits.map((credit) => (
                <p key={credit} className="pt-sm text-center font-ui text-[12px] leading-snug text-ink-secondary">
                  {credit}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      {open !== null && keeping !== null && translationCode !== null && (
        <KeepPromiseDialog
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

function FeaturedAnchorCard({
  promise,
  keptIn,
  onPray,
  onKeep,
  onRead,
}: {
  promise: CircumstancePromiseView;
  keptIn: string | null;
  onPray: () => void;
  onKeep: () => void;
  onRead: () => void;
}) {
  const text = promise.text ?? '';
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <article className="flex flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-sm">
      <div className="flex items-center justify-between gap-sm">
        <span className={`${LABEL} flex items-center gap-xs`} style={{ color: signalColor('PROMISE') }}>
          <SignalSign category="PROMISE" size={15} />
          {`Anchor Promise · ${promise.passageReference}`}
        </span>
        <button
          type="button"
          onClick={onRead}
          aria-label={`Read ${promise.passageReference} in chapter context`}
          className="inline-flex items-center gap-xxs rounded-pill px-sm py-xxs font-ui text-uiXs font-medium text-ink-secondary transition hover:bg-sunken hover:text-ink-primary"
        >
          <Icon name="read" size={13} />
          <span>Read</span>
        </button>
      </div>
      {preview !== '' ? (
        <p className="font-scripture text-uiLg leading-relaxed text-ink-primary">{preview}</p>
      ) : (
        <p className="font-ui text-uiSm text-ink-secondary">Install a Bible in Library to read this passage here.</p>
      )}
      <div className="flex flex-wrap items-center gap-sm">
        <button type="button" onClick={onPray} className={PRIMARY} aria-label={`Pray ${promise.passageReference}`}>
          Pray this promise
        </button>
        {keptIn === null ? (
          <button type="button" onClick={onKeep} className={SECONDARY} aria-label={`Keep ${promise.passageReference}`}>
            Keep
          </button>
        ) : (
          <span className="flex items-center gap-xxs rounded-pill border border-hairline bg-accent-wash px-md py-xs font-ui text-uiSm font-medium text-accent-on-wash">
            <Icon name="check" size={15} />
            {`Kept in ${keptIn}`}
          </span>
        )}
      </div>
    </article>
  );
}

function PromiseCard({
  promise,
  keptIn,
  onPray,
  onKeep,
  onRead,
}: {
  promise: CircumstancePromiseView;
  keptIn: string | null;
  onPray: () => void;
  onKeep: () => void;
  onRead: () => void;
}) {
  const text = promise.text ?? '';
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <article className="flex flex-col gap-sm rounded-lg border border-hairline bg-surface p-lg">
      <div className="flex items-center justify-between gap-sm">
        <span className="font-ui text-uiXs font-semibold text-ink-secondary">{promise.passageReference}</span>
        <button
          type="button"
          onClick={onRead}
          aria-label={`Read ${promise.passageReference} in chapter context`}
          className="inline-flex items-center gap-xxs rounded-pill px-sm py-xxs font-ui text-uiXs font-medium text-ink-secondary transition hover:bg-sunken hover:text-ink-primary"
        >
          <Icon name="read" size={13} />
          <span>Read</span>
        </button>
      </div>
      {preview !== '' ? (
        <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{preview}</p>
      ) : (
        <p className="font-ui text-uiSm text-ink-secondary">Install a Bible in Library to read this passage here.</p>
      )}
      <div className="mt-xxs flex flex-wrap items-center gap-sm">
        <button type="button" onClick={onPray} className={PRIMARY} aria-label={`Pray ${promise.passageReference}`}>
          Pray this
        </button>
        {keptIn === null ? (
          <button type="button" onClick={onKeep} className={SECONDARY} aria-label={`Keep ${promise.passageReference}`}>
            Keep
          </button>
        ) : (
          <span className="flex items-center gap-xxs rounded-pill border border-hairline bg-accent-wash px-md py-xs font-ui text-uiSm font-medium text-accent-on-wash">
            <Icon name="check" size={15} />
            {`Kept in ${keptIn}`}
          </span>
        )}
      </div>
    </article>
  );
}
