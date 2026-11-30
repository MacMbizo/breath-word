// FR-503 — "Promises for when I'm…" (D1 §4.7 board E). Choose a circumstance; the promises the
// source compilation lists under its own headings follow, each with Pray this (FR-504) and Keep
// (FR-201: Keep → Keep in <pool>, two taps). All data comes through the headless stores.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  circumstancePoolTitle,
  keepCircumstancePromise,
  poolForCircumstance,
  type CircumstancePromiseView,
  type PrayerPoolView,
  type SignalCircumstance,
} from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { SignalSign } from './reader/SignalSign';
import { useCoreStore } from './useCoreStore';
import { makeStyles, useTheme } from '../theme/ThemeProvider';

/** Long passages are shown in part; the reference always names the whole range. */
const PREVIEW_CHARS = 360;

export function PromisesScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const runtime = useCoreRuntime();
  const clearance = useNavClearance();
  const params = useLocalSearchParams<{ code?: string }>();
  const { available, circumstances, circumstancesStatus, openCircumstance } = useCoreStore(runtime.stores.signals);
  const { location, translations } = useCoreStore(runtime.stores.reader);
  const [picked, setPicked] = useState<string | null>(typeof params.code === 'string' ? params.code : null);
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
    if (picked === null) {
      runtime.stores.signals.getState().closeCircumstance();
      return;
    }
    void runtime.stores.signals.getState().showCircumstance(picked, textSource);
  }, [runtime, picked, textSource]);

  const open = openCircumstance !== null && openCircumstance.circumstance.code === picked ? openCircumstance : null;
  const translationCode = open?.translationCode ?? textSource?.translationCode ?? null;

  const pray = useCallback(
    async (promise: CircumstancePromiseView) => {
      const text = promise.text ?? '';
      const signal =
        translationCode === null
          ? { category: promise.category }
          : await runtime.stores.signals.getState().prayerSignalFor(promise, text, translationCode);
      router.push({
        pathname: '/prayer-engines',
        params: { reference: promise.passageReference, text, signal: JSON.stringify(signal) },
      });
    },
    [runtime, router, translationCode],
  );

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        <View style={styles.eyebrow}>
          <SignalSign category="PROMISE" size={16} />
          <Text style={[styles.eyebrowText, { color: colors.signal.promise }]}>PROMISES</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          For when I’m…
        </Text>

        {circumstancesStatus !== 'ready' && <ActivityIndicator color={colors.accent.primary} />}

        {circumstancesStatus === 'ready' && !available && (
          <EmptyNote
            text="Download the Scripture Signals pack from Library to see the promises gathered for each circumstance."
            action="Open Library"
            onAction={() => router.navigate('/library')}
          />
        )}
        {circumstancesStatus === 'ready' && available && circumstances.length === 0 && (
          <EmptyNote
            text="Your Scripture Signals pack is older than this page. Update it in Library to see promises by circumstance."
            action="Open Library"
            onAction={() => router.navigate('/library')}
          />
        )}

        {circumstances.length > 0 && (
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="What are you carrying?">
            {circumstances.map((c) => {
              const on = c.code === picked;
              return (
                <Pressable
                  key={c.code}
                  onPress={() => setPicked(on ? null : c.code)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${c.label}, ${c.promiseCount} promises`}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {picked === null && circumstances.length > 0 && (
          <Text style={styles.lede}>Choose what you are carrying. The promises gathered under it will follow.</Text>
        )}

        {picked !== null && open === null && <ActivityIndicator color={colors.accent.primary} />}

        {open !== null && (
          <View style={styles.list}>
            {groupByHeading(open.promises).map((group) => (
              <View key={group.key} style={styles.group}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                {group.promises.map((promise) => (
                  <PromiseCard
                    key={promise.signalId}
                    promise={promise}
                    keptIn={kept[promise.signalId] ?? null}
                    onPray={() => void pray(promise)}
                    onKeep={() => setKeeping(promise)}
                  />
                ))}
              </View>
            ))}
            {open.credits.map((credit) => (
              <Text key={credit} style={styles.credit}>
                {credit}
              </Text>
            ))}
          </View>
        )}
      </ScrollView>

      {open !== null && keeping !== null && translationCode !== null && (
        <KeepSheet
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
    </View>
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
  const styles = useStyles();
  const { colors } = useTheme();
  const text = promise.text ?? '';
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <View style={styles.card}>
      <Text style={styles.reference}>{promise.passageReference}</Text>
      {preview.length > 0 ? (
        <Text style={styles.verse}>{preview}</Text>
      ) : (
        <Text style={styles.muted}>Install a Bible in Library to read this passage here.</Text>
      )}
      <View style={styles.actions}>
        <Pressable onPress={onPray} accessibilityRole="button" accessibilityLabel={`Pray ${promise.passageReference}`} style={styles.primary}>
          <Text style={styles.primaryText}>Pray this</Text>
        </Pressable>
        {keptIn === null ? (
          <Pressable onPress={onKeep} accessibilityRole="button" accessibilityLabel={`Keep ${promise.passageReference}`} style={styles.secondary}>
            <Text style={styles.secondaryText}>Keep</Text>
          </Pressable>
        ) : (
          <View style={styles.keptRow} accessibilityLabel={`Kept in ${keptIn}`}>
            <Icon name="check" size={16} color={colors.accent.primary} />
            <Text style={styles.keptText}>{`Kept in ${keptIn}`}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** Keep → Keep in <pool>: the circumstance's pool is preselected (or offered as new). */
function KeepSheet({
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
  const styles = useStyles();
  const runtime = useCoreRuntime();
  const { pools, poolsStatus } = useCoreStore(runtime.stores.prayer);
  const [userId, setUserId] = useState<string | null>(null);
  /** `undefined` = not chosen yet (use the suggestion); `null` = a new pool. */
  const [chosen, setChosen] = useState<PrayerPoolView | null | undefined>(undefined);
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
  const targetTitle = target === null ? newTitle : target.title;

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
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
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
              <PoolChip label={`New: ${newTitle}`} on={target === null} onPress={() => setChosen(null)} />
            )}
            {writable.map((pool) => (
              <PoolChip key={pool.id} label={pool.title} on={target?.id === pool.id} onPress={() => setChosen(pool)} />
            ))}
          </View>
        )}
        {failed && <Text style={styles.error}>That promise could not be kept. Please try again.</Text>}
        <Pressable
          onPress={() => void keep()}
          disabled={userId === null || saving}
          accessibilityRole="button"
          style={[styles.primary, (userId === null || saving) && styles.disabled]}
        >
          <Text style={styles.primaryText}>{saving ? 'Keeping…' : `Keep in ${targetTitle}`}</Text>
        </Pressable>
      </View>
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

function EmptyNote({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.empty}>
      <Text style={styles.lede}>{text}</Text>
      <Pressable onPress={onAction} accessibilityRole="button" style={styles.secondary}>
        <Text style={styles.secondaryText}>{action}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xl, gap: SPACING.lg },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  eyebrowText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 0.9 },
  title: { fontFamily: t.fonts.display.semibold, fontSize: 38, lineHeight: 42, color: c.text.primary, marginTop: -SPACING.sm },
  lede: {
    fontFamily: t.fonts.scripture.italic,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.5,
    color: c.text.secondary,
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
  list: { gap: SPACING.xl },
  group: { gap: SPACING.sm },
  groupTitle: { fontFamily: t.fonts.display.semibold, fontSize: 22, lineHeight: 26, color: c.text.primary },
  card: {
    gap: SPACING.sm,
    padding: SPACING.lg,
    borderRadius: 18,
    backgroundColor: c.bg.surface,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  verse: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.55,
    color: c.text.primary,
  },
  muted: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xs },
  primary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + 2,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.onAccent },
  secondary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + 2,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  keptRow: { minHeight: MIN_TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.sm },
  keptText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary, textAlign: 'center' },
  empty: { gap: SPACING.md, alignItems: 'flex-start' },
  backdrop: { flex: 1, backgroundColor: c.shadow, opacity: 0.35 },
  sheet: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    backgroundColor: c.bg.surface,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { flexShrink: 1, fontFamily: t.fonts.display.semibold, fontSize: 24, color: c.text.primary },
  close: { minWidth: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  sheetLabel: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  error: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.signal.warning },
  disabled: { opacity: 0.5 },
}));
