// FR-503 — "Promises for when I'm…" (D1 §4.7 board E, 2026-12-03 redesign).
// Groups the 24 circumstances into 4 pastoral clusters with instant offline search, a Featured Anchor
// promise card, verbatim Samuel Clarke heading filter pills, 1-tap Reader context jump, 2-tap Keep
// into prayer pool, and seamless handoff to Guided Prayer. Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  groupCircumstancesIntoClusters,
  type CircumstancePromiseView,
} from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { KeepPromiseSheet } from './KeepPromiseSheet';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { SignalSign } from './reader/SignalSign';
import { EmptyStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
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

  useEffect(() => {
    if (picked === null) {
      runtime.stores.signals.getState().closeCircumstance();
      return;
    }
    void runtime.stores.signals.getState().showCircumstance(picked, textSource);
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

  const selectCircumstance = useCallback((code: string | null) => {
    setPicked(code);
    setActiveHeading('All');
  }, []);

  const pray = useCallback(
    async (promise: CircumstancePromiseView) => {
      const signal = await runtime.stores.signals.getState().prayerSignalFor(promise, textSource);
      router.push({
        pathname: '/prayer-engines',
        params: { reference: promise.passageReference, text: promise.text ?? '', signal: JSON.stringify(signal) },
      });
    },
    [runtime, router, textSource],
  );

  const readPassage = useCallback(
    (promise: CircumstancePromiseView) => {
      if (textSource !== undefined) {
        void runtime.stores.reader.getState().openVerse(textSource, promise.startVerseId);
      }
      router.dismissTo('/read');
    },
    [runtime, router, textSource],
  );

  if (picked !== null) {
    const label =
      open?.circumstance.label ??
      circumstances.find((c) => c.code === picked)?.label ??
      picked.toLocaleLowerCase();

    return (
      <View style={styles.root}>
        <View style={styles.stickyHeader}>
          <Pressable
            onPress={() => selectCircumstance(null)}
            accessibilityRole="button"
            accessibilityLabel="Back to all circumstances"
            style={styles.backBtn}
          >
            <Icon name="back" size={16} color={colors.text.secondary} />
            <Text style={styles.backText}>All</Text>
          </Pressable>
          <Text style={styles.stickyTitle} numberOfLines={1}>
            {`When I’m ${label}`}
          </Text>
          <Pressable
            onPress={() => selectCircumstance(null)}
            accessibilityRole="button"
            accessibilityLabel="Change circumstance"
            style={styles.changePill}
          >
            <Text style={styles.changePillText}>Change</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
          <OfflineBanner />

          {open === null && (
            <View style={styles.skeletonWrap} accessibilityLabel="Loading promises">
              <SkeletonCard lines={4} />
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </View>
          )}

          {open !== null && open.promises.length === 0 && (
            <EmptyStateCard
              icon="sparkle"
              tone="wash"
              title="No promises listed yet"
              body="Choose another circumstance to continue reading and praying Scripture."
              actionLabel="Choose another"
              onAction={() => selectCircumstance(null)}
            />
          )}

          {open !== null && anchorPromise !== null && (
            <>
              <FeaturedAnchorCard
                promise={anchorPromise}
                keptIn={kept[anchorPromise.signalId] ?? null}
                onPray={() => void pray(anchorPromise)}
                onKeep={() => setKeeping(anchorPromise)}
                onRead={() => readPassage(anchorPromise)}
              />

              {headingTitles.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.headingStrip}
                >
                  {['All', ...headingTitles].map((heading) => {
                    const active = activeHeading === heading;
                    return (
                      <Pressable
                        key={heading}
                        onPress={() => setActiveHeading(heading)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        style={[styles.headingChip, active && styles.headingChipOn]}
                      >
                        <Text style={[styles.headingChipText, active && styles.headingChipTextOn]}>{heading}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}

              {grouped.length > 0 && (
                <View style={styles.list}>
                  {grouped.map((group) => (
                    <View key={group.key} style={styles.group}>
                      <Text style={styles.groupTitle}>{group.title}</Text>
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
                    </View>
                  ))}
                </View>
              )}

              {open.credits.length > 0 && (
                <View style={styles.creditBlock}>
                  {open.credits.map((credit) => (
                    <Text key={credit} style={styles.credit}>
                      {credit}
                    </Text>
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>

        {open !== null && keeping !== null && translationCode !== null && (
          <KeepPromiseSheet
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

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]} keyboardShouldPersistTaps="handled">
        <View style={styles.headerTop}>
          <View style={styles.eyebrow}>
            <SignalSign category="PROMISE" size={16} />
            <Text style={[styles.eyebrowText, { color: colors.signal.promise }]}>PROMISES</Text>
          </View>
          {circumstances.length > 0 && (
            <Text style={styles.countMeta}>{`${circumstances.length} themes`}</Text>
          )}
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          For when I’m…
        </Text>
        <Text style={styles.lede}>Choose what you are carrying right now.</Text>

        <OfflineBanner />

        {circumstancesStatus !== 'ready' && (
          <View style={styles.skeletonWrap} accessibilityLabel="Loading themes">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </View>
        )}

        {circumstancesStatus === 'ready' && !available && (
          <EmptyStateCard
            icon="sparkle"
            tone="wash"
            title="Scripture Signals pack needed"
            body="Download the Scripture Signals pack from Library to browse the promises gathered for each circumstance."
            actionLabel="Open Library"
            onAction={() => router.navigate('/library')}
          />
        )}

        {circumstancesStatus === 'ready' && available && circumstances.length === 0 && (
          <EmptyStateCard
            icon="sparkle"
            tone="wash"
            title="Update Scripture Signals"
            body="Your Scripture Signals pack is older than this view. Update it in Library to see promises by circumstance."
            actionLabel="Open Library"
            onAction={() => router.navigate('/library')}
          />
        )}

        {circumstances.length > 0 && (
          <>
            <View style={styles.searchBox}>
              <Icon name="search" size={16} color={colors.text.secondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search how you feel — afraid, weary, waiting…"
                placeholderTextColor={colors.text.secondary}
                accessibilityLabel="Search circumstances"
                style={styles.searchInput}
                returnKeyType="search"
              />
              {query.length > 0 && (
                <Pressable
                  onPress={() => setQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  style={styles.clearBtn}
                >
                  <Icon name="close" size={14} color={colors.text.secondary} />
                </Pressable>
              )}
            </View>

            {clusters.length === 0 ? (
              <EmptyStateCard
                icon="search"
                title="No matching theme"
                body={`Nothing matched “${query.trim()}”. Clear the filter to see all ${circumstances.length} circumstances.`}
                actionLabel="Clear search"
                onAction={() => setQuery('')}
              />
            ) : (
              <View style={styles.clusterList}>
                {clusters.map((cluster) => (
                  <View key={cluster.id} style={styles.clusterSection}>
                    <Text style={styles.clusterTitle}>{cluster.title}</Text>
                    <View style={styles.chips}>
                      {cluster.items.map((c) => (
                        <Pressable
                          key={c.code}
                          onPress={() => selectCircumstance(c.code)}
                          accessibilityRole="button"
                          accessibilityLabel={`${c.label}, ${c.promiseCount} promises`}
                          style={styles.chip}
                        >
                          <Text style={styles.chipText}>{c.label}</Text>
                          <Text style={styles.chipCount}>{c.promiseCount}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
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
  const styles = useStyles();
  const { colors } = useTheme();
  const text = promise.text ?? '';
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <View style={styles.anchorCard}>
      <View style={styles.cardTopRow}>
        <View style={styles.anchorEyebrow}>
          <SignalSign category="PROMISE" size={15} />
          <Text style={[styles.anchorEyebrowText, { color: colors.signal.promise }]}>
            {`ANCHOR PROMISE · ${promise.passageReference}`}
          </Text>
        </View>
        <Pressable
          onPress={onRead}
          accessibilityRole="button"
          accessibilityLabel={`Read ${promise.passageReference} in chapter context`}
          style={styles.readLink}
        >
          <Icon name="read" size={13} color={colors.text.secondary} />
          <Text style={styles.readLinkText}>Read</Text>
        </Pressable>
      </View>
      {preview.length > 0 ? (
        <Text style={styles.anchorVerse}>{preview}</Text>
      ) : (
        <Text style={styles.muted}>Install a Bible in Library to read this passage here.</Text>
      )}
      <View style={styles.actions}>
        <Pressable onPress={onPray} accessibilityRole="button" accessibilityLabel={`Pray ${promise.passageReference}`} style={styles.primary}>
          <Text style={styles.primaryText}>Pray this promise</Text>
        </Pressable>
        {keptIn === null ? (
          <Pressable onPress={onKeep} accessibilityRole="button" accessibilityLabel={`Keep ${promise.passageReference}`} style={styles.secondary}>
            <Text style={styles.secondaryText}>Keep</Text>
          </Pressable>
        ) : (
          <View style={styles.keptPill} accessibilityLabel={`Kept in ${keptIn}`}>
            <Icon name="check" size={15} color={colors.accent.onWash} />
            <Text style={styles.keptPillText}>{`Kept in ${keptIn}`}</Text>
          </View>
        )}
      </View>
    </View>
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
  const styles = useStyles();
  const { colors } = useTheme();
  const text = promise.text ?? '';
  const preview = text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <View style={styles.card}>
      <View style={styles.cardTopRow}>
        <Text style={styles.reference}>{promise.passageReference}</Text>
        <Pressable
          onPress={onRead}
          accessibilityRole="button"
          accessibilityLabel={`Read ${promise.passageReference} in chapter context`}
          style={styles.readLink}
        >
          <Icon name="read" size={13} color={colors.text.secondary} />
          <Text style={styles.readLinkText}>Read</Text>
        </Pressable>
      </View>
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
          <View style={styles.keptPill} accessibilityLabel={`Kept in ${keptIn}`}>
            <Icon name="check" size={15} color={colors.accent.onWash} />
            <Text style={styles.keptPillText}>{`Kept in ${keptIn}`}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xl, gap: SPACING.md },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  eyebrowText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 1.1 },
  countMeta: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  title: { fontFamily: t.fonts.display.semibold, fontSize: 38, lineHeight: 42, color: c.text.primary, marginTop: -SPACING.xxs },
  lede: {
    fontFamily: t.fonts.scripture.italic,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.45,
    color: c.text.secondary,
  },
  searchBox: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  searchInput: {
    flex: 1,
    fontFamily: t.fonts.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.primary,
    paddingVertical: SPACING.xs,
  },
  clearBtn: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  clusterList: { gap: SPACING.lg, marginTop: SPACING.xs },
  clusterSection: { gap: SPACING.sm },
  clusterTitle: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs - 1,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: c.text.secondary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  chip: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md + 2,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  chipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  chipCount: { fontFamily: t.fonts.ui.regular, fontSize: 11, color: c.text.secondary },
  stickyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  backBtn: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.xs,
  },
  backText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  stickyTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: t.fonts.display.semibold,
    fontSize: 21,
    color: c.text.primary,
  },
  changePill: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  changePillText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.primary },
  anchorCard: {
    gap: SPACING.sm + 2,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    backgroundColor: c.bg.surface,
    borderWidth: 1,
    borderColor: c.border.strong,
  },
  anchorEyebrow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexShrink: 1 },
  anchorEyebrowText: {
    flexShrink: 1,
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs - 1,
    letterSpacing: 0.9,
  },
  anchorVerse: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd + 1,
    lineHeight: (FONT_SIZES.uiMd + 1) * 1.58,
    color: c.text.primary,
  },
  headingStrip: { flexDirection: 'row', gap: SPACING.xs, paddingVertical: SPACING.xxs },
  headingChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  headingChipOn: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  headingChipText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.secondary },
  headingChipTextOn: { fontFamily: t.fonts.ui.semibold, color: c.text.onAccent },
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
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  readLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: SPACING.xs,
  },
  readLinkText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.secondary },
  verse: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.55,
    color: c.text.primary,
  },
  muted: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xxs },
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
  keptPill: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.wash,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  keptPillText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.onWash },
  creditBlock: { gap: SPACING.xs, paddingTop: SPACING.md },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary, textAlign: 'center' },
  skeletonWrap: { gap: SPACING.md },
}));
