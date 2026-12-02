// FR-506 — the reader's own marks (D1 §4.7). A curated sign is an outline in the margin; the
// reader's own is the same sign cut out of a filled seal, so the two layers are told apart by shape
// as well as by label. A mark the reader names themselves carries a quill.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  formatCanonicalRange,
  PERSONAL_MARK_NAME_MAX,
  PERSONAL_MARK_NOTE_MAX,
  personalMarkName,
  personalMarkNames,
  SIGNAL_CATEGORY_ORDER,
  type PersonalSignal,
  type PersonalSignalCategory,
  type PrayerSignal,
} from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../../theme/ThemeProvider';
import { useCoreRuntime } from '../CoreRuntime';
import { Icon } from '../nav/Icon';
import { useCoreStore } from '../useCoreStore';

import { SIGNAL_LABELS, SignalSign } from './SignalSign';

/** The filled seal that tells the reader's own mark from a curated sign. */
export function PersonalSign({ category, size = 20 }: { category: PersonalSignalCategory; size?: number }) {
  const { colors } = useTheme();
  const fill =
    category === 'CUSTOM' ? colors.accent.primary : colors.signal[category.toLowerCase() as 'promise' | 'command' | 'warning' | 'wisdom'];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: fill }}>
      <SignalSign category={category} size={Math.round(size * 0.68)} color={colors.bg.surface} />
    </View>
  );
}

/** What a mark sheet was opened for: a verse to mark, or a mark to change. */
export interface MarkTarget {
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly mark?: PersonalSignal;
}

export function markTarget(verseId: number): MarkTarget {
  return { startVerseId: verseId, endVerseId: verseId };
}

/** The reader's marks on one verse, each opening for change, and a way to add another. */
export function PersonalMarkList({
  marks,
  titled = false,
  onEdit,
  onAdd,
}: {
  marks: readonly PersonalSignal[];
  /** Name the list, where it stands below a curated card. */
  titled?: boolean;
  onEdit: (mark: PersonalSignal) => void;
  onAdd: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.list}>
      {titled && marks.length > 0 && <Text style={styles.kicker}>{marks.length === 1 ? 'Your mark' : 'Your marks'}</Text>}
      {marks.map((mark) => (
        <Pressable
          key={mark.id}
          onPress={() => onEdit(mark)}
          accessibilityRole="button"
          accessibilityLabel={`Your mark: ${personalMarkName(mark)}. ${mark.note ?? ''} Change`}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <PersonalSign category={mark.category} size={26} />
          <View style={styles.rowBody}>
            <Text style={styles.rowName}>{personalMarkName(mark)}</Text>
            {mark.note !== null && <Text style={styles.rowNote}>{mark.note}</Text>}
            {mark.locked && <Text style={styles.rowLocked}>Unlock your Private Vault to read this.</Text>}
          </View>
          <Icon name="chevronRight" size={16} color={colors.text.secondary} />
        </Pressable>
      ))}
      <Pressable onPress={onAdd} accessibilityRole="button" style={styles.add}>
        <Text style={styles.addText}>{marks.length === 0 ? 'Add your own mark' : 'Add another mark'}</Text>
      </Pressable>
    </View>
  );
}

/** The card for a verse that only the reader has marked (or with the curated layer hidden). */
export function PersonalMarkCard({
  verseId,
  text,
  marks,
  onEdit,
  onAdd,
  onPray,
  onLinks,
  onClose,
}: {
  verseId: number;
  text: string;
  marks: readonly PersonalSignal[];
  onEdit: (mark: PersonalSignal) => void;
  onAdd: () => void;
  onPray: (reference: string, text: string, signal: PrayerSignal | undefined) => void;
  /** FR-507 — open the Truth Chain on this verse. */
  onLinks: () => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reference = formatCanonicalRange(verseId, verseId);
  const kind = marks.map((mark) => mark.category).find((category) => category !== 'CUSTOM');
  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.topRow}>
        <Text style={[styles.kicker, styles.grow]}>{marks.length === 1 ? 'Your mark' : 'Your marks'}</Text>
        <Text style={styles.reference}>{reference}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={styles.closeSmall}>
          <Icon name="close" size={18} color={colors.text.secondary} />
        </Pressable>
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} bounces={false}>
        <Text style={styles.verse} numberOfLines={5}>
          {text}
        </Text>
        <PersonalMarkList marks={marks} onEdit={onEdit} onAdd={onAdd} />
        <Pressable onPress={() => onPray(reference, text, kind === undefined ? undefined : { category: kind, verse: text })} accessibilityRole="button" style={styles.primary}>
          <Text style={styles.primaryText}>{kind === 'PROMISE' ? 'Pray this promise' : 'Pray this'}</Text>
        </Pressable>
        <Pressable onPress={onLinks} accessibilityRole="button" style={styles.secondary}>
          <Text style={styles.secondaryText}>Linked passages</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** Add or change a mark: what it is to the reader, and a note if they want one. */
