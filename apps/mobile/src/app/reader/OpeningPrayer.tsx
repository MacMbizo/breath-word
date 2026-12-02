// FR-504 — "A prayer to begin", mobile (D1 §4.8): the opening prayer with a blank the reader fills with
// what they bring. The words stay on this device and are not stored.
// A ScrollView around this needs keyboardShouldPersistTaps="handled": the sheet is its React child, and
// otherwise the first tap in the sheet only closes the keyboard.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { openingPrayer, PRAYER_FOCUS_CHOICES, PRAYER_FOCUS_MAX, type PrayerSignal } from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../../theme/ThemeProvider';
import { Icon } from '../nav/Icon';

export function OpeningPrayer({ signal, reference, onFocus }: { signal: PrayerSignal; reference: string; onFocus: (words: string) => void }) {
  const styles = useStyles();
  const [choosing, setChoosing] = useState(false);
  const { before, focus, after } = openingPrayer(signal, reference);
  const open = () => setChoosing(true);
  return (
    <View style={styles.box}>
      <Text style={styles.label}>A PRAYER TO BEGIN</Text>
      <Text style={styles.prayer}>
        {before}
        <Text onPress={open} style={styles.blank}>
          {focus}
        </Text>
        {after}
      </Text>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`You bring ${focus}. Change`} style={styles.change}>
        <Text style={styles.changeText}>Change what you bring</Text>
      </Pressable>
      {choosing && (
        <FocusSheet
          focus={focus}
          onChoose={(words) => {
            onFocus(words);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </View>
  );
}

function FocusSheet({ focus, onChoose, onClose }: { focus: string; onChoose: (words: string) => void; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [own, setOwn] = useState(PRAYER_FOCUS_CHOICES.includes(focus) ? '' : focus);
  const ready = own.trim() !== '';
  const use = () => {
    if (ready) onChoose(own);
  };
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              What do you bring?
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
              <Icon name="close" size={18} color={colors.text.secondary} />
            </Pressable>
          </View>
          <View style={styles.chips}>
            {PRAYER_FOCUS_CHOICES.map((choice) => (
              <Pressable
                key={choice}
                onPress={() => onChoose(choice)}
                accessibilityRole="button"
                accessibilityState={{ selected: focus === choice }}
                style={[styles.chip, focus === choice && styles.chipOn]}
              >
                <Text style={[styles.chipText, focus === choice && styles.chipTextOn]}>{choice}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={own}
            onChangeText={setOwn}
            onSubmitEditing={use}
            maxLength={PRAYER_FOCUS_MAX}
            placeholder="Or your own words: my son’s exams"
            placeholderTextColor={colors.text.secondary}
            accessibilityLabel="Your own words"
            returnKeyType="done"
            style={styles.input}
          />
          <Pressable onPress={use} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }} style={[styles.primary, !ready && styles.disabled]}>
            <Text style={styles.primaryText}>Use my words</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) => ({
  box: { gap: SPACING.xxs, padding: SPACING.md, borderRadius: 16, borderWidth: 1, borderColor: c.border.subtle },
  label: { fontFamily: t.fonts.ui.semibold, fontSize: 11, letterSpacing: 1, color: c.text.secondary },
  prayer: {
    fontFamily: t.fonts.scripture.italic,
    fontSize: FONT_SIZES.uiSm + 1,
    lineHeight: (FONT_SIZES.uiSm + 1) * 1.55,
    color: c.text.primary,
  },
  blank: { color: c.accent.onWash, backgroundColor: c.accent.wash, textDecorationLine: 'underline' },
  change: { minHeight: MIN_TOUCH_TARGET, alignSelf: 'flex-start', justifyContent: 'center' },
  changeText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
  fill: { flex: 1 },
  backdrop: { flex: 1, minHeight: 60, backgroundColor: c.shadow, opacity: 0.35 },
  sheet: { flexGrow: 0, flexShrink: 1, borderTopLeftRadius: RADII.lg, borderTopRightRadius: RADII.lg, backgroundColor: c.bg.surface },
  sheetContent: { gap: SPACING.md, padding: SPACING.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1, fontFamily: t.fonts.display.semibold, fontSize: 26, color: c.text.primary },
  close: { minWidth: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  chipOn: { borderColor: c.text.primary, backgroundColor: c.bg.sunken },
  chipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  chipTextOn: { fontFamily: t.fonts.ui.semibold },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
    fontFamily: t.fonts.ui.regular,
    fontSize: FONT_SIZES.uiSm + 1,
    color: c.text.primary,
  },
  primary: { minHeight: MIN_TOUCH_TARGET + 4, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.pill, backgroundColor: c.accent.primary },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.onAccent },
  disabled: { opacity: 0.5 },
}));
