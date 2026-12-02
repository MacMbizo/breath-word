// FR-203 — Prayer Rotation Deck & Peak-End Closing Sanctuary (mobile).
// Preserves UI-thread Reanimated pan physics & Reduced Motion fallback (AGENTS.md rule 6).
// Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';

import type { PrayerPoolView } from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, MOTION_SPRINGS, RADII, SPACING } from '@breath-and-word/tokens';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { makeStyles, useTheme } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { EmptyStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

const SESSION_SECONDS = 5 * 60;
const SWIPE_THRESHOLD = 110;
const CARD_EXIT = 640;
const MAX_TILT_DEG = 12;

type SwipeDirection = 'prayed' | 'skipped';

export interface PromiseSession {
  readonly firstItemId?: string;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

export function PrayerSessionScreen({ promises, onDone }: { promises?: PromiseSession; onDone?: () => void } = {}) {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const clearance = useNavClearance();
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
    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => clearInterval(timer);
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
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerMeta}>
          <Text style={styles.microLabel}>
            {promiseSession ? 'YOUR PROMISES' : '5-MINUTE SESSION'}
          </Text>
          {phase === 'active' && !emptyQueue && (
            <Text accessibilityLiveRegion="polite" style={styles.clock}>
              {finished
                ? `${formatDuration(elapsedSeconds)} · Complete`
                : `${clock} remaining · Card ${Math.min(index + 1, rotationQueue.length)} of ${rotationQueue.length}`}
            </Text>
          )}
        </View>
        {phase === 'active' && !finished && (
          <Pressable
            onPress={() => setRunning((value) => !value)}
            accessibilityRole="button"
            style={styles.pauseBtn}
          >
            <Text style={styles.pauseBtnText}>{running ? 'Pause' : 'Resume'}</Text>
          </Pressable>
        )}
      </View>

      <OfflineBanner />

      {phase === 'choose' && (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: clearance }]}>
          <Text accessibilityRole="header" style={styles.displayTitle}>
            Sanctuary Deck
          </Text>
          <Text style={styles.muted}>Choose a pool to begin a 5-minute guided prayer rotation.</Text>
          {poolsStatus === 'loading' ? (
            <View style={styles.stack}>
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </View>
          ) : pools.length === 0 ? (
            <EmptyStateCard
              icon="pray"
              tone="wash"
              title="No prayer pools yet"
              body="Create a pool and capture a passage from the Reader to begin a guided rotation."
            />
          ) : (
            pools.map((pool) => <PoolButton key={pool.id} pool={pool} onPress={() => void begin(pool.id)} />)
          )}
        </ScrollView>
      )}

      {phase === 'loading' && (
        <View style={styles.loadingWrap}>
          <SkeletonCard lines={4} />
        </View>
      )}

      {!finished && current !== undefined && (
        <View style={[styles.deckWrap, { paddingBottom: clearance }]}>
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
        </View>
      )}

      {emptyQueue && (
        <View style={[styles.centerWrap, { paddingBottom: clearance }]}>
          <EmptyStateCard
            icon="pray"
            tone="wash"
            title="Nothing queued to pray"
            body="Every passage in this collection is either archived or needs a captured verse first."
            actionLabel={onDone !== undefined ? 'Return' : 'Choose another pool'}
            onAction={resetToPools}
          />
        </View>
      )}

      {finished && !emptyQueue && (
        <View style={[styles.sanctuaryWrap, { paddingBottom: clearance }]}>
          <View style={styles.sanctuaryBadge}>
            <Icon name="sparkle" size={26} color={THEME.accent.primary} />
          </View>
          <Text style={styles.sanctuaryEyebrow}>
            {`${formatDuration(elapsedSeconds).toUpperCase()} · SANCTUARY COMPLETE`}
          </Text>
          <Text accessibilityRole="header" style={styles.sanctuaryTitle}>
            {`${prayed} ${prayed === 1 ? 'promise' : 'promises'} prayed`}
          </Text>
          <Text style={styles.sanctuaryBody}>
            Nothing to catch up on. Carry this stillness into the rest of your day.
          </Text>
          <View style={styles.sanctuaryActions}>
            <Pressable
              onPress={resetToPools}
              accessibilityRole="button"
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                {onDone !== undefined ? 'Return to Today’s Promise' : 'Done'}
              </Text>
            </Pressable>
            {peakEndTargetId !== null && !testimonySaved && (
              <Pressable
                onPress={() => {
                  setSaveError(null);
                  setAnsweringId(peakEndTargetId);
                }}
                accessibilityRole="button"
                style={styles.testimonyBtn}
              >
                <Icon name="lock" size={14} color={THEME.text.primary} />
                <Text style={styles.testimonyBtnText}>Record a testimony</Text>
              </Pressable>
            )}
            {testimonySaved && (
              <Text style={styles.savedNote}>Testimony encrypted and saved to your vault.</Text>
            )}
          </View>
        </View>
      )}

      <Modal
        visible={answeringId !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setAnsweringId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Mark answered</Text>
            <Text style={styles.muted}>
              Add a testimony to remember how God answered. It is stored encrypted in your private vault.
            </Text>
            <TextInput
              value={testimony}
              onChangeText={setTestimony}
              multiline
              placeholder="What happened?"
              placeholderTextColor={THEME.text.verseNum}
              style={styles.noteInput}
            />
            {saveError !== null && (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {saveError}
              </Text>
            )}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setAnsweringId(null)}
                accessibilityRole="button"
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void submitTestimony()}
                accessibilityRole="button"
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function PoolButton({ pool, onPress }: { pool: PrayerPoolView; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.poolButton}>
      <Text style={styles.poolButtonTitle}>{pool.title}</Text>
      <Text style={styles.muted}>{`${pool.activeItemsCount} to pray`}</Text>
    </Pressable>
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
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion() === true;
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .onUpdate((event) => {
          'worklet';
          translateX.value = event.translationX;
          translateY.value = event.translationY;
        })
        .onEnd((event) => {
          'worklet';
          const committed: SwipeDirection | null =
            event.translationX > SWIPE_THRESHOLD
              ? 'prayed'
              : event.translationX < -SWIPE_THRESHOLD
                ? 'skipped'
                : null;
          if (committed === null) {
            translateX.value = withSpring(0, MOTION_SPRINGS.gentle);
            translateY.value = withSpring(0, MOTION_SPRINGS.gentle);
            return;
          }
          const target = committed === 'prayed' ? CARD_EXIT : -CARD_EXIT;
          translateX.value = withTiming(
            target,
            { duration: reduceMotion ? 0 : 220 },
            (finished) => {
              if (finished) runOnJS(onSwiped)(committed);
            },
          );
        }),
    [reduceMotion, onSwiped, translateX, translateY],
  );

  const commit = (direction: SwipeDirection) => {
    translateX.value = withTiming(
      direction === 'prayed' ? CARD_EXIT : -CARD_EXIT,
      { duration: reduceMotion ? 0 : 220 },
      (done) => {
        'worklet';
        if (done) runOnJS(onSwiped)(direction);
      },
    );
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      {
        rotate: reduceMotion
          ? '0deg'
          : `${interpolate(
              translateX.value,
              [-width, 0, width],
              [-MAX_TILT_DEG, 0, MAX_TILT_DEG],
              Extrapolation.CLAMP,
            )}deg`,
      },
    ],
  }));

  return (
    <View style={styles.deckColumn}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.card, animatedStyle]}>
          <View style={styles.cardTop}>
            <Text style={styles.cardReference}>{reference}</Text>
            <Text style={styles.cardCount}>{`Prayed ${prayCount}×`}</Text>
          </View>
          <Text style={styles.cardText} numberOfLines={6}>
            {text}
          </Text>
          {note !== undefined && note !== '' && (
            <View style={styles.cardNoteBox}>
              <Icon name="lock" size={13} color={THEME.accent.primary} />
              <Text style={styles.cardNote}>{note}</Text>
            </View>
          )}
        </Animated.View>
      </GestureDetector>

      <View style={styles.deckControls}>
        <Pressable
          onPress={() => commit('prayed')}
          accessibilityRole="button"
          accessibilityLabel="Amen, prayed"
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>Amen, prayed →</Text>
        </Pressable>
        <View style={styles.deckSecondaryRow}>
          <Pressable
            onPress={() => commit('skipped')}
            accessibilityRole="button"
            accessibilityLabel="Skip for now"
            style={[styles.secondaryButton, styles.halfBtn]}
          >
            <Text style={styles.secondaryButtonText}>Skip for now</Text>
          </Pressable>
          <Pressable
            onPress={onAnswer}
            accessibilityRole="button"
            accessibilityLabel="Mark answered"
            style={[styles.secondaryButton, styles.halfBtn]}
          >
            <Text style={styles.secondaryButtonText}>Mark answered</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  root: {
    flex: 1,
    backgroundColor: THEME.bg.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.md,
  },
  headerMeta: { flex: 1, gap: SPACING.xxs },
  microLabel: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.1,
    color: THEME.text.secondary,
  },
  clock: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  pauseBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  pauseBtnText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.primary,
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    gap: SPACING.md,
  },
  displayTitle: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 34,
    color: THEME.text.primary,
  },
  stack: { gap: SPACING.sm },
  loadingWrap: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.md },
  centerWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: SPACING.xl },
  deckWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  deckColumn: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    gap: SPACING.lg,
  },
  card: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.surface,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  cardReference: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.accent.primary,
  },
  cardCount: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  cardText: {
    fontFamily: FONT_FACES.scripture.regular,
    fontSize: FONT_SIZES.scriptureDefault + 2,
    lineHeight: (FONT_SIZES.scriptureDefault + 2) * LINE_HEIGHTS.scripture,
    color: THEME.text.primary,
  },
  cardNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.sunken,
  },
  cardNote: {
    flex: 1,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    lineHeight: FONT_SIZES.uiXs * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  deckControls: { gap: SPACING.sm },
  deckSecondaryRow: { flexDirection: 'row', gap: SPACING.sm },
  halfBtn: { flex: 1 },
  sanctuaryWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    gap: SPACING.md,
  },
  sanctuaryBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: THEME.accent.primary,
    backgroundColor: THEME.accent.wash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sanctuaryEyebrow: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.1,
    color: THEME.accent.primary,
    textAlign: 'center',
  },
  sanctuaryTitle: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 38,
    color: THEME.text.primary,
    textAlign: 'center',
  },
  sanctuaryBody: {
    fontFamily: FONT_FACES.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * LINE_HEIGHTS.scripture,
    color: THEME.text.secondary,
    textAlign: 'center',
    maxWidth: 300,
  },
  sanctuaryActions: {
    width: '100%',
    maxWidth: 360,
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  testimonyBtn: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.surface,
  },
  testimonyBtnText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  savedNote: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
    textAlign: 'center',
  },
  poolButton: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    gap: SPACING.xxs,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  poolButtonTitle: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  errorText: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.redLetter,
  },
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
    backgroundColor: THEME.bg.elevated,
  },
  secondaryButtonText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.primary,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: THEME.bg.elevated,
  },
  modalSheet: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    backgroundColor: THEME.bg.surface,
  },
  modalTitle: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 28,
    color: THEME.text.primary,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm },
  noteInput: {
    minHeight: 96,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.canvas,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
    textAlignVertical: 'top',
  },
}));
