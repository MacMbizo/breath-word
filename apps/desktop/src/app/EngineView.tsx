// FR-205 guided prayer engines (desktop) + FR-204 offline prompt generator (2026-12-03 redesign).
//
// 3-Act Sanctuary flow mirroring mobile `EngineScreen`:
//   1. Prepare   — Passage Anchor card + tucked drawer for quick picks or custom reference,
//                  tappable Opening Prayer blank, 2×2 pattern cards, heart focus pills.
//   2. Sanctuary — 2px progress thread, named stage stepper, Focus companion drawer toggle,
//                  whisper-quiet headphones ambience popover, BreathRing for Breath Prayer.
//   3. Reflect & Amen — optional vault-encrypted reflection (preserved on error) + calm non-streak
//                       completion benediction.
// Zero SQL and zero hard-coded hex values (AGENTS.md rules 1 & 6).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  PRAYER_PASSAGES,
  currentTextSource,
  generatePrayerPrompt,
  isAppError,
  readPassageText,
  withPrayerFocus,
  type AmbientTrackId,
  type PrayerCategory,
  type PrayerPassage,
  type PrayerPrompt,
  type PrayerSignal,
  type PromptFramework,
} from '@breath-and-word/core';

import { BreathRing } from './BreathRing';
import { useCoreRuntime } from './CoreRuntime';
import { LABEL } from './promiseStyles';
import { Icon } from './shell/Icon';
import { OpeningPrayer } from './study/OpeningPrayer';
import { ErrorStateCard, OfflineBanner } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

type PrayerAct = 'prepare' | 'sanctuary' | 'reflect' | 'amen';

const FRAMEWORKS: readonly {
  readonly key: PromptFramework;
  readonly label: string;
  readonly posture: string;
  readonly meta: string;
}[] = [
  { key: 'LECTIO_DIVINA', label: 'Lectio Divina', posture: 'Read, meditate, pray, rest', meta: '4 stages · ~5 min' },
  { key: 'ACTS', label: 'ACTS', posture: 'Adoration, confession, thanks, petition', meta: '4 stages · ~5 min' },
  { key: 'THREE_RS', label: 'Three Rs', posture: 'Rejoice, repent, request', meta: '3 stages · ~3 min' },
  { key: 'BREATH', label: 'Breath Prayer', posture: 'Slow paced breath with Scripture', meta: 'Breath ring · ~3 min' },
];

const CATEGORIES: readonly { key: PrayerCategory; label: string }[] = [
  { key: 'ANXIETY', label: 'Anxiety' },
  { key: 'GUIDANCE', label: 'Guidance' },
  { key: 'THANKSGIVING', label: 'Thanksgiving' },
  { key: 'FAMILY', label: 'Family' },
  { key: 'FINANCE', label: 'Finance' },
  { key: 'HEALING', label: 'Healing' },
  { key: 'CUSTOM', label: 'Other' },
];

const AMBIENT_OPTIONS: readonly { readonly id: AmbientTrackId; readonly label: string }[] = [
  { id: 'none', label: 'Silence' },
  { id: 'rain', label: 'Soft Rain' },
  { id: 'piano', label: 'Soft Piano' },
  { id: 'pad', label: 'Warm Pad' },
];

const FIELD =
  'rounded-md border border-hairline bg-canvas px-md py-sm font-ui text-uiSm text-ink-primary outline-none focus:border-accent';
const PRIMARY =
  'rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90 disabled:opacity-40';
const OUTLINE =
  'rounded-pill border border-hairline bg-elevated px-xl py-sm font-ui text-uiSm text-ink-primary transition hover:border-accent disabled:opacity-40';

export interface EngineViewProps {
  /** FR-504 — open already praying this passage ("Pray this promise" from the reader). */
  readonly initialReference?: string;
  readonly initialText?: string;
  readonly signal?: PrayerSignal;
  readonly onExplorePromises?: () => void;
}

