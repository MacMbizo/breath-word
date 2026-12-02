// FR-203 — Prayer Rotation Deck & Peak-End Closing Sanctuary (desktop).
// Preserves Framer Motion compositor drag/tilt physics & Reduced Motion fallback (AGENTS.md rule 6).
// Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';

import type { PrayerPoolView } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './shell/Icon';
import { EmptyStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

const SESSION_SECONDS = 5 * 60;
const SWIPE_THRESHOLD = 110;
const CARD_EXIT = 640;
const MAX_TILT_DEG = 12;

type SwipeDirection = 'prayed' | 'skipped';

const PRIMARY =
  'rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-medium text-ink-on-accent transition hover:opacity-90 disabled:opacity-40';
const OUTLINE =
  'rounded-pill border border-hairline bg-elevated px-lg py-sm font-ui text-uiSm text-ink-primary transition hover:border-accent disabled:opacity-40';

export interface PromiseSession {
  readonly firstItemId?: string;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

export function PrayerSessionView({ promises, onDone }: { promises?: PromiseSession; onDone?: () => void } = {}) {
  const runtime = useCoreRuntime();
  const { pools, poolsStatus, rotationQueue } = useCoreStore(runtime.stores.prayer);

  const [userId, setUserId] = useState<string | null>(null);
  const [poolId, setPoolId] = useState<string | null>(null);
  const [phase, setPhase] = useState<'choose' | 'loading' | 'active'>(promises === undefined ? 'choose' : 'loading');
  const [index, setIndex] = useState(0);
  const [prayed, setPrayed] = useState(0);
  const [lastPrayedItemId, setLastPrayedItemId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(SESSION_SECONDS);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [testimony, setTestimony] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testimonySaved, setTestimonySaved] = useState(false);

  useEffect(() => {
    void runtime.repositories.identity.getOrCreateCurrentUserId().then(setUserId);
  }, [runtime]);

  useEffect(() => {
    if (userId === null) return;
    void runtime.stores.prayer.getState().loadPools(userId);
  }, [userId, runtime]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const current = phase === 'active' ? rotationQueue[index] : undefined;
  const finished = phase === 'active' && (current === undefined || secondsLeft === 0);
  const emptyQueue = finished && rotationQueue.length === 0;

  useEffect(() => {
    if (!finished || !running) return;
    setRunning(false);
    if (rotationQueue.length === 0) return;
    void runtime.repositories.prayerEngine.logSession({
      userId: userId ?? 'guest',
      framework: 'DECK',
      durationSeconds: Math.max(1, SESSION_SECONDS - secondsLeft),
      ...(poolId === null ? {} : { poolId }),
    });
  }, [finished, running, rotationQueue, secondsLeft, runtime, userId, poolId]);

  const begin = useCallback(
    async (id: string | null, firstItemId?: string) => {
      if (userId === null) return;
      setPoolId(id);
      setPhase('loading');
      const prayer = runtime.stores.prayer.getState();
      if (id === null) await prayer.loadPromiseQueue(userId, firstItemId);
      else await Promise.all([prayer.openPool(userId, id), prayer.loadRotationQueue(userId, id)]);
      setIndex(0);
      setPrayed(0);
      setLastPrayedItemId(null);
      setTestimonySaved(false);
      setSecondsLeft(SESSION_SECONDS);
      setRunning(true);
      setPhase('active');
    },
    [userId, runtime],
  );

  const promiseSession = promises !== undefined;
  const firstItemId = promises?.firstItemId;
  useEffect(() => {
    if (promiseSession) void begin(null, firstItemId);
  }, [promiseSession, firstItemId, begin]);

  const advance = useCallback(
    (direction: SwipeDirection) => {
      const item = rotationQueue[index];
      if (direction === 'prayed' && userId !== null && item !== undefined) {
        void runtime.stores.prayer.getState().recordPray(userId, item.itemId, item.poolId);
        setPrayed((value) => value + 1);
        setLastPrayedItemId(item.itemId);
      }
      setIndex((value) => value + 1);
    },
    [rotationQueue, index, userId, runtime],
  );

  const answeringItem = useMemo(
    () => rotationQueue.find((item) => item.itemId === answeringId) ?? null,
    [rotationQueue, answeringId],
  );

  const submitTestimony = useCallback(async () => {
    if (userId === null || answeringItem === null) return;
    const wasActiveCard = current?.itemId === answeringItem.itemId && !finished;
    const note = testimony.trim();
    const saved = await runtime.stores.prayer
      .getState()
      .markAnswered(userId, answeringItem.itemId, answeringItem.poolId, note === '' ? undefined : note);
    setSaveError(saved ? null : (runtime.stores.prayer.getState().itemsError?.userMessage ?? null));
    if (!saved) return;
    setAnsweringId(null);
    setTestimony('');
    setTestimonySaved(true);
    if (wasActiveCard) {
      setPrayed((value) => value + 1);
      setLastPrayedItemId(answeringItem.itemId);
      setIndex((value) => value + 1);
    }
  }, [userId, answeringItem, current, finished, testimony, runtime]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const clock = `${minutes}:${seconds.toString().padStart(2, '0')}`;
  const elapsedSeconds = Math.max(1, SESSION_SECONDS - secondsLeft);
  const peakEndTargetId = lastPrayedItemId ?? rotationQueue[0]?.itemId ?? null;

  const resetToPools = () => {
    if (onDone !== undefined) {
      onDone();
      return;
    }
    setPoolId(null);
    setPhase('choose');
    setIndex(0);
    setSecondsLeft(SESSION_SECONDS);
  };

  return (
    <section className="mx-auto flex h-full max-w-3xl flex-col gap-md overflow-hidden py-sm">
      <header className="flex items-center justify-between gap-md">
        <div>
          <span className="font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary">
            {promiseSession ? 'Your promises' : '5-Minute Session'}
          </span>
          {phase === 'active' && !emptyQueue && (
            <p aria-live="polite" className="font-ui text-uiXs text-ink-secondary">
              {finished
                ? `${formatDuration(elapsedSeconds)} · Complete`
                : `${clock} remaining · Card ${Math.min(index + 1, rotationQueue.length)} of ${rotationQueue.length}`}
            </p>
          )}
        </div>
        {phase === 'active' && !finished && (
          <button
            type="button"
            onClick={() => setRunning((value) => !value)}
            className="rounded-pill border border-hairline bg-surface px-md py-xs font-ui text-uiXs font-medium text-ink-primary hover:border-accent"
          >
            {running ? 'Pause' : 'Resume'}
          </button>
        )}
      </header>

      <OfflineBanner />

      {phase === 'choose' && (
        <div className="flex flex-1 flex-col gap-sm overflow-y-auto pr-xs">
          <h2 className="font-display text-4xl font-normal text-ink-primary">Sanctuary Deck</h2>
          <p className="font-ui text-uiSm text-ink-secondary">
            Choose a pool to begin a 5-minute guided prayer rotation.
          </p>
          {poolsStatus === 'loading' ? (
            <div className="flex flex-col gap-sm">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
          ) : pools.length === 0 ? (
            <EmptyStateCard
              icon="pray"
              tone="wash"
              title="No prayer pools yet"
              body="Create a pool and capture a passage from the Reader to begin a guided rotation."
            />
          ) : (
            <div className="flex flex-col gap-sm">
              {pools.map((pool) => (
                <PoolButton key={pool.id} pool={pool} onPress={() => void begin(pool.id)} />
              ))}
            </div>
          )}
        </div>
      )}

      {phase === 'loading' && (
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xl">
            <SkeletonCard lines={4} />
          </div>
        </div>
      )}

      {!finished && current !== undefined && (
        <div className="flex flex-1 items-center justify-center">
          <DeckCard
            key={current.itemId}
            reference={current.passageReference}
            text={current.capturedText}
            note={current.userNotes}
            prayCount={current.prayCount}
            onSwiped={advance}
            onAnswer={() => {
              setSaveError(null);
              setAnsweringId(current.itemId);
            }}
          />
        </div>
      )}

      {emptyQueue && (
        <div className="flex flex-1 items-center justify-center">
          <EmptyStateCard
            icon="pray"
            tone="wash"
            title="Nothing queued to pray"
            body="Every passage in this collection is either archived or needs a captured verse first."
            actionLabel={onDone !== undefined ? 'Return' : 'Choose another pool'}
            onAction={resetToPools}
          />
        </div>
      )}

      {finished && !emptyQueue && (
        <div className="flex flex-1 flex-col items-center justify-center gap-md text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-accent bg-accent-wash">
            <Icon name="sparkle" size={26} className="text-accent" />
          </div>
          <span className="font-ui text-uiXs font-semibold uppercase tracking-wider text-accent">
            {`${formatDuration(elapsedSeconds)} · Sanctuary Complete`}
          </span>
          <h2 className="font-display text-4xl font-normal text-ink-primary">
            {`${prayed} ${prayed === 1 ? 'promise' : 'promises'} prayed`}
          </h2>
          <p className="max-w-sm font-scripture text-uiMd leading-relaxed text-ink-secondary">
            Nothing to catch up on. Carry this stillness into the rest of your day.
          </p>
          <div className="mt-xs flex w-full max-w-sm flex-col gap-sm">
            <button type="button" onClick={resetToPools} className={`w-full py-md ${PRIMARY}`}>
              {onDone !== undefined ? 'Return to Today’s Promise' : 'Done'}
            </button>
            {peakEndTargetId !== null && !testimonySaved && (
              <button
                type="button"
                onClick={() => {
                  setSaveError(null);
                  setAnsweringId(peakEndTargetId);
                }}
                className="inline-flex w-full items-center justify-center gap-xs rounded-pill border border-hairline-strong bg-surface px-xl py-sm font-ui text-uiSm font-medium text-ink-primary transition hover:border-accent"
              >
                <Icon name="lock" size={14} className="text-ink-primary" />
                <span>Record a testimony</span>
              </button>
            )}
            {testimonySaved && (
              <p className="font-ui text-uiXs text-accent">
                Testimony encrypted and saved to your vault.
              </p>
            )}
          </div>
        </div>
      )}

      {answeringId !== null && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-lg backdrop-blur-sm"
          style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Mark answered"
          onClick={() => setAnsweringId(null)}
        >
          <div
            className="flex w-full max-w-lg flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-3xl font-normal text-ink-primary">Mark answered</h3>
            <p className="font-ui text-uiSm text-ink-secondary">
              Add a testimony to remember how God answered. It is stored encrypted in your private vault.
            </p>
            <textarea
              className="min-h-24 resize-y rounded-md border border-hairline-strong bg-canvas px-md py-sm font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
              value={testimony}
              onChange={(e) => setTestimony(e.target.value)}
              placeholder="What happened?"
            />
            {saveError !== null && (
              <p role="alert" className="font-ui text-uiSm text-ink-red">
                {saveError}
              </p>
            )}
            <div className="flex justify-end gap-sm">
              <button type="button" onClick={() => setAnsweringId(null)} className={OUTLINE}>
                Cancel
              </button>
              <button type="button" onClick={() => void submitTestimony()} className={PRIMARY}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function PoolButton({ pool, onPress }: { pool: PrayerPoolView; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="flex flex-col items-start gap-xxs rounded-lg border border-hairline bg-surface px-lg py-md text-left transition hover:border-accent"
    >
      <span className="font-ui text-uiSm font-semibold text-ink-primary">{pool.title}</span>
      <span className="font-ui text-uiXs text-ink-secondary">{`${pool.activeItemsCount} to pray`}</span>
    </button>
  );
}

interface DeckCardProps {
  readonly reference: string;
  readonly text: string;
  readonly note?: string;
  readonly prayCount: number;
  readonly onSwiped: (direction: SwipeDirection) => void;
  readonly onAnswer: () => void;
}

function DeckCard({ reference, text, note, prayCount, onSwiped, onAnswer }: DeckCardProps) {
  const reduceMotion = useReducedMotion() === true;
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-CARD_EXIT, 0, CARD_EXIT], [-MAX_TILT_DEG, 0, MAX_TILT_DEG]);

  const commit = useCallback(
    (direction: SwipeDirection) => {
      const target = direction === 'prayed' ? CARD_EXIT : -CARD_EXIT;
      void animate(x, target, { duration: reduceMotion ? 0 : 0.22 }).then(() => onSwiped(direction));
    },
    [x, reduceMotion, onSwiped],
  );

  return (
    <div className="flex w-full max-w-xl flex-col gap-md">
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.2}
        style={{ x, rotate: reduceMotion ? 0 : rotate }}
        onDragEnd={(_, info) => {
          if (info.offset.x > SWIPE_THRESHOLD) commit('prayed');
          else if (info.offset.x < -SWIPE_THRESHOLD) commit('skipped');
        }}
        className="flex cursor-grab flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-lg active:cursor-grabbing"
      >
        <div className="flex items-center justify-between gap-sm">
          <span className="font-ui text-uiSm font-semibold text-accent">{reference}</span>
          <span className="font-ui text-uiXs text-ink-secondary">{`Prayed ${prayCount}×`}</span>
        </div>
        <p className="font-scripture text-scriptureDefault text-ink-primary" style={{ lineHeight: 1.72 }}>
          {text}
        </p>
        {note !== undefined && note !== '' && (
          <div className="flex items-start gap-xs rounded-md border border-hairline bg-sunken p-md font-ui text-uiXs text-ink-secondary">
            <Icon name="lock" size={13} className="mt-xxs shrink-0 text-accent" />
            <span>{note}</span>
          </div>
        )}
      </motion.div>

      <div className="flex flex-col gap-sm">
        <button type="button" onClick={() => commit('prayed')} className={`w-full py-md ${PRIMARY}`}>
          Amen, prayed →
        </button>
        <div className="grid grid-cols-2 gap-sm">
          <button type="button" onClick={() => commit('skipped')} className={OUTLINE}>
            Skip for now
          </button>
          <button type="button" onClick={onAnswer} className={OUTLINE}>
            Mark answered
          </button>
        </div>
      </div>
    </div>
  );
}