export function PersonalMarkSheet({ target, text, onClose }: { target: MarkTarget; text: string; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { stores } = useCoreRuntime();
  const { marks, error } = useCoreStore(stores.personalSignals);
  const { mark } = target;
  const [category, setCategory] = useState<PersonalSignalCategory | null>(mark?.category ?? null);
  const [name, setName] = useState(mark?.label ?? '');
  const [naming, setNaming] = useState(false);
  const [note, setNote] = useState(mark?.note ?? '');
  const [saving, setSaving] = useState(false);

  const reference = formatCanonicalRange(target.startVerseId, target.endVerseId);
  const used = personalMarkNames(marks);
  const locked = mark?.locked === true;
  const typing = naming || (category === 'CUSTOM' && !used.includes(name));
  const ready = !saving && !locked && category !== null && (category !== 'CUSTOM' || name.trim() !== '');

  const close = () => {
    stores.personalSignals.getState().clearError();
    onClose();
  };
  const run = async (action: () => Promise<boolean>) => {
    setSaving(true);
    const done = await action();
    setSaving(false);
    if (done) close();
  };
  const save = () => {
    if (!ready || category === null) return;
    void run(() =>
      stores.personalSignals
        .getState()
        .save({ startVerseId: target.startVerseId, endVerseId: target.endVerseId, category, label: name, note }, mark?.id),
    );
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {mark === undefined ? `Mark ${reference}` : reference}
            </Text>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
              <Icon name="close" size={18} color={colors.text.secondary} />
            </Pressable>
          </View>
          <Text style={styles.preview} numberOfLines={3}>
            {text}
          </Text>
          {locked ? (
            <Text style={styles.message}>Unlock your Private Vault to read or change this mark.</Text>
          ) : (
            <>
              <Text style={styles.label}>What is this verse to you?</Text>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {SIGNAL_CATEGORY_ORDER.map((kind) => (
                  <MarkChip
                    key={kind}
                    label={SIGNAL_LABELS[kind].one}
                    category={kind}
                    on={category === kind}
                    onPress={() => {
                      setCategory(kind);
                      setNaming(false);
                    }}
                  />
                ))}
                {used.map((own) => (
                  <MarkChip
                    key={own}
                    label={own}
                    category="CUSTOM"
                    on={category === 'CUSTOM' && !naming && name === own}
                    onPress={() => {
                      setCategory('CUSTOM');
                      setName(own);
                      setNaming(false);
                    }}
                  />
                ))}
                <MarkChip
                  label="Name your own"
                  category="CUSTOM"
                  on={category === 'CUSTOM' && typing}
                  onPress={() => {
                    if (!typing) setName('');
                    setCategory('CUSTOM');
                    setNaming(true);
                  }}
                />
              </View>
              {category === 'CUSTOM' && typing && (
                <TextInput
                  autoFocus={naming}
                  value={name}
                  onChangeText={setName}
                  maxLength={PERSONAL_MARK_NAME_MAX}
                  placeholder="Courage"
                  placeholderTextColor={colors.text.secondary}
                  accessibilityLabel="Name of your mark"
                  returnKeyType="done"
                  style={styles.input}
                />
              )}
              <TextInput
                value={note}
                onChangeText={setNote}
                maxLength={PERSONAL_MARK_NOTE_MAX}
                multiline
                placeholder="A note, if you like"
                placeholderTextColor={colors.text.secondary}
                accessibilityLabel="Note"
                style={[styles.input, styles.note]}
              />
              {error !== null && (
                <Text accessibilityRole="alert" style={styles.message}>
                  {error.userMessage}
                </Text>
              )}
              <Pressable onPress={save} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }} style={[styles.primary, !ready && styles.disabled]}>
                <Text style={styles.primaryText}>{mark === undefined ? 'Mark this verse' : 'Save'}</Text>
              </Pressable>
            </>
          )}
          {mark !== undefined && (
            <Pressable onPress={() => void run(() => stores.personalSignals.getState().remove(mark.id))} disabled={saving} accessibilityRole="button" style={styles.add}>
              <Text style={styles.addText}>Remove this mark</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function MarkChip({ label, category, on, onPress }: { label: string; category: PersonalSignalCategory; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.chip, on && styles.chipOn]}>
      <PersonalSign category={category} size={20} />
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c, t) => ({
  fill: { flex: 1 },
  grow: { flex: 1 },
  backdrop: { flex: 1, minHeight: 60, backgroundColor: c.shadow, opacity: 0.35 },
  sheet: { flexGrow: 0, flexShrink: 1, borderTopLeftRadius: RADII.lg, borderTopRightRadius: RADII.lg, backgroundColor: c.bg.surface },
  sheetContent: { gap: SPACING.md, padding: SPACING.xl },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // Literata: Cormorant's old-style "1" reads as a Roman "I" in a reference.
  sheetTitle: { flexShrink: 1, fontFamily: t.fonts.scripture.medium, fontSize: 21, color: c.text.primary },
  close: { minWidth: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  preview: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiSm + 1, lineHeight: (FONT_SIZES.uiSm + 1) * 1.5, color: c.text.secondary },
  label: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.lg,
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
  note: { minHeight: 88, maxHeight: 160, textAlignVertical: 'top' },
  message: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  primary: {
    minHeight: MIN_TOUCH_TARGET + 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  secondary: { minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.pill, backgroundColor: c.bg.elevated },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.onAccent },
  disabled: { opacity: 0.5 },
  list: { gap: SPACING.xs },
  row: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: 16,
    backgroundColor: c.bg.sunken,
  },
  rowPressed: { backgroundColor: c.bg.elevated },
  rowBody: { flex: 1, gap: 2 },
  rowName: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  rowNote: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, lineHeight: FONT_SIZES.uiSm * 1.45, color: c.text.primary },
  rowLocked: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  add: { minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  addText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: SPACING.md },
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
  kicker: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 1.2, textTransform: 'uppercase', color: c.accent.primary },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs + 1, color: c.text.secondary },
  closeSmall: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  verse: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd + 1, lineHeight: (FONT_SIZES.uiMd + 1) * 1.55, color: c.text.primary },
}));
