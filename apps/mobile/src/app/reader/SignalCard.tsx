// FR-501 / FR-504 — the card that rises when a Scripture Signals sign is tapped (D1 §4.7–4.8).
//
// One card per mark on the verse (a verse can be both a promise and a command); chips switch
// between them. It names the source on every card, splits "your part" from "his promise" when the
// pack carries a condition for this translation, and leads into prayer.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { signalOpeningPrayer, type PrayerSignal, type SignalCard as SignalCardData } from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../../theme/ThemeProvider';
import { Icon } from '../nav/Icon';

import { SIGNAL_LABELS, SignalSign } from './SignalSign';

export interface SignalCardProps {
  readonly cards: readonly SignalCardData[];
  /** The card's passage in the reader's translation (verses outside the open chapter are left out). */
  readonly passageText: (startVerseId: number, endVerseId: number) => string;
  readonly translationCode: string;
  readonly onPray: (reference: string, text: string, signal: PrayerSignal) => void;
  readonly onKeep: () => void;
  readonly onClose: () => void;
}

/** Long passages are shown in part; the reference always gives the whole range. */
const PREVIEW_CHARS = 420;

export function SignalCard({ cards, passageText, translationCode, onPray, onKeep, onClose }: SignalCardProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [cards]);
  const card = cards[Math.min(index, cards.length - 1)];
  if (card === undefined) return null;

  const label = SIGNAL_LABELS[card.category].one;
  const full = passageText(card.startVerseId, card.endVerseId);
  const text = full.length > PREVIEW_CHARS ? `${full.slice(0, PREVIEW_CHARS).trimEnd()}…` : full;
  const condition = card.category === 'PROMISE' ? card.conditions.find((c) => c.translationCode === translationCode) : undefined;
  const yourPart = condition === undefined ? '' : text.slice(0, condition.conditionEndChar).trim();
  const hisPromise = condition === undefined ? '' : text.slice(condition.conditionEndChar).trim();
  const heading = card.headingPath[card.headingPath.length - 1] ?? card.headingTitle;
  const prayerSignal: PrayerSignal =
    condition === undefined ? { category: card.category } : { category: card.category, condition: { yourPart, hisPromise } };
  const openingPrayer = signalOpeningPrayer(prayerSignal, card.passageReference);
  const color = colors.signal[card.category.toLowerCase() as 'promise' | 'command' | 'warning' | 'wisdom'];

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.topRow}>
        <View style={styles.kind}>
          <SignalSign category={card.category} size={18} />
          <Text style={[styles.kindText, { color }]}>{condition === undefined ? label : `${label} with a condition`}</Text>
        </View>
        <Text style={styles.reference}>{card.passageReference}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.closeButton}>
          <Icon name="close" size={18} color={colors.text.secondary} />
        </Pressable>
      </View>

      {cards.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {cards.map((c, i) => (
            <Pressable
              key={c.signalId}
              onPress={() => setIndex(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: i === index }}
              style={[styles.chip, i === index && styles.chipActive]}
            >
              <SignalSign category={c.category} size={14} />
              <Text style={styles.chipText} numberOfLines={1}>
                {c.headingPath[c.headingPath.length - 1] ?? SIGNAL_LABELS[c.category].one}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {heading !== null && heading !== undefined && <Text style={styles.heading}>{heading}</Text>}

      {condition !== undefined ? (
        <View style={styles.split}>
          <Text style={styles.partLabel}>YOUR PART</Text>
          <Text style={styles.verse}>{yourPart}</Text>
          <View style={styles.promiseBox}>
            <Text style={[styles.partLabel, { color }]}>HIS PROMISE</Text>
            <Text style={styles.promise}>{hisPromise}</Text>
          </View>
          <Text style={styles.note}>Split where the sentence itself sets the condition.</Text>
        </View>
      ) : (
        text !== '' && <Text style={styles.verse}>{text}</Text>
      )}

      <View style={styles.opening}>
        <Text style={styles.partLabel}>A PRAYER TO BEGIN</Text>
        <Text style={styles.openingText}>{openingPrayer}</Text>
      </View>

      <Pressable onPress={() => onPray(card.passageReference, full, prayerSignal)} accessibilityRole="button" style={styles.primary}>
        <Text style={styles.primaryText}>{card.category === 'PROMISE' ? 'Pray this promise' : 'Pray this'}</Text>
      </Pressable>
      <Pressable onPress={onKeep} accessibilityRole="button" style={styles.secondary}>
        <Text style={styles.secondaryText}>Keep in a prayer pool</Text>
      </Pressable>
      <Text style={styles.credit}>{card.source.attributionText}</Text>
    </View>
  );
}

const useStyles = makeStyles((c, t) => ({
  card: {
    gap: SPACING.md,
    padding: SPACING.lg + 2,
    borderRadius: 24,
    backgroundColor: c.bg.surface,
    borderWidth: t.dark ? 1 : 0,
    borderColor: c.border.strong,
    shadowColor: c.shadow,
    shadowOpacity: t.dark ? 0.5 : 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  kind: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  kindText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 1.2, textTransform: 'uppercase' },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs + 1, color: c.text.secondary },
  closeButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: SPACING.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs + 2,
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.strong,
  },
  chipActive: { backgroundColor: c.bg.elevated },
  chipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs + 1, color: c.text.primary, maxWidth: 180 },
  heading: { fontFamily: t.fonts.display.semibold, fontSize: 22, color: c.text.primary },
  verse: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd + 1, lineHeight: (FONT_SIZES.uiMd + 1) * 1.55, color: c.text.primary },
  split: { gap: SPACING.xs },
  partLabel: { fontFamily: t.fonts.ui.semibold, fontSize: 11, letterSpacing: 1, color: c.text.secondary },
  promiseBox: { gap: SPACING.xxs, marginTop: SPACING.xs, padding: SPACING.md, borderRadius: 16, backgroundColor: c.bg.sunken },
  promise: { fontFamily: t.fonts.display.semibold, fontSize: 24, lineHeight: 30, color: c.text.primary },
  primary: {
    minHeight: MIN_TOUCH_TARGET + 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiMd, color: c.text.onAccent },
  secondary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  note: { fontFamily: t.fonts.ui.regular, fontSize: 11, color: c.text.secondary },
  opening: { gap: SPACING.xxs, padding: SPACING.md, borderRadius: 16, borderWidth: 1, borderColor: c.border.subtle },
  openingText: {
    fontFamily: t.fonts.scripture.italic,
    fontSize: FONT_SIZES.uiSm + 1,
    lineHeight: (FONT_SIZES.uiSm + 1) * 1.55,
    color: c.text.primary,
  },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary, textAlign: 'center' },
}));
