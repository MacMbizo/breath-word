// FR-107 — Kind habits, Rhythms, reminder presets & collapsible ESV cache (mobile).
// Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { ESV_CACHE_MAX_VERSES, type HabitSummary, type ReminderSchedule } from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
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

export function HabitsScreen() {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const clearance = useNavClearance();
  const runtime = useCoreRuntime();

  const [schedule, setSchedule] = useState<ReminderSchedule | null>(null);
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
      const [nextSchedule, nextSummary, verses] = await Promise.all([
        habits.getReminderSchedule(),
        habits.getHabitSummary(localDayKey()),
        esv.totalVerseCount(),
      ]);
      setSchedule(nextSchedule);
      setSummary(nextSummary);
      setCachedVerses(verses);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [runtime]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggleReminder = useCallback(
    async (enabled: boolean) => {
      const next = await runtime.repositories.habits.setReminderSchedule({ enabled });
      setSchedule(next);
    },
    [runtime],
  );

  const applyPreset = useCallback(
    async (hour: number, minute: number) => {
      const next = await runtime.repositories.habits.setReminderSchedule({
        hour,
        minute,
        enabled: true,
      });
      setSchedule(next);
    },
    [runtime],
  );

  const stepTime = useCallback(
    async (field: 'hour' | 'minute', delta: number) => {
      if (schedule === null) return;
      const value = field === 'hour' ? schedule.hour + delta : schedule.minute + delta;
      const wrapped = field === 'hour' ? (value + 24) % 24 : (value + 60) % 60;
      const next = await runtime.repositories.habits.setReminderSchedule({ [field]: wrapped });
      setSchedule(next);
    },
    [runtime, schedule],
  );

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

  const loading = schedule === null && loadError === null;
  const formattedTime = schedule === null ? '—' : formatTime12h(schedule.hour, schedule.minute);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        <Text accessibilityRole="header" style={styles.title}>
          Rhythms
        </Text>

        <OfflineBanner />

        {loadError !== null ? (
          <ErrorStateCard
            title="Couldn’t load your rhythms"
            body={loadError}
            retryLabel="Try again"
            onRetry={() => void refresh()}
          />
        ) : loading ? (
          <View style={styles.stack}>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>YOUR RHYTHM</Text>
              <Text style={styles.rhythmHeading}>
                {summary === null || summary.currentStreakDays === 0
                  ? 'Begin at your own pace'
                  : `${summary.currentStreakDays} quiet ${summary.currentStreakDays === 1 ? 'day' : 'days'} recently`}
              </Text>
              <Text style={styles.resume}>
                {summary?.resumeMessage ??
                  '“When you miss a day, there is nothing to make up. Return whenever you are ready.”'}
              </Text>
              <Pressable onPress={() => void markToday()} accessibilityRole="button" style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>
                  {loggedNotice ? 'Logged for today ✓' : 'I read or prayed today'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.reminderTitleWrap}>
                  <Text style={styles.cardTitle}>Gentle daily reminder</Text>
                  <Text accessibilityLiveRegion="polite" style={styles.muted}>
                    {schedule?.enabled ? `Daily at ${formattedTime}` : `Paused (${formattedTime})`}
                  </Text>
                </View>
                <Switch
                  value={schedule?.enabled ?? false}
                  onValueChange={(value) => void toggleReminder(value)}
                  trackColor={{ true: THEME.accent.primary, false: THEME.border.subtle }}
                  thumbColor={THEME.bg.surface}
                />
              </View>

              <View style={styles.presetRow}>
                {REMINDER_PRESETS.map((preset) => {
                  const active =
                    schedule !== null &&
                    schedule.enabled &&
                    schedule.hour === preset.hour &&
                    schedule.minute === preset.minute;
                  return (
                    <Pressable
                      key={preset.label}
                      onPress={() => void applyPreset(preset.hour, preset.minute)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                    >
                      <Text style={[styles.presetText, active && styles.presetTextActive]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => setFineTuneOpen((open) => !open)}
                accessibilityRole="button"
                style={styles.textToggle}
              >
                <Text style={styles.textToggleLabel}>
                  {fineTuneOpen ? 'Hide fine-tune steppers' : 'Fine-tune hour or minute'}
                </Text>
              </Pressable>

              {fineTuneOpen && (
                <View style={styles.stepperRow}>
                  <Stepper label="Hour" onMinus={() => void stepTime('hour', -1)} onPlus={() => void stepTime('hour', 1)} />
                  <Stepper label="Minute" onMinus={() => void stepTime('minute', -5)} onPlus={() => void stepTime('minute', 5)} />
                </View>
              )}
            </View>

            <View style={styles.card}>
              <Pressable
                onPress={() => setEsvOpen((open) => !open)}
                accessibilityRole="button"
                style={styles.rowBetween}
              >
                <View style={styles.reminderTitleWrap}>
                  <Text style={styles.sectionLabel}>OFFLINE ESV CACHE</Text>
                  <Text style={styles.muted}>
                    {cachedVerses === null
                      ? 'Checking cache…'
                      : `${cachedVerses} / ${ESV_CACHE_MAX_VERSES} cached verses`}
                  </Text>
                </View>
                <Text style={styles.textToggleLabel}>{esvOpen ? 'Hide' : 'Manage'}</Text>
              </Pressable>

              {esvOpen && (
                <>
                  <Text style={styles.muted}>
                    ESV passages are held briefly for offline comfort and evicted oldest-first when the cap is reached.
                  </Text>
                  {notice !== null && <Text style={styles.notice}>{notice}</Text>}
                  <View style={styles.actions}>
                    <Pressable onPress={() => void pruneCache()} accessibilityRole="button" style={styles.secondaryButton}>
                      <Text style={styles.secondaryButtonText}>Clear expired</Text>
                    </Pressable>
                    <Pressable onPress={() => void clearCache()} accessibilityRole="button" style={styles.secondaryButton}>
                      <Text style={styles.secondaryButtonText}>Clear all</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

interface StepperProps {
  readonly label: string;
  readonly onMinus: () => void;
  readonly onPlus: () => void;
}

function Stepper({ label, onMinus, onPlus }: StepperProps) {
  const styles = useStyles();
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperButtons}>
        <Pressable onPress={onMinus} accessibilityRole="button" accessibilityLabel={`Decrease ${label}`} style={styles.stepButton}>
          <Text style={styles.stepButtonText}>−</Text>
        </Pressable>
        <Pressable onPress={onPlus} accessibilityRole="button" accessibilityLabel={`Increase ${label}`} style={styles.stepButton}>
          <Text style={styles.stepButtonText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  root: { flex: 1, backgroundColor: THEME.bg.canvas },
  content: {
    gap: SPACING.lg,
    padding: SPACING.xl,
  },
  title: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 34,
    color: THEME.text.primary,
  },
  stack: { gap: SPACING.md },
  card: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  reminderTitleWrap: { flex: 1, gap: SPACING.xxs },
  sectionLabel: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1,
    color: THEME.text.secondary,
  },
  cardTitle: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  rhythmHeading: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 28,
    color: THEME.text.primary,
  },
  resume: {
    fontFamily: FONT_FACES.scripture.italic,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * LINE_HEIGHTS.scripture,
    color: THEME.text.secondary,
  },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  presetChip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.elevated,
  },
  presetChipActive: {
    borderColor: THEME.accent.primary,
    backgroundColor: THEME.accent.primary,
  },
  presetText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.primary,
  },
  presetTextActive: { color: THEME.text.onAccent },
  textToggle: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  textToggleLabel: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
  },
  stepperRow: { flexDirection: 'row', gap: SPACING.xl },
  stepper: { gap: SPACING.xs },
  stepperLabel: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  stepperButtons: { flexDirection: 'row', gap: SPACING.xs },
  stepButton: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
  },
  stepButtonText: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiMd,
    color: THEME.text.primary,
  },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    lineHeight: FONT_SIZES.uiXs * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  notice: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
  },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  primaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    backgroundColor: THEME.accent.primary,
  },
  primaryButtonText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.onAccent,
  },
  secondaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
  },
  secondaryButtonText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.primary,
  },
}));
