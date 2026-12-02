// Shared 6-Point State primitives for mobile screens (Offline, Skeleton Loading, Empty, Error + Retry, Undo).
// All colors, typography, spacing, and radii come from @breath-and-word/tokens (AGENTS.md rule 6).

import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';

import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { makeStyles, useTheme } from '../../theme/ThemeProvider';
import { useCoreRuntime } from '../CoreRuntime';
import { Icon, type IconName } from '../nav/Icon';
import { useCoreStore } from '../useCoreStore';

/** Subtle elevated status pill shown only when sync is offline (or forced on catalogue failure). */
export function OfflineBanner({
  forceVisible = false,
  message = 'Offline · Everything on your device still works',
}: {
  readonly forceVisible?: boolean;
  readonly message?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { stores } = useCoreRuntime();
  const account = useCoreStore(stores.account);
  const sync = useCoreStore(stores.sync);

  const visible = forceVisible || (account.configured && sync.offline);
  if (!visible) return null;

  return (
    <View accessibilityLiveRegion="polite" style={styles.offlineBanner}>
      <Icon name="wifiOff" size={14} color={colors.accent.primary} />
      <Text style={styles.offlineText}>{message}</Text>
    </View>
  );
}

/** Accessible loading skeleton card with Reduced Motion fallback (static opacity). */
export function SkeletonCard({
  lines = 3,
  variant = 'card',
}: {
  readonly lines?: number;
  readonly variant?: 'card' | 'row';
}) {
  const styles = useStyles();
  const reduceMotion = useReducedMotion() === true;
  const pulse = useSharedValue(0.65);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0.65;
      return;
    }
    pulse.value = 0.45;
    pulse.value = withRepeat(
      withTiming(0.9, { duration: 800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [pulse, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  if (variant === 'row') {
    return (
      <View accessible={false} style={styles.skeletonRowCard}>
        <View style={styles.skeletonRowBody}>
          <Animated.View style={[styles.skeletonLine, styles.skeletonTitle, animatedStyle]} />
          <Animated.View style={[styles.skeletonLine, styles.skeletonWide, animatedStyle]} />
        </View>
        <Animated.View style={[styles.skeletonPill, animatedStyle]} />
      </View>
    );
  }

  return (
    <View accessible={false} style={styles.skeletonCard}>
      {Array.from({ length: Math.max(1, lines) }, (_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.skeletonLine,
            idx === 0 ? styles.skeletonShort : idx === lines - 1 ? styles.skeletonWide : styles.skeletonFull,
            animatedStyle,
          ]}
        />
      ))}
    </View>
  );
}

/** Editorial empty-state card with crisp monochrome glyph and guided primary CTA. */
export function EmptyStateCard({
  icon,
  title,
  body,
  actionLabel,
  onAction,
  tone = 'default',
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly body: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly tone?: 'default' | 'wash';
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.emptyCard}>
      <View style={[styles.emptyBadge, tone === 'wash' && styles.emptyBadgeWash]}>
        <Icon name={icon} size={20} color={colors.accent.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {actionLabel !== undefined && onAction !== undefined && (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Bordered error-recovery card using semantic red-letter ink and an optional retry CTA. */
export function ErrorStateCard({
  title,
  body,
  retryLabel = 'Try again',
  onRetry,
}: {
  readonly title: string;
  readonly body: string;
  readonly retryLabel?: string;
  readonly onRetry?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" style={styles.errorCard}>
      <View style={styles.errorHeader}>
        <Icon name="alert" size={16} color={colors.text.redLetter} />
        <Text style={styles.errorTitle}>{title}</Text>
      </View>
      <Text style={styles.errorBody}>{body}</Text>
      {onRetry !== undefined && (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={retryLabel}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>{retryLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Floating Undo toast aligned above the bottom navigation bar; auto-dismisses after 5.5s. */
export function UndoToast({
  label,
  onUndo,
  onDismiss,
  bottomOffset,
}: {
  readonly label: string;
  readonly onUndo: () => void;
  readonly onDismiss: () => void;
  readonly bottomOffset: number;
}) {
  const styles = useStyles();

  useEffect(() => {
    const timer = setTimeout(onDismiss, 5500);
    return () => clearTimeout(timer);
  }, [label, onDismiss]);

  return (
    <View accessibilityLiveRegion="polite" style={[styles.undoWrap, { bottom: bottomOffset }]}>
      <View style={styles.undoPill}>
        <Text numberOfLines={1} style={styles.undoLabel}>
          {label}
        </Text>
        <Pressable
          onPress={onUndo}
          accessibilityRole="button"
          accessibilityLabel={`Undo ${label}`}
          style={styles.undoButton}
        >
          <Text style={styles.undoButtonText}>Undo</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    marginHorizontal: SPACING.xl,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.elevated,
  },
  offlineText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  skeletonCard: {
    gap: SPACING.sm,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  skeletonRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  skeletonRowBody: { flex: 1, gap: SPACING.xs },
  skeletonLine: {
    height: 12,
    borderRadius: RADII.pill,
    backgroundColor: THEME.bg.elevated,
  },
  skeletonShort: { width: '34%' },
  skeletonTitle: { width: '58%', height: 14 },
  skeletonWide: { width: '78%' },
  skeletonFull: { width: '100%' },
  skeletonPill: {
    width: 78,
    height: 36,
    borderRadius: RADII.pill,
    backgroundColor: THEME.bg.elevated,
  },
  emptyCard: {
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  emptyBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.bg.elevated,
  },
  emptyBadgeWash: {
    backgroundColor: THEME.accent.wash,
  },
  emptyTitle: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 26,
    color: THEME.text.primary,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
    textAlign: 'center',
    maxWidth: 300,
  },
  errorCard: {
    gap: SPACING.sm,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.text.redLetter,
    backgroundColor: THEME.bg.surface,
    alignItems: 'flex-start',
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  errorTitle: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.redLetter,
  },
  errorBody: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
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
  undoWrap: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    zIndex: 25,
  },
  undoPill: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingLeft: SPACING.lg,
    paddingRight: SPACING.sm,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.nav.bg,
  },
  undoLabel: {
    flex: 1,
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.nav.activeIcon,
  },
  undoButton: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoButtonText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.nav.activeIcon,
    textDecorationLine: 'underline',
  },
}));
