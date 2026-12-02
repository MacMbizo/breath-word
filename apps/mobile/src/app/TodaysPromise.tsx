// FR-505 — Today's promise and the promises you kept (D1 §4.7 board F), at the top of the Pray tab.
// The day's entry of Spurgeon's Faith's Checkbook, its verse in the reader's translation, and the
// user's own kept promises in rotation order. All data comes through the headless stores.
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';

import { useFocusEffect, useRouter } from 'expo-router';

import { DAILY_PROMISE_POOL, keptItemFor, keptPromiseTag, type DailyPromiseView, type PrayerPoolItemView } from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { KeepPromiseSheet } from './KeepPromiseSheet';
import { Icon } from './nav/Icon';
import { SignalSign } from './reader/SignalSign';
import { useCurrentUserId } from './study/useCurrentUserId';
import { useCoreStore } from './useCoreStore';
import { makeStyles, useTheme } from '../theme/ThemeProvider';

/** Kept promises shown before "See all". */
const KEPT_PREVIEW = 3;

export function TodaysPromise() {
  const styles = useStyles();
  const router = useRouter();
  const runtime = useCoreRuntime();
  const userId = useCurrentUserId();
  const { dailyPromise, dailyPromiseStatus } = useCoreStore(runtime.stores.signals);
  const { keptPromises } = useCoreStore(runtime.stores.prayer);
  const [keeping, setKeeping] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    const reader = runtime.stores.reader.getState();
    if (reader.location === null && reader.translations.length === 0) await reader.loadTranslations();
    // The words come from the translation the reader has open, else the first one installed.
    const { location, translations } = runtime.stores.reader.getState();
    const source = location ?? translations[0];
    await runtime.stores.signals
      .getState()
      .loadDailyPromise(new Date(), source === undefined ? undefined : { packId: source.packId, translationCode: source.translationCode });
    if (userId !== null) await runtime.stores.prayer.getState().loadKeptPromises(userId);
  }, [runtime, userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Coming back to the app the next morning shows the new day, even if this tab never closed.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => subscription.remove();
  }, [load]);

  const pray = async (promise: DailyPromiseView) => {
    const signal = await runtime.stores.signals.getState().prayerSignalForDaily(promise);
    router.push({
      pathname: '/prayer-engines',
      params: { reference: promise.passageReference, text: promise.text ?? '', signal: JSON.stringify(signal) },
    });
  };

  if (dailyPromiseStatus === 'idle') return null;

  if (dailyPromise === null) {
    return (
      <View style={styles.card}>
        <Text style={styles.note}>Download the Scripture Signals pack from Library to receive a promise for each day.</Text>
        <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" style={styles.secondary}>
          <Text style={styles.secondaryText}>Open Library</Text>
        </Pressable>
      </View>
    );
  }

  const shown = showAll ? keptPromises : keptPromises.slice(0, KEPT_PREVIEW);
  return (
    <>
      <PromiseOfTheDay
        key={`${dailyPromise.month}-${dailyPromise.day}`}
        promise={dailyPromise}
        kept={keptItemFor(keptPromises, dailyPromise) !== null}
        onPray={() => void pray(dailyPromise)}
        onKeep={() => setKeeping(true)}
      />

      <View style={styles.keptSection}>
        <View style={styles.keptHeader}>
          <Text accessibilityRole="header" style={styles.sectionLabel}>
            PROMISES YOU KEPT
          </Text>
          {keptPromises.length > KEPT_PREVIEW && (
            <Pressable onPress={() => setShowAll((value) => !value)} accessibilityRole="button" style={styles.link}>
              <Text style={styles.linkText}>{showAll ? 'Show fewer' : `See all ${keptPromises.length}`}</Text>
            </Pressable>
          )}
        </View>
        {keptPromises.length === 0 ? (
          <Text style={styles.note}>The promises you keep will gather here, ready to be prayed again.</Text>
        ) : (
          <>
            {shown.map((item) => (
              <KeptRow
                key={item.itemId}
                item={item}
                onPress={() => router.push({ pathname: '/prayer-session', params: { source: 'promises', first: item.itemId } })}
              />
            ))}
            <Pressable
              onPress={() => router.push({ pathname: '/prayer-session', params: { source: 'promises' } })}
              accessibilityRole="button"
              style={styles.outline}
            >
              <Text style={styles.outlineText}>Pray through my promises · 5 min</Text>
            </Pressable>
          </>
        )}
      </View>

      {keeping && dailyPromise.translationCode !== null && (
        <KeepPromiseSheet
          circumstance={DAILY_PROMISE_POOL}
          promise={dailyPromise}
          translationCode={dailyPromise.translationCode}
          onClose={() => setKeeping(false)}
          onKept={() => {
            setKeeping(false);
            if (userId !== null) void runtime.stores.prayer.getState().loadKeptPromises(userId);
          }}
        />
      )}
    </>
  );
}