export function EngineView({ initialReference, initialText, signal, onExplorePromises }: EngineViewProps = {}) {
  const runtime = useCoreRuntime();
  const { ambientTrack, ambientVolume, setAmbientTrack } = useCoreStore(runtime.stores.audio);

  const [userId, setUserId] = useState<string | null>(null);
  const [act, setAct] = useState<PrayerAct>('prepare');
  const [framework, setFramework] = useState<PromptFramework>('LECTIO_DIVINA');
  const [category, setCategory] = useState<PrayerCategory>('ANXIETY');
  /** The offered passage whose words to read; `null` once the reader brings their own. */
  const [pick, setPick] = useState<PrayerPassage | null>(
    initialReference === undefined && initialText === undefined ? PRAYER_PASSAGES[0] : null,
  );
  const [reference, setReference] = useState(initialReference ?? PRAYER_PASSAGES[0].reference);
  const [passageText, setPassageText] = useState(initialText ?? '');
  /** The translation the words were read from; `null` for words the reader typed or brought. */
  const [translationCode, setTranslationCode] = useState<string | null>(null);
  const [wordsMissing, setWordsMissing] = useState(false);
  const [passageDrawerOpen, setPassageDrawerOpen] = useState(false);

  // The signal shapes the prayer only while the reader is still praying that same passage.
  const praying = signal !== undefined && reference === initialReference && passageText === (initialText ?? '') ? signal : undefined;
  /** FR-504 — what the reader brings, carried in from the card and still theirs to change. */
  const [focus, setFocus] = useState(signal?.focus ?? '');
  const [stageIndex, setStageIndex] = useState(0);
  const [anchorExpanded, setAnchorExpanded] = useState(false);
  const [companionOpen, setCompanionOpen] = useState(true);
  const [stageOpeningExpanded, setStageOpeningExpanded] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [journal, setJournal] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  /** Why the session was not recorded (the vault may be locked); the journal stays on screen. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    void runtime.repositories.identity.getOrCreateCurrentUserId().then(setUserId);
  }, [runtime]);

  useEffect(() => {
    if (pick === null) return;
    let current = true;
    void (async () => {
      const source = await currentTextSource(runtime.stores.reader);
      const words = await readPassageText(runtime.repositories.reader, pick, source);
      if (!current) return;
      setPassageText(words ?? '');
      setTranslationCode(words === null ? null : (source?.translationCode ?? null));
      setWordsMissing(words === null);
    })();
    return () => {
      current = false;
    };
  }, [runtime, pick]);

  const choosePassage = (passage: PrayerPassage) => {
    setReference(passage.reference);
    setCategory(passage.category);
    setPassageText('');
    setTranslationCode(null);
    setWordsMissing(false);
    // A copy, so choosing the same passage again reads its words again.
    setPick({ ...passage });
    setPassageDrawerOpen(false);
  };

  const editPassageText = (text: string) => {
    setPick(null);
    setTranslationCode(null);
    setWordsMissing(false);
    setPassageText(text);
  };

  const editReference = (next: string) => {
    // Words read for one reference must not stand under another.
    if (pick !== null || passageText === initialText) editPassageText('');
    setReference(next);
  };

  const prompt: PrayerPrompt = useMemo(
    () =>
      generatePrayerPrompt({
        framework,
        category,
        passageReference: reference.trim() === '' ? 'this passage' : reference.trim(),
        passageText,
        // Privacy guardrail (B6 / C1 §4.1): personal notes are never included unless opted in.
        includeUserNotes: false,
        ...(praying !== undefined ? { signal: praying } : {}),
      }),
    [framework, category, reference, passageText, praying],
  );

  const sections = prompt.sections;
  const activeFw = FRAMEWORKS.find((f) => f.key === framework) ?? FRAMEWORKS[0]!;
  const activeStage = sections[stageIndex] ?? sections[0];
  const nextStage = sections[stageIndex + 1];
  const isLastStage = stageIndex >= sections.length - 1;
  const ambientActive = ambientTrack !== 'none';

  const beginSanctuary = useCallback(() => {
    setStageIndex(0);
    setAnchorExpanded(false);
    setStageOpeningExpanded(false);
    setAmbientOpen(false);
    setSaveError(null);
    startedAt.current = Date.now();
    setAct('sanctuary');
  }, []);

  const restart = useCallback(() => {
    setStageIndex(0);
    setJournal('');
    setSaveError(null);
    setAmbientOpen(false);
    setAct('prepare');
  }, []);

  const finish = useCallback(
    async (withJournal: boolean) => {
      const elapsed =
        startedAt.current === null ? 0 : Math.max(0, Math.round((Date.now() - startedAt.current) / 1000));
      setElapsedSeconds(elapsed);
      if (userId === null) {
        setAct('amen');
        return;
      }
      const note = withJournal ? journal.trim() : '';
      if (!withJournal) setJournal('');
      setSaving(true);
      setSaveError(null);
      try {
        await runtime.repositories.prayerEngine.logSession({
          userId,
          framework,
          durationSeconds: elapsed,
          ...(note === '' ? {} : { journal: note }),
        });
        setAct('amen');
      } catch (err) {
        setSaveError(isAppError(err) ? err.userMessage : 'This session could not be saved. Please try again.');
      } finally {
        setSaving(false);
      }
    },
    [userId, framework, journal, runtime],
  );

  const ambienceControl = (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAmbientOpen((prev) => !prev)}
        aria-expanded={ambientOpen}
        aria-label={ambientActive ? 'Prayer ambience active. Toggle controls' : 'Toggle prayer ambience'}
        title="Prayer ambience"
        className={`relative flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-sunken ${
          ambientActive || ambientOpen
            ? 'text-accent opacity-100'
            : 'text-ink-secondary opacity-45 hover:text-ink-primary hover:opacity-100'
        }`}
      >
        <Icon name="headphones" size={17} />
        {ambientActive && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />}
      </button>

      {ambientOpen && (
        <div className="absolute right-0 top-11 z-30 w-60 rounded-2xl border border-hairline-strong bg-surface p-md shadow-xl">
          <div className="mb-sm flex items-center justify-between">
            <span className={`${LABEL} text-ink-secondary`}>Prayer ambience</span>
            <button
              type="button"
              onClick={() => setAmbientOpen(false)}
              aria-label="Close ambience controls"
              className="text-ink-secondary hover:text-ink-primary"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-xs">
            {AMBIENT_OPTIONS.map((opt) => {
              const on = ambientTrack === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => void setAmbientTrack(opt.id, ambientVolume)}
                  className={`rounded-md border px-sm py-xs text-left font-ui text-uiXs font-medium transition ${
                    on
                      ? 'border-accent bg-accent-wash text-accent-on-wash'
                      : 'border-hairline bg-canvas text-ink-primary hover:border-hairline-strong'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {ambientActive && (
            <label className="mt-sm flex flex-col gap-xxs border-t border-hairline pt-sm font-ui text-[11px] text-ink-secondary">
              <span className="flex justify-between">
                <span>Level</span>
                <span>{`${Math.round(ambientVolume * 100)}%`}</span>
              </span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={ambientVolume}
                onChange={(event) => void setAmbientTrack(ambientTrack, Number(event.target.value))}
                className="w-full accent-[var(--bw-accent-primary)]"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );

  // ACT 2: SANCTUARY (Distraction-Free Active Prayer)
  if (act === 'sanctuary') {
    const progressPct = Math.round(((stageIndex + 1) / Math.max(1, sections.length)) * 100);
    return (
      <section className="-mx-xl -my-lg flex h-[calc(100%+2*var(--bw-space-lg))] flex-col overflow-hidden bg-canvas">
        {/* 2px Progress Thread */}
        <div className="h-[2px] w-full shrink-0 bg-hairline">
          <div className="h-full bg-accent transition-all" style={{ width: `${progressPct}%` }} />
        </div>

        {/* Minimal Sanctuary Header */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-md border-b border-hairline bg-surface px-lg">
          <button
            type="button"
            onClick={() => {
              setAmbientOpen(false);
              setAct('prepare');
            }}
            className="inline-flex items-center gap-xxs rounded-pill px-sm py-xxs font-ui text-uiSm font-medium text-ink-secondary transition hover:text-ink-primary"
          >
            <Icon name="back" size={15} />
            <span>End</span>
          </button>

          <div className="flex items-center gap-xs overflow-x-auto" role="tablist" aria-label="Prayer stages">
            {sections.map((section, idx) => {
              const active = idx === stageIndex;
              const done = idx < stageIndex;
              return (
                <button
                  key={section.stage}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStageIndex(idx)}
                  className={`rounded-pill px-md py-[3px] font-ui text-uiXs font-medium transition ${
                    active
                      ? 'bg-accent-wash font-semibold text-accent-on-wash'
                      : done
                        ? 'text-accent hover:bg-sunken'
                        : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {section.stage}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-xs">
            <button
              type="button"
              onClick={() => setCompanionOpen((prev) => !prev)}
              aria-pressed={!companionOpen}
              className="inline-flex items-center gap-xxs rounded-pill border border-hairline px-md py-[3px] font-ui text-uiXs text-ink-secondary transition hover:border-accent hover:text-ink-primary"
              title={companionOpen ? 'Enter focused stillness' : 'Show passage & quiet note pane'}
            >
              <Icon name="focus" size={13} />
              <span>{companionOpen ? 'Focus' : 'Passage'}</span>
            </button>
            {ambienceControl}
          </div>
        </header>

        {/* Sanctuary Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-xl py-xl">
          <div
            className={`mx-auto ${
              companionOpen ? 'grid max-w-[960px] grid-cols-[1fr_320px] items-start gap-xl' : 'max-w-[660px] py-lg'
            }`}
          >
            <div className="flex flex-col gap-lg">
              {!companionOpen && (
                <div>
                  <button
                    type="button"
                    onClick={() => setAnchorExpanded((prev) => !prev)}
                    aria-expanded={anchorExpanded}
                    className="inline-flex items-center gap-xs rounded-pill border border-hairline bg-surface px-md py-xs font-ui text-uiXs font-medium text-ink-primary transition hover:border-accent"
                  >
                    <Icon name="read" size={13} />
                    <span>{reference.trim() === '' ? 'This passage' : reference.trim()}</span>
                    <span className="text-ink-secondary">{anchorExpanded ? '▴' : '▾'}</span>
                  </button>
                  {anchorExpanded && passageText.trim() !== '' && (
                    <div className="mt-sm rounded-lg border border-hairline bg-surface p-md font-scripture text-uiSm leading-relaxed text-ink-primary">
                      {passageText.trim()}
                    </div>
                  )}
                </div>
              )}

              {framework === 'BREATH' ? (
                <div className="flex flex-col items-center gap-md">
                  <div className="w-full py-sm">
                    <BreathRing />
                  </div>
                  {activeStage !== undefined && (
                    <p className="max-w-md text-center font-scripture text-uiMd italic text-ink-secondary">
                      {activeStage.prompt}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-md">
                  <span className={`${LABEL} text-accent`}>
                    {`${activeFw.label} · Stage ${stageIndex + 1} of ${sections.length}`}
                  </span>
                  <h2 className="font-display text-[44px] font-semibold leading-none text-ink-primary">
                    {activeStage?.stage ?? ''}
                  </h2>
                  <p className="font-scripture text-[20px] leading-[1.75] text-ink-primary">
                    {activeStage?.prompt ?? ''}
                  </p>

                  {praying !== undefined && (
                    <div className="pt-xs">
                      <button
                        type="button"
                        onClick={() => setStageOpeningExpanded((prev) => !prev)}
                        className="rounded-pill border border-hairline bg-surface px-md py-xxs font-ui text-uiXs font-medium text-ink-secondary transition hover:border-accent hover:text-ink-primary"
                      >
                        {stageOpeningExpanded ? 'Hide opening prayer' : 'A prayer to begin'}
                      </button>
                      {stageOpeningExpanded && (
                        <div className="mt-sm">
                          <OpeningPrayer signal={withPrayerFocus(praying, focus)} reference={reference} onFocus={setFocus} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {companionOpen && (
              <aside className="sticky top-0 flex flex-col gap-md rounded-lg border border-hairline bg-surface p-lg">
                <div className="flex flex-col gap-xs">
                  <span className={`${LABEL} text-ink-secondary`}>
                    {`Scripture Anchor · ${reference.trim() === '' ? 'This passage' : reference.trim()}`}
                  </span>
                  <p className="font-scripture text-uiSm leading-relaxed text-ink-primary">
                    {passageText.trim()}
                  </p>
                </div>
                <div className="flex flex-col gap-xs border-t border-hairline pt-md">
                  <div className="flex items-center justify-between">
                    <span className={`${LABEL} text-ink-secondary`}>Quiet note</span>
                    <span className="inline-flex items-center gap-xxs font-ui text-[11px] text-ink-secondary">
                      <Icon name="lock" size={11} />
                      E2EE
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={journal}
                    onChange={(event) => setJournal(event.target.value)}
                    placeholder="Capture a phrase or confession…"
                    className={`${FIELD} resize-y`}
                  />
                </div>
              </aside>
            )}
          </div>
        </div>

        {/* Calm Sanctuary Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-md border-t border-hairline bg-surface px-xl py-md">
          <button
            type="button"
            disabled={stageIndex === 0}
            onClick={() => setStageIndex((value) => Math.max(0, value - 1))}
            className={OUTLINE}
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              if (isLastStage) setAct('reflect');
              else setStageIndex((value) => value + 1);
            }}
            className={PRIMARY}
          >
            {isLastStage ? 'Finish & reflect →' : `Next: ${nextStage?.stage ?? ''} →`}
          </button>
        </footer>
      </section>
    );
  }

  // ACT 3A: REFLECT (Optional Encrypted Journal)
  if (act === 'reflect') {
    return (
      <section className="flex h-full items-center justify-center overflow-y-auto py-lg">
        <div className="flex w-full max-w-[480px] flex-col gap-md rounded-2xl border border-hairline bg-surface p-xl">
          <div className="flex items-center justify-between gap-sm">
            <span className={`${LABEL} text-accent`}>Reflect</span>
            <span className="inline-flex items-center gap-xxs font-ui text-uiXs text-ink-secondary">
              <Icon name="lock" size={12} className="text-accent" />
              Encrypted in your vault
            </span>
          </div>
          <h2 className="font-display text-[32px] font-semibold leading-tight text-ink-primary">Before you close</h2>
          <p className="font-ui text-uiSm text-ink-secondary">
            {`Optional — leave a brief sentence of what you noticed or prayed over ${reference.trim() === '' ? 'this passage' : reference.trim()}.`}
          </p>
          <textarea
            rows={4}
            value={journal}
            onChange={(event) => setJournal(event.target.value)}
            placeholder="What did you notice or pray?"
            className={`${FIELD} resize-y`}
          />
          {saveError !== null && (
            <ErrorStateCard
              title="Couldn’t save yet"
              body={`${saveError} Your note stays safely on screen.`}
              retryLabel="Try saving again"
              onRetry={() => void finish(true)}
            />
          )}
          <div className="flex flex-col gap-xs pt-xs">
            <button type="button" disabled={saving} onClick={() => void finish(true)} className={PRIMARY}>
              {saving ? 'Saving…' : journal.trim() === '' ? 'Finish session' : 'Finish & save encrypted note'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void finish(false)}
              className="py-xs font-ui text-uiXs font-medium text-ink-secondary transition hover:text-ink-primary"
            >
              Close without writing
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ACT 3B: AMEN (Calm Anti-Guilt Benediction)
  if (act === 'amen') {
    const mins = Math.max(1, Math.round(elapsedSeconds / 60));
    return (
      <section className="flex h-full items-center justify-center overflow-y-auto py-lg">
        <div className="flex w-full max-w-[460px] flex-col items-center gap-md rounded-2xl border border-hairline bg-surface p-xl text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-wash text-accent-on-wash">
            <Icon name="check" size={22} />
          </div>
          <span className={`${LABEL} text-accent`}>Amen</span>
          <h2 className="font-display text-[34px] font-semibold leading-tight text-ink-primary">Session recorded</h2>
          <p className="font-scripture text-uiMd leading-relaxed text-ink-secondary">
            Your session has been logged. There is no streak to lose here — simply return whenever you are ready.
          </p>
          <div className="flex flex-wrap justify-center gap-xs">
            <span className="rounded-pill bg-elevated px-md py-xxs font-ui text-uiXs font-medium text-ink-primary">
              {`${mins} min · ${activeFw.label}`}
            </span>
            <span className="rounded-pill bg-elevated px-md py-xxs font-ui text-uiXs font-medium text-ink-primary">
              {reference.trim() === '' ? 'This passage' : reference.trim()}
            </span>
            {journal.trim() !== '' && (
              <span className="inline-flex items-center gap-xxs rounded-pill bg-accent-wash px-md py-xxs font-ui text-uiXs font-semibold text-accent-on-wash">
                <Icon name="lock" size={11} />
                Note encrypted
              </span>
            )}
          </div>
          <div className="flex w-full flex-wrap items-center justify-center gap-sm pt-xs">
            <button type="button" onClick={restart} className={`flex-1 ${PRIMARY}`}>
              Pray again
            </button>
            {onExplorePromises !== undefined && (
              <button type="button" onClick={onExplorePromises} className={`flex-1 ${OUTLINE}`}>
                Explore promises
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ACT 1: PREPARE (Unhurried Setup)
  return (
    <section className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[780px] flex-col gap-lg pb-xxl">
        <header className="flex items-start justify-between gap-md">
          <div className="flex flex-col gap-xxs">
            <span className={`${LABEL} flex items-center gap-xs text-accent`}>
              <Icon name="pray" size={14} />
              Guided Prayer
            </span>
            <h1 className="font-display text-[42px] font-semibold leading-tight text-ink-primary">Come slowly</h1>
          </div>
          {ambienceControl}
        </header>

        <OfflineBanner />

        {/* Passage Anchor Card with tucked drawer */}
        <div className="flex flex-col gap-sm rounded-lg border border-hairline bg-surface p-lg">
          <div className="flex items-center justify-between gap-sm">
            <span className={`${LABEL} text-ink-secondary`}>
              {`Passage · ${reference.trim() === '' ? 'This passage' : reference.trim()}${translationCode === null ? '' : ` · ${translationCode}`}`}
            </span>
            <button
              type="button"
              aria-expanded={passageDrawerOpen}
              onClick={() => setPassageDrawerOpen((prev) => !prev)}
              className="rounded-pill border border-hairline bg-elevated px-md py-[3px] font-ui text-uiXs font-medium text-ink-primary transition hover:border-accent"
            >
              {passageDrawerOpen ? 'Done ▴' : 'Change passage ▾'}
            </button>
          </div>
          <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">
            {wordsMissing
              ? 'No installed Bible has this passage. Add one from the Library, or enter the words yourself.'
              : passageText}
          </p>

          {passageDrawerOpen && (
            <div className="mt-xs flex flex-col gap-sm border-t border-hairline pt-md">
              <div className="flex flex-wrap gap-xs">
                {PRAYER_PASSAGES.map((qp) => {
                  const active = qp.reference === reference;
                  return (
                    <button
                      key={qp.reference}
                      type="button"
                      onClick={() => choosePassage(qp)}
                      className={`rounded-pill border px-md py-xxs font-ui text-uiXs font-medium transition ${
                        active
                          ? 'border-accent bg-accent-wash text-accent-on-wash'
                          : 'border-hairline bg-canvas text-ink-primary hover:border-hairline-strong'
                      }`}
                    >
                      {qp.reference}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-[190px_1fr] gap-sm">
                <input
                  value={reference}
                  onChange={(e) => editReference(e.target.value)}
                  placeholder="Reference (e.g. Romans 8:28)"
                  aria-label="Passage reference"
                  className={FIELD}
                />
                <input
                  value={passageText}
                  onChange={(e) => editPassageText(e.target.value)}
                  placeholder="Paste the verses you are praying through"
                  aria-label="Passage text"
                  className={FIELD}
                />
              </div>
            </div>
          )}
        </div>

        {praying !== undefined && (
          <OpeningPrayer signal={withPrayerFocus(praying, focus)} reference={reference} onFocus={setFocus} />
        )}

        {/* 2×2 Pattern Cards */}
        <div className="flex flex-col gap-sm">
          <span className={`${LABEL} text-ink-secondary`}>Choose a pattern</span>
          <div className="grid grid-cols-2 gap-md" role="radiogroup" aria-label="Prayer pattern">
            {FRAMEWORKS.map((entry) => {
              const selected = entry.key === framework;
              return (
                <button
                  key={entry.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setFramework(entry.key)}
                  className={`flex items-center justify-between gap-md rounded-lg border p-md text-left transition ${
                    selected
                      ? 'border-accent bg-surface ring-1 ring-[var(--bw-accent-primary)]'
                      : 'border-hairline bg-surface hover:border-hairline-strong'
                  }`}
                >
                  <div className="flex flex-col gap-[2px]">
                    <div className="flex items-baseline gap-xs">
                      <span className="font-display text-[21px] font-semibold text-ink-primary">{entry.label}</span>
                      <span className="font-ui text-[11px] text-ink-secondary">{entry.meta}</span>
                    </div>
                    <span className="font-ui text-uiXs text-ink-secondary">{entry.posture}</span>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      selected ? 'border-accent bg-accent text-ink-on-accent' : 'border-hairline-strong'
                    }`}
                  >
                    {selected && <Icon name="check" size={12} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Heart Focus Strip */}
        <div className="flex flex-col gap-sm">
          <span className={`${LABEL} text-ink-secondary`}>What are you bringing?</span>
          <div className="flex flex-wrap gap-xs" role="radiogroup" aria-label="Heart focus">
            {CATEGORIES.map((option) => {
              const selected = option.key === category;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setCategory(option.key)}
                  className={`rounded-pill border px-md py-xs font-ui text-uiSm font-medium transition ${
                    selected
                      ? 'border-accent bg-accent text-ink-on-accent'
                      : 'border-hairline bg-surface text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-md pt-xs">
          <button type="button" onClick={beginSanctuary} className={PRIMARY}>
            {`Begin ${activeFw.label}`}
          </button>
          <span className="inline-flex items-center gap-xs font-ui text-uiXs text-ink-secondary">
            <Icon name="lock" size={12} />
            Offline on your device — nothing leaves your vault.
          </span>
        </div>
      </div>
    </section>
  );
}
