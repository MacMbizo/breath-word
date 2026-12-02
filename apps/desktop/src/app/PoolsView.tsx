// FR-202 / FR-203 — Categorized prayer pools (desktop) — redesigned with Active/Archived
// filter, Undo toast, translucent dialogs, and 6-point states. Zero SQL (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AppError,
  AsyncStatus,
  PrayerCategory,
  PrayerPoolItemView,
  PrayerPoolView,
  PoolVisibility,
} from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './shell/Icon';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard, UndoToast } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

const CATEGORIES: readonly PrayerCategory[] = [
  'ANXIETY',
  'GUIDANCE',
  'THANKSGIVING',
  'FAMILY',
  'FINANCE',
  'HEALING',
  'CUSTOM',
];

const CATEGORY_LABELS: Record<PrayerCategory, string> = {
  ANXIETY: 'Anxiety',
  GUIDANCE: 'Guidance',
  THANKSGIVING: 'Thanksgiving',
  FAMILY: 'Family',
  FINANCE: 'Finance',
  HEALING: 'Healing',
  CUSTOM: 'Custom',
};

const FIELD =
  'rounded-md border border-hairline-strong bg-canvas px-md py-sm font-ui text-uiSm text-ink-primary outline-none focus:border-accent';
const PRIMARY =
  'rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-medium text-ink-on-accent transition hover:opacity-90 disabled:opacity-40';
const OUTLINE =
  'rounded-pill border border-hairline bg-elevated px-lg py-sm font-ui text-uiSm text-ink-primary transition hover:border-accent disabled:opacity-40';
const CARD = 'flex flex-col gap-sm rounded-lg border border-hairline bg-surface p-lg';
const SECTION_LABEL = 'font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary';

interface UndoAction {
  readonly label: string;
  readonly revert: () => Promise<void>;
}

function ChipRow<T extends string>({
  options,
  selected,
  labelFor,
  onSelect,
}: {
  options: readonly T[];
  selected: T;
  labelFor: (value: T) => string;
  onSelect: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-sm">
      {options.map((option) => {
        const active = option === selected;
        return (
          <button
            key={option}
            type="button"
            onClick={() => onSelect(option)}
            className={`rounded-pill border px-lg py-sm font-ui text-uiSm transition ${
              active
                ? 'border-transparent bg-accent text-ink-on-accent'
                : 'border-hairline text-ink-primary hover:border-accent'
            }`}
          >
            {labelFor(option)}
          </button>
        );
      })}
    </div>
  );
}

