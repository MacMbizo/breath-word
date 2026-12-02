// FR-201 / FR-503 / FR-505 — keep a promise in a prayer pool in two clicks: Keep → Keep in <pool>.
import { useEffect, useState } from 'react';

import {
  circumstancePoolTitle,
  findOrCreatePool,
  keepCircumstancePromise,
  POOL_TITLE_MAX,
  poolForCircumstance,
  type PrayerPoolView,
  type SignalCircumstance,
} from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { CHIP, CHIP_OFF, CHIP_ON, LABEL, PRIMARY } from './promiseStyles';
import { Icon } from './shell/Icon';
import { useCurrentUserId } from './study/useCurrentUserId';
import { useCoreStore } from './useCoreStore';

export interface KeepablePromise {
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly passageReference: string;
  readonly text: string | null;
}

/** Keep → Keep in <pool>: the circumstance's pool is preselected (or offered as new). */
export function KeepPromiseDialog({
  circumstance,
  promise,
  translationCode,
  onClose,
  onKept,
}: {
  circumstance: Pick<SignalCircumstance, 'label' | 'poolCategory'>;
  promise: KeepablePromise;
  translationCode: string;
  onClose: () => void;
  onKept: (pool: PrayerPoolView) => void;
}) {
  const runtime = useCoreRuntime();
  const userId = useCurrentUserId();
  const { pools, poolsStatus } = useCoreStore(runtime.stores.prayer);
  /** `undefined` = not chosen yet (use the suggestion); `null` = a new pool. */
  const [chosen, setChosen] = useState<PrayerPoolView | null | undefined>(undefined);
  /** The user's own pool name while they are naming one; `null` = a listed pool is chosen. */
  const [ownName, setOwnName] = useState<string | null>(null);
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
  const targetTitle = ownName !== null ? ownName.trim() : target === null ? newTitle : target.title;
  const ready = userId !== null && !saving && targetTitle !== '';
  const choose = (pool: PrayerPoolView | null) => {
    setChosen(pool);
    setOwnName(null);
  };

  const keep = async () => {
    if (!ready || userId === null) return;
    setSaving(true);
    setFailed(false);
    const store = runtime.stores.prayer.getState();
    const own = ownName === null ? null : await findOrCreatePool(store, userId, pools, ownName);
    if (ownName !== null && own === null) {
      setSaving(false);
      setFailed(true);
      return;
    }
    const pool = await keepCircumstancePromise(store, {
      userId,
      circumstance,
      pool: own ?? target,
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
          <h2 className="font-display text-[26px] font-semibold leading-tight text-ink-primary [font-variant-numeric:lining-nums]">{`Keep ${promise.passageReference}`}</h2>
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
              <button type="button" role="radio" aria-checked={ownName === null && target === null} onClick={() => choose(null)} className={`${CHIP} ${ownName === null && target === null ? CHIP_ON : CHIP_OFF}`}>
                {`New: ${newTitle}`}
              </button>
            )}
            {writable.map((pool) => (
              <button
                key={pool.id}
                type="button"
                role="radio"
                aria-checked={ownName === null && target?.id === pool.id}
                onClick={() => choose(pool)}
                className={`${CHIP} ${ownName === null && target?.id === pool.id ? CHIP_ON : CHIP_OFF}`}
              >
                {pool.title}
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={ownName !== null}
              onClick={() => setOwnName((name) => name ?? '')}
              className={`${CHIP} ${ownName !== null ? CHIP_ON : CHIP_OFF}`}
            >
              Name your own
            </button>
          </div>
        )}
        {ownName !== null && (
          <input
            autoFocus
            value={ownName}
            maxLength={POOL_TITLE_MAX}
            onChange={(event) => setOwnName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void keep();
            }}
            placeholder="My sister’s healing"
            aria-label="Name of your prayer pool"
            className="h-11 rounded-pill border border-hairline bg-canvas px-lg font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
          />
        )}
        {failed && <p className="font-ui text-uiSm text-ink-primary">That promise could not be kept. Please try again.</p>}
        <button type="button" onClick={() => void keep()} disabled={!ready} className={PRIMARY}>
          {saving ? 'Keeping…' : targetTitle === '' ? 'Keep' : `Keep in ${targetTitle}`}
        </button>
      </div>
    </div>
  );
}
