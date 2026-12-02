// FR-506 — "Your marks": every verse the reader has marked, in Bible order, with their notes. Opens
// from Collections; choosing one opens the reader at that verse.
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';

import { useRouter } from 'expo-router';

import { filterPersonalMarks, PASSAGE_FILTER_MIN, personalMarkName, type PersonalSignal } from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';

import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { PersonalSign } from './reader/PersonalMarks';
import { useCoreStore } from './useCoreStore';

export function MyMarksScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { stores } = useCoreRuntime();
  const clearance = useNavClearance();
  const { status, marks, texts, error } = useCoreStore(stores.personalSignals);
  const { location, translations } = useCoreStore(stores.reader);
  const [query, setQuery] = useState('');

  const packId = location?.packId ?? translations[0]?.packId;
  const translationCode = location?.translationCode ?? translations[0]?.translationCode;

  useEffect(() => {
    if (stores.reader.getState().translations.length === 0) void stores.reader.getState().loadTranslations();
    void stores.personalSignals.getState().load();
  }, [stores]);
  useEffect(() => {
    if (packId !== undefined && translationCode !== undefined) void stores.personalSignals.getState().loadTexts({ packId, translationCode });
  }, [stores, marks, packId, translationCode]);

  const shown = useMemo(() => filterPersonalMarks(marks, texts, query), [marks, texts, query]);

  const read = (verseId: number) => {
    if (packId === undefined || translationCode === undefined) return;
    void stores.reader.getState().openVerse({ packId, translationCode }, verseId);
    router.dismissTo('/read');
  };

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingBottom: clearance }]}
      data={shown}
      keyExtractor={(mark) => mark.id}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Your marks
          </Text>
          {marks.length > PASSAGE_FILTER_MIN && (
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Find a word, name or reference"
              placeholderTextColor={colors.text.secondary}
              accessibilityLabel="Find in your marks"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.input}
            />
          )}
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.lede}>
          {error !== null
            ? error.userMessage
            : query.trim() !== ''
              ? 'None of your marks has those words.'
              : status === 'ready'
                ? 'You have not marked a verse yet. Tap the margin beside a verse to mark it.'
                : ''}
        </Text>
      }
      renderItem={({ item }) => <MarkRow mark={item} text={texts.get(item.id) ?? ''} onPress={() => read(item.startVerseId)} />}
    />
  );
}

function MarkRow({ mark, text, onPress }: { mark: PersonalSignal; text: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${personalMarkName(mark)}, ${mark.passageReference}. Read`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardHeader}>
        <PersonalSign category={mark.category} size={22} />
        <Text style={styles.name} numberOfLines={1}>
          {personalMarkName(mark)}
        </Text>
        <Text style={styles.reference}>{mark.passageReference}</Text>
        <Icon name="chevronRight" size={16} color={colors.text.secondary} />
      </View>
      {text !== '' && <Text style={styles.verse}>{text}</Text>}
      {mark.note !== null && <Text style={styles.note}>{mark.note}</Text>}
      {mark.locked && <Text style={styles.reference}>Unlock your Private Vault to read this.</Text>}
    </Pressable>
  );
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xl, gap: SPACING.sm },
  header: { gap: SPACING.sm, marginBottom: SPACING.sm },
  title: { fontFamily: t.fonts.display.semibold, fontSize: 38, lineHeight: 46, color: c.text.primary },
  lede: { fontFamily: t.fonts.scripture.italic, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.5, color: c.text.secondary },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
    fontFamily: t.fonts.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.primary,
  },
  card: { gap: SPACING.sm, padding: SPACING.lg, borderRadius: 18, backgroundColor: c.bg.surface, borderWidth: 1, borderColor: c.border.subtle },
  pressed: { backgroundColor: c.bg.elevated },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  name: { flex: 1, fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  reference: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs + 1, color: c.text.secondary },
  verse: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.55, color: c.text.primary },
  note: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, lineHeight: FONT_SIZES.uiSm * 1.45, color: c.text.secondary },
}));