function PromiseOfTheDay({
  promise,
  kept,
  onPray,
  onKeep,
}: {
  promise: DailyPromiseView;
  kept: boolean;
  onPray: () => void;
  onKeep: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const text = promise.text;
  return (
    <View style={styles.card}>
      <View style={styles.eyebrow}>
        <SignalSign category="PROMISE" size={18} />
        <Text style={[styles.eyebrowText, { color: colors.signal.promise }]}>{promise.passageReference.toLocaleUpperCase()}</Text>
      </View>
      {text !== null ? (
        <Text style={[styles.verse, text.length > 280 ? styles.verseLong : text.length > 140 ? styles.verseMedium : null]}>{text}</Text>
      ) : (
        <Text style={styles.note}>Install a Bible in Library to read this promise here.</Text>
      )}
      <View style={styles.actions}>
        <Pressable onPress={onPray} accessibilityRole="button" style={[styles.primary, styles.grow]}>
          <Text style={styles.primaryText}>Pray this promise</Text>
        </Pressable>
        {kept ? (
          <View style={styles.keptMark}>
            <Icon name="check" size={16} color={colors.accent.primary} />
            <Text style={styles.linkText}>Kept</Text>
          </View>
        ) : (
          text !== null && (
            <Pressable onPress={onKeep} accessibilityRole="button" accessibilityLabel={`Keep ${promise.passageReference}`} style={styles.secondary}>
              <Text style={styles.secondaryText}>Keep</Text>
            </Pressable>
          )
        )}
      </View>
      <View style={styles.reflection}>
        <Text style={styles.reflectionTitle}>{promise.title}</Text>
        <Text style={styles.reflectionText} {...(open ? {} : { numberOfLines: 3 })}>
          {promise.reflection}
        </Text>
        <Pressable onPress={() => setOpen((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.link}>
          <Text style={styles.linkText}>{open ? 'Show less' : 'Read the reflection'}</Text>
        </Pressable>
        <Text style={styles.credit}>{promise.source.attributionText}</Text>
      </View>
    </View>
  );
}

function KeptRow({ item, onPress }: { item: PrayerPoolItemView; onPress: () => void }) {
  const styles = useStyles();
  const tag = keptPromiseTag(item);
  const answered = item.answeredAt !== undefined;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.passageReference}, ${tag}`}
      accessibilityHint="Opens a prayer session beginning with this promise"
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowReference}>{item.passageReference}</Text>
        <Text numberOfLines={1} style={styles.rowVerse}>
          {item.capturedText}
        </Text>
      </View>
      <View style={[styles.tag, answered && styles.tagAnswered]}>
        <Text style={[styles.tagText, answered && styles.tagTextAnswered]}>{tag}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c, t) => ({
  card: {
    gap: SPACING.md,
    padding: SPACING.lg + SPACING.xxs,
    borderRadius: 22,
    backgroundColor: c.bg.surface,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  eyebrowText: { flexShrink: 1, fontFamily: t.fonts.ui.semibold, fontSize: 12, letterSpacing: 0.9 },
  verse: { fontFamily: t.fonts.display.semibold, fontSize: 30, lineHeight: 38, color: c.text.primary },
  verseMedium: { fontSize: 25, lineHeight: 32 },
  verseLong: { fontSize: 21, lineHeight: 28 },
  note: { fontFamily: t.fonts.scripture.italic, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.5, color: c.text.secondary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  primary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.onAccent },
  secondary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + SPACING.xxs,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  keptMark: { minHeight: MIN_TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.md },
  reflection: { gap: SPACING.xs, paddingTop: SPACING.md, borderTopWidth: 1, borderTopColor: c.border.subtle },
  reflectionTitle: { fontFamily: t.fonts.ui.semibold, fontSize: 12, letterSpacing: 0.9, color: c.text.secondary },
  reflectionText: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * 1.6,
    color: c.text.primary,
  },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary },
  link: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.accent.primary },
  keptSection: { gap: SPACING.sm },
  keptHeader: { minHeight: MIN_TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.xs },
  sectionLabel: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 0.9, color: c.text.secondary },
  row: {
    minHeight: MIN_TOUCH_TARGET + SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: 16,
    backgroundColor: c.bg.surface,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  rowPressed: { backgroundColor: c.bg.sunken },
  rowText: { flex: 1, gap: SPACING.xxs },
  rowReference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  rowVerse: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  tag: { paddingHorizontal: SPACING.sm + SPACING.xxs, paddingVertical: SPACING.xs, borderRadius: RADII.pill, backgroundColor: c.bg.elevated },
  tagAnswered: { backgroundColor: c.accent.wash },
  tagText: { fontFamily: t.fonts.ui.semibold, fontSize: 12, color: c.text.secondary },
  tagTextAnswered: { color: c.accent.onWash },
  outline: {
    minHeight: MIN_TOUCH_TARGET + SPACING.xxs,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.accent.primary,
  },
  outlineText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
}));
