// FR-202 / FR-203 — Categorized prayer pools screen (mobile) — redesigned with editorial cards,
// Active/Archived toggle, optimistic Undo toast, and 6-point states. Zero SQL (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';

import type {
  AppError,
  AsyncStatus,
  PrayerCategory,
  PrayerPoolItemView,
  PrayerPoolView,
  PoolVisibility,
} from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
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

interface UndoAction {
  readonly label: string;
  readonly revert: () => Promise<void>;
}

export function PoolsScreen() {
  const styles = useStyles();
  const clearance = useNavClearance();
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

  const shareCodeWithOthers = useCallback(async (title: string, code: string) => {
    try {
      await Share.share({
        message: `Join my prayer pool “${title}” in Breath & Word — code ${code}`,
      });
    } catch {
      // Dismissed share sheet.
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
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
            {activePool === null ? 'Prayer Pools' : activePool.title}
          </Text>
          {activePool !== null && (
            <Pressable
              onPress={closePool}
              accessibilityRole="button"
              accessibilityLabel="Back to prayer pools"
              style={styles.outlineButton}
            >
              <Text style={styles.outlineButtonText}>Pools</Text>
            </Pressable>
          )}
        </View>

        {activePool === null ? (
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setCreateOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Create a prayer pool"
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>New pool</Text>
            </Pressable>
            {joinAvailable && (
              <Pressable
                onPress={() => setJoinOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Join a shared prayer pool with a code"
                style={styles.outlineButton}
              >
                <Text style={styles.outlineButtonText}>Join by code</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={styles.filterRow} accessibilityRole="tablist">
            {(
              [
                ['active', `Active (${activeItems.length})`],
                ['archived', `Archived (${archivedItems.length})`],
              ] as const
            ).map(([val, lbl]) => {
              const active = itemFilter === val;
              return (
                <Pressable
                  key={val}
                  onPress={() => setItemFilter(val)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                    {lbl}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <OfflineBanner />

      {activePool === null ? (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance + (undoAction ? 64 : 0) }]}>
          {poolsStatus === 'loading' ? (
            <View style={styles.stack}>
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </View>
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
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance + (undoAction ? 64 : 0) }]}>
          {activePool.userRole === 'OWNER' && (
            <ShareCodePanel
              code={freshShareCode ?? activePool.shareCode ?? null}
              status={shareCodeStatus}
              error={shareCodeError}
              onGenerate={() => void generateShareCode(activePool.id)}
              onShare={(code) => void shareCodeWithOthers(activePool.title, code)}
            />
          )}
          {itemsStatus === 'loading' ? (
            <View style={styles.stack}>
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </View>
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
                  ? 'Tap any verse in the Reader and choose Capture to gather it into this pool.'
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
        </ScrollView>
      )}

      {undoAction !== null && (
        <UndoToast
          label={undoAction.label}
          bottomOffset={clearance}
          onDismiss={() => setUndoAction(null)}
          onUndo={() => {
            const revert = undoAction.revert;
            setUndoAction(null);
            void revert();
          }}
        />
      )}

      <CreatePoolModal
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={createPool}
      />
      <JoinPoolModal
        visible={joinOpen}
        status={joinStatus}
        error={joinError}
        onClose={() => setJoinOpen(false)}
        onJoin={joinPool}
      />
      <NoteModal
        item={noteTarget}
        error={itemsError?.userMessage ?? null}
        onClose={() => setNoteTarget(null)}
        onSave={saveNote}
      />
    </View>
  );
}

function PoolCard({ pool, onOpen }: { pool: PrayerPoolView; onOpen: (id: string) => void }) {
  const styles = useStyles();
  const shared = pool.visibility === 'SHARED';
  return (
    <Pressable
      onPress={() => onOpen(pool.id)}
      accessibilityRole="button"
      accessibilityLabel={`Open pool ${pool.title}`}
      style={styles.card}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{pool.title}</Text>
        <View style={[styles.badge, shared && styles.badgeShared]}>
          <Text style={[styles.badgeText, shared && styles.badgeTextShared]}>
            {shared ? `Shared · ${pool.memberCount}` : 'Private'}
          </Text>
        </View>
      </View>
      <Text style={styles.cardMeta}>
        {`${CATEGORY_LABELS[pool.category]} · ${pool.activeItemsCount} to pray · ${pool.answeredItemsCount} answered`}
      </Text>
    </Pressable>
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
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const answered = item.answeredAt !== undefined;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{item.passageReference}</Text>
        <View style={[styles.badge, answered && styles.badgeShared]}>
          <Text style={[styles.badgeText, answered && styles.badgeTextShared]}>
            {answered ? 'Answered' : `Prayed ${item.prayCount}×`}
          </Text>
        </View>
      </View>
      <Text style={styles.passage} numberOfLines={3}>
        {item.capturedText}
      </Text>
      {item.userNotes !== undefined && item.userNotes.length > 0 && (
        <View style={styles.noteRow}>
          <Icon name="lock" size={13} color={THEME.accent.primary} />
          <Text style={styles.note}>{item.userNotes}</Text>
        </View>
      )}
      <View style={styles.actions}>
        <Pressable onPress={onPray} accessibilityRole="button" accessibilityLabel="Pray" style={styles.prayChip}>
          <Text style={styles.prayChipText}>Pray</Text>
        </Pressable>
        <ActionChip
          label={item.userNotes === undefined || item.userNotes === '' ? 'Add note' : 'Edit note'}
          onPress={onEditNote}
        />
        <ActionChip
          label={answered ? 'Answered ✓' : 'Mark answered'}
          onPress={onAnswer}
          disabled={answered}
        />
        <Pressable
          onPress={onArchive}
          accessibilityRole="button"
          accessibilityLabel={item.isArchived ? 'Restore' : 'Archive'}
          style={styles.actionChip}
        >
          <View style={styles.archiveChipInner}>
            <Icon name="archive" size={13} color={THEME.text.secondary} />
            <Text style={styles.actionChipText}>{item.isArchived ? 'Restore' : 'Archive'}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

function ShareCodePanel({
  code,
  status,
  error,
  onGenerate,
  onShare,
}: {
  code: string | null;
  status: AsyncStatus;
  error: AppError | null;
  onGenerate: () => void;
  onShare: (code: string) => void;
}) {
  const styles = useStyles();
  const busy = status === 'loading';
  return (
    <View style={styles.sharePanel}>
      <Text style={styles.fieldLabel}>SHARE CODE</Text>
      {code !== null ? (
        <>
          <Text selectable accessibilityLabel={`Share code ${code}`} style={styles.shareCode}>
            {code}
          </Text>
          <Text style={styles.muted}>
            Anyone with this 8-character code can join and see this pool’s passages.
          </Text>
          <View style={styles.actions}>
            <ActionChip label="Share code" onPress={() => onShare(code)} />
            <ActionChip label={busy ? 'Working…' : 'New code'} onPress={onGenerate} disabled={busy} />
          </View>
        </>
      ) : (
        <>
          <Text style={styles.muted}>Create a code so others can join this pool.</Text>
          <Pressable
            onPress={onGenerate}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Create share code"
            style={[styles.primaryButton, busy && styles.actionChipDisabled]}
          >
            <Text style={styles.primaryButtonText}>{busy ? 'Creating…' : 'Create share code'}</Text>
          </Pressable>
        </>
      )}
      {error !== null && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error.userMessage}
        </Text>
      )}
    </View>
  );
}

function ActionChip({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled === true}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.actionChip, disabled === true && styles.actionChipDisabled]}
    >
      <Text style={styles.actionChipText}>{label}</Text>
    </Pressable>
  );
}

function CreatePoolModal({
  visible,
  onClose,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreate: (input: { title: string; category: PrayerCategory; visibility: PoolVisibility }) => void;
}) {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PrayerCategory>('GUIDANCE');
  const [visibility, setVisibility] = useState<PoolVisibility>('PRIVATE');

  const submit = () => {
    const trimmed = title.trim();
    if (trimmed.length === 0) return;
    onCreate({ title: trimmed, category, visibility });
    setTitle('');
    setCategory('GUIDANCE');
    setVisibility('PRIVATE');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New pool</Text>
            <Pressable onPress={onClose} accessibilityRole="button" style={styles.outlineButton}>
              <Text style={styles.outlineButtonText}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Pool name"
            placeholderTextColor={THEME.text.verseNum}
            accessibilityLabel="Pool name"
            style={styles.input}
          />
          <Text style={styles.fieldLabel}>CATEGORY</Text>
          <ChipRow
            options={CATEGORIES}
            selected={category}
            labelFor={(value) => CATEGORY_LABELS[value]}
            onSelect={setCategory}
          />
          <Text style={styles.fieldLabel}>VISIBILITY</Text>
          <ChipRow
            options={['PRIVATE', 'SHARED'] as const}
            selected={visibility}
            labelFor={(value) => (value === 'SHARED' ? 'Shared' : 'Private')}
            onSelect={setVisibility}
          />
          <Pressable
            onPress={submit}
            disabled={title.trim().length === 0}
            accessibilityRole="button"
            style={[styles.primaryButton, title.trim().length === 0 && styles.actionChipDisabled]}
          >
            <Text style={styles.primaryButtonText}>Create pool</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function JoinPoolModal({
  visible,
  status,
  error,
  onClose,
  onJoin,
}: {
  visible: boolean;
  status: AsyncStatus;
  error: AppError | null;
  onClose: () => void;
  onJoin: (code: string) => void;
}) {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const [code, setCode] = useState('');

  useEffect(() => {
    if (visible) setCode('');
  }, [visible]);

  const submitting = status === 'loading';
  const canSubmit = code.trim().length > 0 && !submitting;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Join a pool</Text>
            <Pressable onPress={onClose} accessibilityRole="button" style={styles.outlineButton}>
              <Text style={styles.outlineButtonText}>Close</Text>
            </Pressable>
          </View>
          <Text style={styles.muted}>
            Enter the 8-character code your group leader shared. The pool appears once it syncs.
          </Text>
          <TextInput
            value={code}
            onChangeText={(value) => setCode(value.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            placeholder="e.g. K9P4M2X7"
            placeholderTextColor={THEME.text.verseNum}
            accessibilityLabel="Pool share code"
            style={styles.input}
          />
          {error !== null && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error.userMessage}
            </Text>
          )}
          <Pressable
            onPress={() => onJoin(code)}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel="Join pool"
            style={[styles.primaryButton, !canSubmit && styles.actionChipDisabled]}
          >
            <Text style={styles.primaryButtonText}>{submitting ? 'Joining…' : 'Join pool'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function NoteModal({
  item,
  error,
  onClose,
  onSave,
}: {
  item: PrayerPoolItemView | null;
  error: string | null;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const [note, setNote] = useState('');

  useEffect(() => {
    setNote(item?.userNotes ?? '');
  }, [item]);

  return (
    <Modal visible={item !== null} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Private note</Text>
            <Pressable onPress={onClose} accessibilityRole="button" style={styles.outlineButton}>
              <Text style={styles.outlineButtonText}>Close</Text>
            </Pressable>
          </View>
          <Text style={styles.muted}>
            Stored encrypted in your private vault — never shared with the pool.
          </Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            placeholder="What are you holding before God?"
            placeholderTextColor={THEME.text.verseNum}
            accessibilityLabel="Private note"
            style={[styles.input, styles.noteInput]}
          />
          {error !== null && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          )}
          <Pressable onPress={() => onSave(note)} accessibilityRole="button" style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Save note</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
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
  const styles = useStyles();
  return (
    <View style={styles.chipRow}>
      {options.map((option) => {
        const active = option === selected;
        return (
          <Pressable
            key={option}
            onPress={() => onSelect(option)}
            accessibilityRole="button"
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{labelFor(option)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  root: { flex: 1, backgroundColor: THEME.bg.canvas },
  header: {
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  filterRow: { flexDirection: 'row', gap: SPACING.xs },
  filterChip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  filterChipActive: {
    borderColor: THEME.accent.primary,
    backgroundColor: THEME.accent.wash,
  },
  filterChipText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  filterChipTextActive: {
    color: THEME.accent.onWash,
  },
  title: {
    flexShrink: 1,
    fontFamily: FONT_FACES.display.medium,
    fontSize: 34,
    color: THEME.text.primary,
  },
  content: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
  },
  stack: { gap: SPACING.sm },
  card: {
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  cardTitle: {
    flexShrink: 1,
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  cardMeta: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  badge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xxs,
    borderRadius: RADII.pill,
    backgroundColor: THEME.bg.elevated,
  },
  badgeShared: {
    backgroundColor: THEME.accent.wash,
  },
  badgeText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  badgeTextShared: {
    color: THEME.accent.onWash,
  },
  passage: {
    fontFamily: FONT_FACES.scripture.regular,
    fontSize: FONT_SIZES.scriptureDefault,
    lineHeight: FONT_SIZES.scriptureDefault * LINE_HEIGHTS.scripture,
    color: THEME.text.primary,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  note: {
    flex: 1,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xxs },
  prayChip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: THEME.accent.primary,
  },
  prayChipText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.onAccent,
  },
  actionChip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  archiveChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
  },
  actionChipDisabled: { opacity: 0.45 },
  actionChipText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  primaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: THEME.accent.primary,
  },
  primaryButtonText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.onAccent,
  },
  outlineButton: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.elevated,
  },
  outlineButtonText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.secondary,
  },
  error: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.redLetter,
  },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: THEME.bg.elevated },
  modalSheet: {
    maxHeight: '85%',
    padding: SPACING.xl,
    gap: SPACING.md,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    backgroundColor: THEME.bg.surface,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 28,
    color: THEME.text.primary,
  },
  fieldLabel: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1,
    color: THEME.text.secondary,
  },
  sharePanel: {
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.accent.primary,
    backgroundColor: THEME.bg.surface,
  },
  shareCode: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiLg,
    letterSpacing: 3,
    color: THEME.text.primary,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.canvas,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  noteInput: { minHeight: 96, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
  },
  chipActive: { borderColor: THEME.accent.primary, backgroundColor: THEME.accent.primary },
  chipText: { fontFamily: FONT_FACES.ui.regular, fontSize: FONT_SIZES.uiXs, color: THEME.text.primary },
  chipTextActive: { color: THEME.text.onAccent },
}));
