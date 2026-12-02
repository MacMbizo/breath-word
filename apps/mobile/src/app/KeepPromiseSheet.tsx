// FR-201 / FR-503 / FR-505 — keep a promise in a prayer pool in two taps: Keep → Keep in <pool>.
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from 'react-native';

import {
  circumstancePoolTitle,
  findOrCreatePool,
  keepCircumstancePromise,
  POOL_TITLE_MAX,
  poolForCircumstance,
  type PrayerPoolView,
  type SignalCircumstance,
} from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './nav/Icon';
import { useCoreStore } from './useCoreStore';
import { makeStyles } from '../theme/ThemeProvider';

export interface KeepablePromise {
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly passageReference: string;
  readonly text: string | null;
}

/** Keep → Keep in <pool>: the circumstance's pool is preselected (or offered as new). */
export function KeepPromiseSheet({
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
  const styles = useStyles();
  const runtime = useCoreRuntime();
  const { pools, poolsStatus } = useCoreStore(runtime.stores.prayer);
  const [userId, setUserId] = useState<string | null>(null);
  /** `undefined` = not chosen yet (use the suggestion); `null` = a new pool. */
  const [chosen, setChosen] = useState<PrayerPoolView | null | undefined>(undefined);
  /** The user's own pool name while they are naming one; `null` = a listed pool is chosen. */
  const [ownName, setOwnName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void runtime.repositories.identity.getOrCreateCurrentUserId().then((id) => {
      setUserId(id);
      void runtime.stores.prayer.getState().loadPools(id);
    });
  }, [runtime]);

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
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>{`Keep ${promise.passageReference}`}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Icon name="close" size={18} color={styles.muted.color} />
          </Pressable>
        </View>
        <Text style={styles.sheetLabel}>In which prayer pool?</Text>
        {poolsStatus === 'loading' && pools.length === 0 ? (
          <ActivityIndicator />
        ) : (
          <View style={styles.chips}>
            {suggested === null && (
              <PoolChip label={`New: ${newTitle}`} on={ownName === null && target === null} onPress={() => choose(null)} />
            )}
            {writable.map((pool) => (
              <PoolChip key={pool.id} label={pool.title} on={ownName === null && target?.id === pool.id} onPress={() => choose(pool)} />
            ))}
            <PoolChip label="Name your own" on={ownName !== null} onPress={() => setOwnName((name) => name ?? '')} />
          </View>
        )}
        {ownName !== null && (
          <TextInput
            autoFocus
            value={ownName}
            maxLength={POOL_TITLE_MAX}
            onChangeText={setOwnName}
            onSubmitEditing={() => void keep()}
            placeholder="My sister’s healing"
            placeholderTextColor={styles.muted.color}
            accessibilityLabel="Name of your prayer pool"
            returnKeyType="done"
            style={styles.input}
          />
        )}
        {failed && <Text style={styles.error}>That promise could not be kept. Please try again.</Text>}
        <Pressable
          onPress={() => void keep()}
          disabled={!ready}
          accessibilityRole="button"
          style={[styles.primary, !ready && styles.disabled]}
        >
          <Text style={styles.primaryText}>{saving ? 'Keeping…' : targetTitle === '' ? 'Keep' : `Keep in ${targetTitle}`}</Text>
        </Pressable>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function PoolChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c, t) => ({
  fill: { flex: 1 },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
    fontFamily: t.fonts.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.primary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  chipOn: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  chipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  chipTextOn: { fontFamily: t.fonts.ui.semibold, color: c.text.onAccent },
  primary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + 2,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.onAccent },
  backdrop: { flex: 1, backgroundColor: c.shadow, opacity: 0.35 },
  sheet: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    backgroundColor: c.bg.surface,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // Literata: Cormorant's old-style "1" reads as a Roman "I" in a reference.
  sheetTitle: { flexShrink: 1, fontFamily: t.fonts.scripture.medium, fontSize: 21, color: c.text.primary },
  close: { minWidth: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  sheetLabel: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  error: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.signal.warning },
  disabled: { opacity: 0.5 },
  muted: { color: c.text.secondary },
}));
