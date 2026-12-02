// FR-501 / FR-504 — the card that rises when a Scripture Signals sign is tapped (D1 §4.7–4.8).
//
// One card per mark on the verse (a verse can be both a promise and a command); chips switch
// between them. It names the source on every card and leads into prayer. For a split verse it
// shows the "Relevance" layout (D1 §4.7, owner decisions 2026-11-29): IT SAYS — each part under its
// party ("You", "His people"… and always "God") with a role word and the specific asks and acts;
// THEN — who spoke, through whom, to whom; FOR ME — the owner-approved reading.
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import {
  SIGNAL_READING_NOTE,
  prayerSignalFromCard,
  signalOpeningPrayer,
  signalPartsView,
  type PrayerSignal,
  type SignalCard as SignalCardData,
} from '@breath-and-word/core';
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
  /** FR-507 — open the Truth Chain on this passage. */
  readonly onLinks: (startVerseId: number, endVerseId: number) => void;
  readonly onClose: () => void;
  /** FR-506 — the reader's own marks on this verse, kept apart below the source credit. */
  readonly mine?: ReactNode;
}

/** How far a promise reaches, as the "For me" box names it. */
const REACH_LABELS = { DIRECT: 'Spoken to you', SHARED: 'His people then and now', TRUTH: 'A truth about God' } as const;

/** Long passages are shown in part; the reference always gives the whole range. */
const PREVIEW_CHARS = 420;

export function SignalCard({ cards, passageText, translationCode, onPray, onKeep, onLinks, onClose, mine }: SignalCardProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [cards]);
  const card = cards[Math.min(index, cards.length - 1)];
  if (card === undefined) return null;

  const label = SIGNAL_LABELS[card.category].one;
  const full = passageText(card.startVerseId, card.endVerseId);
  const text = full.length > PREVIEW_CHARS ? `${full.slice(0, PREVIEW_CHARS).trimEnd()}…` : full;
  // Parts are offsets into the whole verse, so they are cut from the full text, never the preview.
  const parts = card.category === 'PROMISE' ? signalPartsView(card, full, translationCode) : [];
  const heading = card.headingPath[card.headingPath.length - 1] ?? card.headingTitle;
  const prayerSignal = prayerSignalFromCard(card, full, translationCode);
  const openingPrayer = signalOpeningPrayer(prayerSignal, card.passageReference);
  const color = colors.signal[card.category.toLowerCase() as 'promise' | 'command' | 'warning' | 'wisdom'];
  const godColor = colors.signal.promise;

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.topRow}>
        <View style={styles.kind}>
          <SignalSign category={card.category} size={18} />
          <Text style={[styles.kindText, { color }]}>{label}</Text>
        </View>
        <Text style={styles.reference}>{card.passageReference}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.closeButton}>
          <Icon name="close" size={18} color={colors.text.secondary} />
        </Pressable>
      </View>

      {cards.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chips}>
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

      <ScrollView key={card.signalId} style={styles.body} contentContainerStyle={styles.bodyContent} bounces={false}>
        {heading !== null && heading !== undefined && <Text style={styles.heading}>{heading}</Text>}

        {parts.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.partLabel}>IT SAYS</Text>
            {parts.map((part, i) => (
              <View key={i} style={styles.ledgerRow}>
                <View style={styles.ledgerParty}>
                  <Text style={[styles.partyName, { color: part.party === 'GOD' ? godColor : colors.signal.command }]}>{part.label}</Text>
                  {part.roleLabel !== '' && <Text style={styles.roleLabel}>{part.roleLabel}</Text>}
                </View>
                <View style={styles.ledgerBody}>
                  <Text style={styles.verse}>{part.text}</Text>
                  {part.chips.length > 0 && (
                    <View style={styles.partChips}>
                      {part.chips.map((chip) => (
                        <Text key={chip} style={[styles.partChip, { borderColor: part.party === 'GOD' ? godColor : colors.signal.command }]}>
                          {chip}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            ))}
          </View>
        ) : (
          text !== '' && <Text style={styles.verse}>{text}</Text>
        )}

        {card.context !== null && (
          <View style={styles.section}>
            <Text style={styles.partLabel}>{parts.length > 0 ? 'THEN' : 'SPOKEN'}</Text>
            <Text style={styles.contextLine}>{card.context.contextLine}</Text>
          </View>
        )}

        {card.reading !== null && (
          <View style={styles.forMe}>
            <View style={styles.forMeTop}>
              <Text style={[styles.partLabel, { color: colors.accent.primary }]}>FOR ME</Text>
              <Text style={styles.reachText}>{REACH_LABELS[card.reading.reach]}</Text>
            </View>
            <Text style={styles.forMeText}>{card.reading.reading}</Text>
            <Text style={styles.note}>{SIGNAL_READING_NOTE}</Text>
          </View>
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
        <Pressable onPress={() => onLinks(card.startVerseId, card.endVerseId)} accessibilityRole="button" style={styles.secondary}>
          <Text style={styles.secondaryText}>Linked passages</Text>
        </Pressable>
        <Text style={styles.credit}>{card.source.attributionText}</Text>
        {mine !== undefined && <View style={styles.mine}>{mine}</View>}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c, t) => ({
  card: {
    flexShrink: 1,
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
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: SPACING.md },
  chipRow: { flexGrow: 0, flexShrink: 0 },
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
  section: { gap: SPACING.xs },
  partLabel: { fontFamily: t.fonts.ui.semibold, fontSize: 11, letterSpacing: 1, color: c.text.secondary },
  ledgerRow: { flexDirection: 'row', gap: SPACING.md },
  ledgerParty: { width: 84, paddingTop: 3, gap: 2 },
  partyName: { fontFamily: t.fonts.scripture.medium, fontSize: FONT_SIZES.uiSm + 1 },
  roleLabel: { fontFamily: t.fonts.ui.regular, fontSize: 12, color: c.text.secondary },
  ledgerBody: { flex: 1, gap: SPACING.xs },
  partChips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xxs + 2 },
  partChip: {
    fontFamily: t.fonts.ui.medium,
    fontSize: 12,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: c.bg.sunken,
    color: c.text.primary,
  },
  contextLine: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm + 1, lineHeight: (FONT_SIZES.uiSm + 1) * 1.5, color: c.text.primary },
  forMe: { gap: SPACING.xs, padding: SPACING.md + 2, borderRadius: 16, backgroundColor: c.bg.sunken },
  forMeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  reachText: { fontFamily: t.fonts.ui.regular, fontSize: 12, color: c.text.secondary },
  forMeText: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd + 3, lineHeight: (FONT_SIZES.uiMd + 3) * 1.5, color: c.text.primary },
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
  mine: { paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: c.border.subtle },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary, textAlign: 'center' },
}));
