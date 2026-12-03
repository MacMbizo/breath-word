// D1 §4.2 — Reading settings behind "Aa": theme (Parchment · Selah · Lamplight · Curated),
// Lamplight when dark, navigation pill style, book picker style, word tap view, text size, Focus Mode.
import { Pressable, Switch, Text, View } from 'react-native';

import {
  COLORS,
  CURATED_SURFACE_THEMES,
  FONT_SIZES,
  MIN_TOUCH_TARGET,
  RADII,
  SPACING,
  THEME_CHOICES,
  THEME_CHOICE_LABELS,
  type ThemeChoice,
} from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../../theme/ThemeProvider';
import { Sheet } from '../ui/Sheet';

const THEME_NOTES: Record<ThemeChoice, string> = {
  parchment: 'Warm page',
  selah: 'Calm & airy',
  lamplight: 'For night',
  curated: 'Mood by surface',
};

export function ReadingSettingsSheet({ visible, onClose, onFocusMode }: { visible: boolean; onClose: () => void; onFocusMode: () => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { prefs, update, chosen, scriptureSize, colors } = theme;
  // "Lamplight when my device is dark" overrides the pick while the device is dark; picking another
  // theme then means "show me this now", so the override is switched off rather than ignoring the tap.
  const overridden = chosen !== 'curated' && theme.name !== chosen;
  const pick = (choice: ThemeChoice) =>
    update(overridden && choice !== theme.name ? { theme: choice, followSystemDark: false } : { theme: choice });

  return (
    <Sheet visible={visible} title="Reading" onClose={onClose}>
      <View style={styles.section}>
        <Text style={styles.label}>Theme</Text>
        <View style={styles.themes} accessibilityRole="radiogroup">
          {THEME_CHOICES.map((choice) => {
            const selected = chosen === choice;
            return (
              <Pressable
                key={choice}
                onPress={() => pick(choice)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${THEME_CHOICE_LABELS[choice]} theme, ${THEME_NOTES[choice]}`}
                style={[styles.themeCard, selected && styles.themeCardSelected]}
              >
                {choice === 'curated' ? (
                  <View style={[styles.swatch, styles.swatchMix, { borderColor: COLORS.selah.border.subtle }]}>
                    <View style={[styles.swatchStripe, { backgroundColor: COLORS[CURATED_SURFACE_THEMES.read].bg.canvas }]} />
                    <View style={[styles.swatchStripe, { backgroundColor: COLORS[CURATED_SURFACE_THEMES.pray].bg.canvas }]} />
                    <View style={[styles.swatchStripe, { backgroundColor: COLORS[CURATED_SURFACE_THEMES.sanctuary].bg.canvas }]} />
                  </View>
                ) : (
                  <View style={[styles.swatch, { backgroundColor: COLORS[choice].bg.canvas, borderColor: COLORS[choice].border.subtle }]}>
                    <Text style={[styles.swatchNumeral, { color: COLORS[choice].accent.rubric }]}>3</Text>
                  </View>
                )}
                <Text style={[styles.themeName, selected && { color: colors.accent.primary }]}>{THEME_CHOICE_LABELS[choice]}</Text>
                <Text style={styles.themeNote}>{THEME_NOTES[choice]}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.rowTitle}>Lamplight when my device is dark</Text>
            <Text style={styles.rowDetail}>Follows your phone’s dark mode at night</Text>
          </View>
          <Switch
            value={prefs.followSystemDark}
            onValueChange={(value) => update({ followSystemDark: value })}
            accessibilityLabel="Lamplight when my device is dark"
            trackColor={{ true: colors.accent.primary, false: colors.border.strong }}
            thumbColor={colors.bg.surface}
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Navigation pill</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(
            [
              ['labeled', 'Labelled'],
              ['expanded', 'Expanded'],
              ['icon', 'Icons'],
            ] as const
          ).map(([value, label]) => {
            const selected = prefs.navPillStyle === value;
            return (
              <Pressable
                key={value}
                onPress={() => update({ navPillStyle: value })}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.rowDetail}>
          {prefs.navPillStyle === 'labeled'
            ? 'Every tab carries its label inside the bottom pill.'
            : prefs.navPillStyle === 'expanded'
              ? 'Only the active tab expands to show its label.'
              : 'Quiet icons only.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Book picker</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(
            [
              ['grid', 'Editorial grid'],
              ['list', 'Calm list'],
            ] as const
          ).map(([value, label]) => {
            const selected = prefs.bookPickerStyle === value;
            return (
              <Pressable
                key={value}
                onPress={() => update({ bookPickerStyle: value })}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>When you tap a word</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(
            [
              ['card', 'Card'],
              ['interlinear', 'Interlinear'],
            ] as const
          ).map(([value, label]) => {
            const selected = prefs.wordView === value;
            return (
              <Pressable
                key={value}
                onPress={() => update({ wordView: value })}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.rowDetail}>
          {prefs.wordView === 'card'
            ? 'A simple card: the original word, its meaning and parsing.'
            : 'The whole verse in Greek or Hebrew, word by word, with full parsing.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Typesetting</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(
            [
              ['paragraph', 'Paragraph Flow'],
              ['verse', 'Verse-by-verse'],
            ] as const
          ).map(([value, label]) => {
            const selected = prefs.readerLayout === value;
            return (
              <Pressable
                key={value}
                onPress={() => update({ readerLayout: value })}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.rowDetail}>
          {prefs.readerLayout === 'paragraph'
            ? 'Natural literary paragraphs with indented poetry stanzas.'
            : 'Each verse begins on its own line for study.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Reading chrome</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(
            [
              ['standard', 'Standard'],
              ['immersive', 'Immersive'],
              ['focus', 'Focus'],
            ] as const
          ).map(([value, label]) => {
            const selected =
              (value === 'standard' && !prefs.immersiveScroll) ||
              (value === 'immersive' && prefs.immersiveScroll);
            return (
              <Pressable
                key={value}
                onPress={() => {
                  if (value === 'focus') {
                    onClose();
                    onFocusMode();
                  } else {
                    update({ immersiveScroll: value === 'immersive' });
                  }
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.rowDetail}>
          {prefs.immersiveScroll
            ? 'Glide the top bar away as you scroll down; tap the subtle handle or scroll up to restore. Focus shows only the words on the page.'
            : 'Keep the passage bar visible while you read. Choose Focus for only the words on the page.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Signals</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(
            [
              ['quiet', 'Quiet'],
              ['labelled', 'Editorial'],
              ['off', 'Pure'],
            ] as const
          ).map(([value, label]) => {
            const selected = prefs.signalsStyle === value;
            return (
              <Pressable
                key={value}
                onPress={() => update({ signalsStyle: value })}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.rowDetail}>
          {prefs.signalsStyle === 'quiet'
            ? 'Small margin signs paired with quiet underlines.'
            : prefs.signalsStyle === 'labelled'
              ? 'Editorial cards highlighting each promise, command, warning, or wisdom.'
              : 'Pure scripture text without curated signal marks.'}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Text size</Text>
        <View style={styles.sizeRow}>
          <Pressable
            onPress={() => update({ scriptureSize: Math.max(FONT_SIZES.scriptureMin, scriptureSize - 1) })}
            disabled={scriptureSize <= FONT_SIZES.scriptureMin}
            accessibilityRole="button"
            accessibilityLabel="Smaller text"
            style={[styles.sizeButton, scriptureSize <= FONT_SIZES.scriptureMin && styles.disabled]}
          >
            <Text style={[styles.sizeGlyph, { fontSize: 15 }]}>A</Text>
          </Pressable>
          <Text style={[styles.sizePreview, { fontSize: scriptureSize }]} accessibilityLabel={`Text size ${scriptureSize}`}>
            In the beginning
          </Text>
          <Pressable
            onPress={() => update({ scriptureSize: Math.min(FONT_SIZES.scriptureMax, scriptureSize + 1) })}
            disabled={scriptureSize >= FONT_SIZES.scriptureMax}
            accessibilityRole="button"
            accessibilityLabel="Larger text"
            style={[styles.sizeButton, scriptureSize >= FONT_SIZES.scriptureMax && styles.disabled]}
          >
            <Text style={[styles.sizeGlyph, { fontSize: 22 }]}>A</Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}

const useStyles = makeStyles((c, t) => ({
  section: { gap: SPACING.sm + 2 },
  label: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: c.text.secondary,
  },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  themeCard: {
    width: '48%',
    flexGrow: 1,
    gap: SPACING.xxs,
    padding: SPACING.sm,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  themeCardSelected: { borderWidth: 2, borderColor: c.accent.primary },
  swatch: { height: 52, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  swatchMix: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'flex-start' },
  swatchStripe: { flex: 1, height: '100%' },
  swatchNumeral: { fontFamily: t.fonts.display.semibold, fontSize: 28 },
  themeName: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.primary, marginTop: SPACING.xxs },
  themeNote: { fontFamily: t.fonts.ui.regular, fontSize: 12, color: c.text.secondary },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: MIN_TOUCH_TARGET },
  switchText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  rowDetail: { fontFamily: t.fonts.ui.regular, fontSize: 13, lineHeight: 18, color: c.text.secondary },
  segmented: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: RADII.pill, backgroundColor: c.bg.sunken },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.pill },
  segmentSelected: { backgroundColor: c.bg.surface, elevation: 2, shadowColor: c.shadow, shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  segmentText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  segmentTextSelected: { fontFamily: t.fonts.ui.semibold, color: c.text.primary },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  sizeButton: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: MIN_TOUCH_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.bg.sunken,
  },
  sizeGlyph: { fontFamily: t.fonts.scripture.regular, color: c.text.primary },
  sizePreview: { flex: 1, textAlign: 'center', fontFamily: t.fonts.scripture.regular, color: c.text.primary },
  disabled: { opacity: 0.4 },
}));