export function PoolsView() {
  const runtime = useCoreRuntime();
  const {
    pools,
    poolsStatus,
    poolsError,
    activePoolId,
    items,
    itemsStatus,
    itemsError,
    joinAvailable,
    joinStatus,
    joinError,
    shareCodeStatus,
    shareCodeError,
  } = useCoreStore(runtime.stores.prayer);

  const [userId, setUserId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [noteTarget, setNoteTarget] = useState<PrayerPoolItemView | null>(null);
  const [freshShareCode, setFreshShareCode] = useState<string | null>(null);
  const [itemFilter, setItemFilter] = useState<'active' | 'archived'>('active');
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);

  useEffect(() => {
    void runtime.repositories.identity.getOrCreateCurrentUserId().then(setUserId);
  }, [runtime]);

  useEffect(() => {
    setFreshShareCode(null);
    setItemFilter('active');
  }, [activePoolId]);

  const reloadPools = useCallback(() => {
    if (userId !== null) void runtime.stores.prayer.getState().loadPools(userId);
  }, [runtime, userId]);

  useEffect(() => {
    reloadPools();
  }, [reloadPools]);

  const activePool = useMemo(
    () => pools.find((pool) => pool.id === activePoolId) ?? null,
    [pools, activePoolId],
  );

  const activeItems = useMemo(() => items.filter((it) => !it.isArchived), [items]);
  const archivedItems = useMemo(() => items.filter((it) => it.isArchived), [items]);
  const visibleItems = itemFilter === 'active' ? activeItems : archivedItems;

  const openPool = useCallback(
    (poolId: string) => {
      if (userId !== null) void runtime.stores.prayer.getState().openPool(userId, poolId);
    },
    [runtime, userId],
  );

  const closePool = useCallback(() => {
    runtime.stores.prayer.setState({ activePoolId: null, items: [], itemsStatus: 'idle' });
    reloadPools();
  }, [runtime, reloadPools]);

  const createPool = useCallback(
    async (input: { title: string; category: PrayerCategory; visibility: PoolVisibility }) => {
      if (userId === null) return;
      await runtime.stores.prayer.getState().createPool({
        ownerUserId: userId,
        title: input.title,
        category: input.category,
        visibility: input.visibility,
      });
      setCreateOpen(false);
    },
    [runtime, userId],
  );

  const joinPool = useCallback(
    async (code: string) => {
      if (userId === null) return;
      const joined = await runtime.stores.prayer.getState().joinPool(userId, code);
      if (joined !== null) setJoinOpen(false);
    },
    [runtime, userId],
  );

  const generateShareCode = useCallback(
    async (poolId: string) => {
      if (userId === null) return;
      const code = await runtime.stores.prayer.getState().rotateShareCode(userId, poolId);
      if (code !== null) setFreshShareCode(code);
    },
    [runtime, userId],
  );

  const copyShareCode = useCallback(async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard may be denied; code stays selectable.
    }
  }, []);

  const act = useCallback(
    async (item: PrayerPoolItemView, action: 'pray' | 'archive' | 'answer') => {
      if (userId === null) return;
      const store = runtime.stores.prayer.getState();
      if (action === 'pray') {
        const previousLastPrayedAt = item.lastPrayedAt;
        await store.recordPray(userId, item.itemId, item.poolId);
        setUndoAction({
          label: `Prayed ${item.passageReference}`,
          revert: () => store.undoPray(userId, item.itemId, item.poolId, previousLastPrayedAt),
        });
      } else if (action === 'archive') {
        const nextArchived = !item.isArchived;
        await store.setArchived(userId, item.itemId, item.poolId, nextArchived);
        setUndoAction({
          label: `${nextArchived ? 'Archived' : 'Restored'} ${item.passageReference}`,
          revert: () => store.setArchived(userId, item.itemId, item.poolId, !nextArchived),
        });
      } else if (action === 'answer') {
        const ok = await store.markAnswered(userId, item.itemId, item.poolId);
        if (ok) {
          setUndoAction({
            label: `Marked ${item.passageReference} answered`,
            revert: () => store.unmarkAnswered(userId, item.itemId, item.poolId),
          });
        }
      }
    },
    [runtime, userId],
  );

  const saveNote = useCallback(
    async (note: string) => {
      if (userId === null || noteTarget === null) return;
      const saved = await runtime.stores.prayer
        .getState()
        .setNote(userId, noteTarget.itemId, noteTarget.poolId, note);
      if (saved) setNoteTarget(null);
    },
    [runtime, userId, noteTarget],
  );

  return (
    <section className="mx-auto flex h-full max-w-4xl flex-col gap-md overflow-hidden py-sm">
      <header className="flex flex-wrap items-center justify-between gap-md">
        <h2 className="font-display text-4xl font-normal text-ink-primary">
          {activePool === null ? 'Prayer Pools' : activePool.title}
        </h2>
        {activePool === null ? (
          <div className="flex items-center gap-sm">
            {joinAvailable && (
              <button type="button" onClick={() => setJoinOpen(true)} className={OUTLINE}>
                Join by code
              </button>
            )}
            <button type="button" onClick={() => setCreateOpen(true)} className={PRIMARY}>
              New pool
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-sm">
            <div
              role="tablist"
              aria-label="Filter pool items"
              className="inline-flex rounded-pill border border-hairline bg-sunken p-xxs"
            >
              {(
                [
                  ['active', `Active (${activeItems.length})`],
                  ['archived', `Archived (${archivedItems.length})`],
                ] as const
              ).map(([val, lbl]) => {
                const active = itemFilter === val;
                return (
                  <button
                    key={val}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setItemFilter(val)}
                    className={`rounded-pill px-md py-xxs font-ui text-uiXs font-medium transition ${
                      active ? 'bg-surface text-ink-primary shadow-sm' : 'text-ink-secondary'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={closePool} className={OUTLINE}>
              All pools
            </button>
          </div>
        )}
      </header>

      <OfflineBanner />

      <div className="flex-1 overflow-y-auto pr-xs">
        <div className="flex flex-col gap-md pb-lg">
          {activePool === null ? (
            <>
              {poolsStatus === 'loading' ? (
                <>
                  <SkeletonCard lines={2} />
                  <SkeletonCard lines={2} />
                  <SkeletonCard lines={2} />
                </>
              ) : poolsError !== null ? (
                <ErrorStateCard
                  title="Couldn’t load pools"
                  body={poolsError.userMessage}
                  retryLabel="Retry"
                  onRetry={reloadPools}
                />
              ) : pools.length === 0 ? (
                <EmptyStateCard
                  icon="pray"
                  tone="wash"
                  title="Begin a prayer pool"
                  body="Gather passages for anxiety, guidance, or your church group. Personal notes stay encrypted on your device."
                  actionLabel="Create your first pool"
                  onAction={() => setCreateOpen(true)}
                />
              ) : (
                pools.map((pool) => <PoolCard key={pool.id} pool={pool} onOpen={openPool} />)
              )}
            </>
          ) : (
            <>
              {activePool.userRole === 'OWNER' && (
                <ShareCodePanel
                  code={freshShareCode ?? activePool.shareCode ?? null}
                  status={shareCodeStatus}
                  error={shareCodeError}
                  onGenerate={() => void generateShareCode(activePool.id)}
                  onCopy={(code) => void copyShareCode(code)}
                />
              )}
              {itemsStatus === 'loading' ? (
                <>
                  <SkeletonCard lines={3} />
                  <SkeletonCard lines={3} />
                </>
              ) : itemsError !== null ? (
                <ErrorStateCard
                  title="Couldn’t load passages"
                  body={itemsError.userMessage}
                  retryLabel="Retry"
                  onRetry={() => openPool(activePool.id)}
                />
              ) : visibleItems.length === 0 ? (
                <EmptyStateCard
                  icon="pray"
                  tone="wash"
                  title={itemFilter === 'active' ? 'No active passages yet' : 'No archived passages'}
                  body={
                    itemFilter === 'active'
                      ? 'Select any verse in the Reader and choose Capture to gather it into this pool.'
                      : 'Passages you archive rest here out of the active rotation.'
                  }
                />
              ) : (
                visibleItems.map((item) => (
                  <ItemCard
                    key={item.itemId}
                    item={item}
                    onPray={() => void act(item, 'pray')}
                    onAnswer={() => void act(item, 'answer')}
                    onArchive={() => void act(item, 'archive')}
                    onEditNote={() => setNoteTarget(item)}
                  />
                ))
              )}
            </>
          )}
        </div>
      </div>

      {undoAction !== null && (
        <UndoToast
          label={undoAction.label}
          onDismiss={() => setUndoAction(null)}
          onUndo={() => {
            const revert = undoAction.revert;
            setUndoAction(null);
            void revert();
          }}
        />
      )}

      {createOpen && (
        <CreatePoolDialog
          onClose={() => setCreateOpen(false)}
          onCreate={(input) => void createPool(input)}
        />
      )}
      {joinOpen && (
        <JoinPoolDialog
          status={joinStatus}
          error={joinError}
          onClose={() => setJoinOpen(false)}
          onJoin={(code) => void joinPool(code)}
        />
      )}
      {noteTarget !== null && (
        <NoteDialog
          item={noteTarget}
          error={itemsError?.userMessage ?? null}
          onClose={() => setNoteTarget(null)}
          onSave={(note) => void saveNote(note)}
        />
      )}
    </section>
  );
}

function PoolCard({ pool, onOpen }: { pool: PrayerPoolView; onOpen: (id: string) => void }) {
  const shared = pool.visibility === 'SHARED';
  return (
    <button
      type="button"
      onClick={() => onOpen(pool.id)}
      className={`${CARD} items-start text-left transition hover:border-accent`}
    >
      <span className="flex w-full items-center justify-between gap-sm">
        <span className="font-ui text-uiMd font-semibold text-ink-primary">{pool.title}</span>
        <span
          className={`rounded-pill px-md py-xxs font-ui text-uiXs font-medium ${
            shared ? 'bg-accent-wash text-accent-on-wash' : 'bg-elevated text-ink-secondary'
          }`}
        >
          {shared ? `Shared · ${pool.memberCount}` : 'Private'}
        </span>
      </span>
      <span className="font-ui text-uiXs text-ink-secondary">
        {`${CATEGORY_LABELS[pool.category]} · ${pool.activeItemsCount} to pray · ${pool.answeredItemsCount} answered`}
      </span>
    </button>
  );
}

function ItemCard({
  item,
  onPray,
  onAnswer,
  onArchive,
  onEditNote,
}: {
  item: PrayerPoolItemView;
  onPray: () => void;
  onAnswer: () => void;
  onArchive: () => void;
  onEditNote: () => void;
}) {
  const answered = item.answeredAt !== undefined;
  return (
    <article className={CARD}>
      <div className="flex items-center justify-between gap-sm">
        <span className="font-ui text-uiSm font-semibold text-ink-primary">
          {item.passageReference}
        </span>
        <span
          className={`rounded-pill px-md py-xxs font-ui text-uiXs font-medium ${
            answered ? 'bg-accent-wash text-accent-on-wash' : 'bg-elevated text-ink-secondary'
          }`}
        >
          {answered ? 'Answered' : `Prayed ${item.prayCount}×`}
        </span>
      </div>
      <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{item.capturedText}</p>
      {item.userNotes !== undefined && item.userNotes.length > 0 && (
        <div className="flex items-center gap-xs font-ui text-uiXs text-ink-secondary">
          <Icon name="lock" size={13} className="shrink-0 text-accent" />
          <span>{item.userNotes}</span>
        </div>
      )}
      <div className="mt-xs flex flex-wrap gap-xs">
        <button
          type="button"
          onClick={onPray}
          className="rounded-pill bg-accent px-lg py-xs font-ui text-uiXs font-semibold text-ink-on-accent transition hover:opacity-90"
        >
          Pray
        </button>
        <ActionChip
          label={item.userNotes === undefined || item.userNotes === '' ? 'Add note' : 'Edit note'}
          onPress={onEditNote}
        />
        <ActionChip
          label={answered ? 'Answered ✓' : 'Mark answered'}
          onPress={onAnswer}
          disabled={answered}
        />
        <button
          type="button"
          onClick={onArchive}
          className="inline-flex items-center gap-xxs rounded-pill border border-hairline bg-surface px-md py-xs font-ui text-uiXs font-medium text-ink-secondary transition hover:border-accent hover:text-ink-primary"
        >
          <Icon name="archive" size={13} />
          <span>{item.isArchived ? 'Restore' : 'Archive'}</span>
        </button>
      </div>
    </article>
  );
}

function ShareCodePanel({
  code,
  status,
  error,
  onGenerate,
  onCopy,
}: {
  code: string | null;
  status: AsyncStatus;
  error: AppError | null;
  onGenerate: () => void;
  onCopy: (code: string) => void;
}) {
  const busy = status === 'loading';
  return (
    <div className="flex flex-col gap-sm rounded-lg border border-accent bg-surface p-lg">
      <span className={SECTION_LABEL}>Share code</span>
      {code !== null ? (
        <>
          <p
            aria-label={`Share code ${code}`}
            className="select-all font-ui text-uiLg font-semibold tracking-widest text-ink-primary"
          >
            {code}
          </p>
          <p className="font-ui text-uiXs text-ink-secondary">
            Anyone with this 8-character code can join and see this pool’s passages.
          </p>
          <div className="flex flex-wrap gap-sm">
            <ActionChip label="Copy code" onPress={() => onCopy(code)} />
            <ActionChip
              label={busy ? 'Working…' : 'New code'}
              onPress={onGenerate}
              disabled={busy}
            />
          </div>
        </>
      ) : (
        <>
          <p className="font-ui text-uiXs text-ink-secondary">
            Create a code so others can join this pool.
          </p>
          <button type="button" onClick={onGenerate} disabled={busy} className={`self-start ${PRIMARY}`}>
            {busy ? 'Creating…' : 'Create share code'}
          </button>
        </>
      )}
      {error !== null && (
        <p className="font-ui text-uiSm text-ink-red" role="alert">
          {error.userMessage}
        </p>
      )}
    </div>
  );
}

function ActionChip({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled === true}
      className="rounded-pill border border-hairline bg-surface px-md py-xs font-ui text-uiXs font-medium text-ink-primary transition hover:border-accent disabled:opacity-40"
    >
      {label}
    </button>
  );
}

function CreatePoolDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (input: { title: string; category: PrayerCategory; visibility: PoolVisibility }) => void;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PrayerCategory>('GUIDANCE');
  const [visibility, setVisibility] = useState<PoolVisibility>('PRIVATE');
  const canCreate = title.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-lg backdrop-blur-sm"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
      role="dialog"
      aria-modal="true"
      aria-label="New pool"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-lg flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-3xl font-normal text-ink-primary">New pool</h3>
          <button type="button" onClick={onClose} className={OUTLINE}>
            Close
          </button>
        </div>
        <label className="flex flex-col gap-xxs">
          <span className={SECTION_LABEL}>Name</span>
          <input
            className={FIELD}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Pool name"
          />
        </label>
        <div className="flex flex-col gap-xxs">
          <span className={SECTION_LABEL}>Category</span>
          <ChipRow
            options={CATEGORIES}
            selected={category}
            labelFor={(value) => CATEGORY_LABELS[value]}
            onSelect={setCategory}
          />
        </div>
        <div className="flex flex-col gap-xxs">
          <span className={SECTION_LABEL}>Visibility</span>
          <ChipRow
            options={['PRIVATE', 'SHARED'] as const}
            selected={visibility}
            labelFor={(value) => (value === 'SHARED' ? 'Shared' : 'Private')}
            onSelect={setVisibility}
          />
        </div>
        <button
          type="button"
          onClick={() => onCreate({ title: title.trim(), category, visibility })}
          disabled={!canCreate}
          className={PRIMARY}
        >
          Create pool
        </button>
      </div>
    </div>
  );
}

function JoinPoolDialog({
  status,
  error,
  onClose,
  onJoin,
}: {
  status: AsyncStatus;
  error: AppError | null;
  onClose: () => void;
  onJoin: (code: string) => void;
}) {
  const [code, setCode] = useState('');
  const submitting = status === 'loading';
  const canSubmit = code.trim().length > 0 && !submitting;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-lg backdrop-blur-sm"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Join a pool"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-lg flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-3xl font-normal text-ink-primary">Join a pool</h3>
          <button type="button" onClick={onClose} className={OUTLINE}>
            Close
          </button>
        </div>
        <p className="font-ui text-uiSm text-ink-secondary">
          Enter the 8-character code your group leader shared. The pool appears once it syncs.
        </p>
        <label className="flex flex-col gap-xxs">
          <span className={SECTION_LABEL}>Share code</span>
          <input
            className={FIELD}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect="off"
            maxLength={8}
            placeholder="e.g. K9P4M2X7"
          />
        </label>
        {error !== null && (
          <p className="font-ui text-uiSm text-ink-red" role="alert">
            {error.userMessage}
          </p>
        )}
        <button
          type="button"
          onClick={() => onJoin(code)}
          disabled={!canSubmit}
          className={PRIMARY}
        >
          {submitting ? 'Joining…' : 'Join pool'}
        </button>
      </div>
    </div>
  );
}

function NoteDialog({
  item,
  error,
  onClose,
  onSave,
}: {
  item: PrayerPoolItemView;
  error: string | null;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState(item.userNotes ?? '');

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-lg backdrop-blur-sm"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Private note"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-lg flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-3xl font-normal text-ink-primary">Private note</h3>
          <button type="button" onClick={onClose} className={OUTLINE}>
            Close
          </button>
        </div>
        <p className="font-ui text-uiSm text-ink-secondary">
          Stored encrypted in your private vault — never shared with the pool.
        </p>
        <textarea
          className={`${FIELD} min-h-24 resize-y`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What are you holding before God?"
        />
        {error !== null && (
          <p role="alert" className="font-ui text-uiSm text-ink-red">
            {error}
          </p>
        )}
        <button type="button" onClick={() => onSave(note)} className={PRIMARY}>
          Save note
        </button>
      </div>
    </div>
  );
}
