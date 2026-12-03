// FR-107 — Kind habits, Rhythms, reminder presets & collapsible ESV cache (desktop).
// Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useState } from 'react';

import { ESV_CACHE_MAX_VERSES, type HabitSummary } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { useCoreStore } from './useCoreStore';
import { ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';

const REMINDER_PRESETS: readonly { readonly label: string; readonly hour: number; readonly minute: number }[] = [
  { label: '6:30 AM', hour: 6, minute: 30 },
  { label: '7:30 AM', hour: 7, minute: 30 },
  { label: '12:30 PM', hour: 12, minute: 30 },
  { label: '9:00 PM', hour: 21, minute: 0 },
];

function localDayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTime12h(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

const SECTION_LABEL = 'font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary';
const PRIMARY =
  'self-start rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90';
const OUTLINE =
  'rounded-pill border border-hairline bg-elevated px-lg py-xs font-ui text-uiXs font-medium text-ink-primary transition hover:border-accent';
const CARD = 'flex flex-col gap-md rounded-lg border border-hairline bg-surface p-xl';

export function HabitsView() {
  const runtime = useCoreRuntime();
  const { schedule, permission, error: reminderError } = useCoreStore(runtime.stores.reminders);
  const { setSchedule } = runtime.stores.reminders.getState();
  const [summary, setSummary] = useState<HabitSummary | null>(null);
  const [cachedVerses, setCachedVerses] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loggedNotice, setLoggedNotice] = useState(false);
  const [fineTuneOpen, setFineTuneOpen] = useState(false);
  const [esvOpen, setEsvOpen] = useState(false);

  const refresh = useCallback(async () => {
    setLoadError(null);
    try {
      const { habits, esv } = runtime.repositories;
      const [nextSummary, verses] = await Promise.all([
        habits.getHabitSummary(localDayKey()),
        esv.totalVerseCount(),
        runtime.stores.reminders.getState().refresh(),
      ]);
      setSummary(nextSummary);
      setCachedVerses(verses);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [runtime]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stepTime = (field: 'hour' | 'minute', delta: number) => {
    const current = runtime.stores.reminders.getState().schedule;
    if (current === null) return;
    const size = field === 'hour' ? 24 : 60;
    void setSchedule({ [field]: (current[field] + delta + size) % size });
  };

  const markToday = useCallback(async () => {
    setSummary(await runtime.repositories.habits.recordActiveDay(localDayKey()));
    setLoggedNotice(true);
  }, [runtime]);

  const pruneCache = useCallback(async () => {
    const removed = await runtime.repositories.esv.pruneExpired();
    setNotice(
      removed === 0
        ? 'No expired entries to clear.'
        : `Cleared ${removed} expired ${removed === 1 ? 'entry' : 'entries'}.`,
    );
    await refresh();
  }, [runtime, refresh]);

  const clearCache = useCallback(async () => {
    await runtime.repositories.esv.clear();
    setNotice('ESV cache cleared.');
    await refresh();
  }, [runtime, refresh]);

  // FR-107 — on, but the system will not let it through: say so rather than stay silent.
  const blocked = schedule?.enabled === true && permission !== 'granted';
  const loading = schedule === null && reminderError === null && loadError === null;
  const formattedTime = schedule === null ? '—' : formatTime12h(schedule.hour, schedule.minute);

  return (
    <section className="mx-auto flex h-full max-w-2xl flex-col gap-md overflow-y-auto py-sm">
      <h2 className="font-display text-4xl font-normal text-ink-primary">Rhythms</h2>

      <OfflineBanner />

      {loadError !== null ? (
        <ErrorStateCard
          title="Couldn’t load your rhythms"
          body={loadError}
          retryLabel="Try again"
          onRetry={() => void refresh()}
        />
      ) : loading ? (
        <div className="flex flex-col gap-md">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      ) : (
        <div className="flex flex-col gap-md pb-lg">
          <div className={CARD}>
            <span className={SECTION_LABEL}>Your rhythm</span>
            <h3 className="font-display text-3xl font-normal text-ink-primary">
              {summary === null || summary.currentStreakDays === 0
                ? 'Begin at your own pace'
                : `${summary.currentStreakDays} quiet ${summary.currentStreakDays === 1 ? 'day' : 'days'} recently`}
            </h3>
            <p className="font-scripture italic text-uiMd leading-relaxed text-ink-secondary">
              {summary?.resumeMessage ??
                '“When you miss a day, there is nothing to make up. Return whenever you are ready.”'}
            </p>
            <button type="button" onClick={() => void markToday()} className={PRIMARY}>
              {loggedNotice ? 'Logged for today ✓' : 'I read or prayed today'}
            </button>
          </div>

          <div className={CARD}>
            <div className="flex items-center justify-between gap-md">
              <div>
                <h3 className="font-ui text-uiSm font-semibold text-ink-primary">
                  Gentle daily reminder
                </h3>
                <p aria-live="polite" className="font-ui text-uiXs text-ink-secondary">
                  {schedule?.enabled ? `Daily at ${formattedTime}` : `Paused (${formattedTime})`}
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-xs rounded-pill border border-hairline bg-elevated px-md py-xxs">
                <input
                  type="checkbox"
                  checked={schedule?.enabled ?? false}
                  onChange={(e) => void setSchedule({ enabled: e.target.checked })}
                />
                <span className="font-ui text-uiXs font-medium text-ink-primary">
                  {schedule?.enabled === true ? 'On' : 'Off'}
                </span>
              </label>
            </div>

            <div className="flex flex-wrap gap-xs">
              {REMINDER_PRESETS.map((preset) => {
                const active =
                  schedule !== null &&
                  schedule.enabled &&
                  schedule.hour === preset.hour &&
                  schedule.minute === preset.minute;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void setSchedule({ hour: preset.hour, minute: preset.minute, enabled: true })}
                    className={`rounded-pill border px-md py-xs font-ui text-uiXs font-medium transition ${
                      active
                        ? 'border-accent bg-accent text-ink-on-accent'
                        : 'border-hairline bg-elevated text-ink-primary hover:border-accent'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setFineTuneOpen((open) => !open)}
              className="self-start font-ui text-uiXs font-medium text-accent hover:opacity-80"
            >
              {fineTuneOpen ? 'Hide fine-tune steppers' : 'Fine-tune hour or minute'}
            </button>

            {fineTuneOpen && (
              <div className="flex gap-xl">
                <Stepper label="Hour" onMinus={() => stepTime('hour', -1)} onPlus={() => stepTime('hour', 1)} />
                <Stepper label="Minute" onMinus={() => stepTime('minute', -5)} onPlus={() => stepTime('minute', 5)} />
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-sm">
              <input
                type="checkbox"
                checked={schedule?.withPromise ?? true}
                onChange={(e) => void setSchedule({ withPromise: e.target.checked })}
              />
              <span className="font-ui text-uiXs text-ink-primary">Include today’s promise</span>
            </label>

            {blocked && (
              <p role="status" className="font-ui text-uiXs leading-relaxed text-ink-secondary">
                {permission === 'unsupported'
                  ? 'This computer cannot show reminders yet. Your time is saved.'
                  : 'Windows is not allowing notifications from Breath & Word, so this reminder cannot reach you yet. Turn them on in Settings › System › Notifications.'}
              </p>
            )}
            {reminderError !== null && (
              <p role="alert" className="font-ui text-uiXs text-ink-secondary">{reminderError.userMessage}</p>
            )}
          </div>

          <div className={CARD}>
            <button
              type="button"
              onClick={() => setEsvOpen((open) => !open)}
              className="flex w-full items-center justify-between gap-md text-left"
            >
              <div>
                <span className={SECTION_LABEL}>Offline ESV cache</span>
                <p className="font-ui text-uiXs text-ink-secondary">
                  {cachedVerses === null
                    ? 'Checking cache…'
                    : `${cachedVerses} / ${ESV_CACHE_MAX_VERSES} cached verses`}
                </p>
              </div>
              <span className="font-ui text-uiXs font-medium text-accent">
                {esvOpen ? 'Hide' : 'Manage'}
              </span>
            </button>

            {esvOpen && (
              <div className="flex flex-col gap-sm border-t border-hairline pt-md">
                <p className="font-ui text-uiXs leading-relaxed text-ink-secondary">
                  ESV passages are held briefly for offline comfort and evicted oldest-first when the cap is reached.
                </p>
                {notice !== null && <p className="font-ui text-uiXs text-accent">{notice}</p>}
                <div className="flex gap-sm">
                  <button type="button" onClick={() => void pruneCache()} className={OUTLINE}>
                    Clear expired
                  </button>
                  <button type="button" onClick={() => void clearCache()} className={OUTLINE}>
                    Clear all
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface StepperProps {
  readonly label: string;
  readonly onMinus: () => void;
  readonly onPlus: () => void;
}

function Stepper({ label, onMinus, onPlus }: StepperProps) {
  return (
    <div className="flex flex-col gap-xs">
      <span className={SECTION_LABEL}>{label}</span>
      <div className="flex gap-xs">
        <button type="button" onClick={onMinus} aria-label={`Decrease ${label}`} className={OUTLINE}>
          −
        </button>
        <button type="button" onClick={onPlus} aria-label={`Increase ${label}`} className={OUTLINE}>
          +
        </button>
      </div>
    </div>
  );
}
