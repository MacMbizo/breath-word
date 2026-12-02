// FR-502 — Collections (D1 §4.7): the passages gathered in the open book ("Promises in Romans") and
// the named collections (the Beatitudes, the "I AM" sayings …). Each opens as a list with a filter;
// choosing a passage opens the reader at that verse. All data comes through the headless stores.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useRouter, type Href } from 'expo-router';

import {
  bookName,
  filterPassages,
  PASSAGE_FILTER_MIN,
  SIGNAL_CATEGORY_ORDER,
  type PassageListEntry,
  type PassageListKind,
} from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { PersonalSign } from './reader/PersonalMarks';
import { SIGNAL_LABELS, SignalSign } from './reader/SignalSign';
import { useCoreStore } from './useCoreStore';
import { makeStyles, useTheme } from '../theme/ThemeProvider';

/** Long passages are shown in part; the reference always names the whole range. */
const PREVIEW_CHARS = 240;

/** The route for a list: `/collections?id=beatitudes` or `/collections?book=45&category=PROMISE`. */
export function passageListHref(list: PassageListKind): Href {
  return list.kind === 'collection'
    ? { pathname: '/collections', params: { id: list.collectionId } }
    : { pathname: '/collections', params: { book: String(list.bookNumber), category: list.category } };
}

export function CollectionsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { stores } = useCoreRuntime();
  const clearance = useNavClearance();
  const { status, available, collections, bookNumber, bookCounts, error } = useCoreStore(stores.passages);
  const { location } = useCoreStore(stores.reader);
  const { marks } = useCoreStore(stores.personalSignals);
  const openBook = location?.bookNumber;

  useEffect(() => {
    void stores.passages.getState().loadOverview(openBook);
    void stores.personalSignals.getState().load();
  }, [stores, openBook]);

  const categories = bookCounts === null ? [] : SIGNAL_CATEGORY_ORDER.filter((category) => bookCounts[category] > 0);

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
      <Text accessibilityRole="header" style={styles.title}>
        Collections
      </Text>
      <Pressable
        onPress={() => router.push({ pathname: '/collections', params: { mine: '1' } })}
        accessibilityRole="button"
        accessibilityLabel={`Your marks, ${passages(marks.length)}`}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      >
        <PersonalSign category="CUSTOM" size={22} />
        <Text style={styles.rowTitle}>Your marks</Text>
        <Text style={styles.count}>{marks.length}</Text>
      </Pressable>
      {status === 'idle' && <ActivityIndicator color={colors.accent.primary} />}
      {error !== null && <Text style={styles.lede}>{error.userMessage}</Text>}
      {status === 'ready' && !available && (
        <View style={styles.empty}>
          <Text style={styles.lede}>Download the Scripture Signals pack from Library to see the passages gathered here.</Text>
          <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" style={styles.secondary}>
            <Text style={styles.secondaryText}>Open Library</Text>
          </Pressable>
        </View>
      )}
      {bookNumber !== null && bookCounts !== null && categories.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.label}>{`In ${bookName(bookNumber)}`}</Text>
          {categories.map((category) => (
            <Pressable
              key={category}
              onPress={() => router.push(passageListHref({ kind: 'book', bookNumber, category }))}
              accessibilityRole="button"
              accessibilityLabel={`${SIGNAL_LABELS[category].many} in ${bookName(bookNumber)}, ${bookCounts[category]}`}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <SignalSign category={category} size={20} />
              <Text style={styles.rowTitle}>{SIGNAL_LABELS[category].many}</Text>
              <Text style={styles.count}>{bookCounts[category]}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {collections.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.label}>Across the Bible</Text>
          {collections.map((collection) => (
            <Pressable
              key={collection.collectionId}
              onPress={() => router.push(passageListHref({ kind: 'collection', collectionId: collection.collectionId }))}
              accessibilityRole="button"
              accessibilityLabel={`${collection.title}, ${passages(collection.itemCount)}`}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <Text style={styles.rowTitle}>{collection.title}</Text>
              <Text style={styles.count}>{passages(collection.itemCount)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

export function PassageListScreen({ list }: { list: PassageListKind }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { stores } = useCoreRuntime();
  const clearance = useNavClearance();
  const { open, error } = useCoreStore(stores.passages);
  const { location, translations } = useCoreStore(stores.reader);
  const [query, setQuery] = useState('');

  // The words come from the translation the reader has open, else the first one installed.
  const packId = location?.packId ?? translations[0]?.packId;
  const translationCode = location?.translationCode ?? translations[0]?.translationCode;

  useEffect(() => {
    if (stores.reader.getState().translations.length === 0) void stores.reader.getState().loadTranslations();
  }, [stores]);

  useEffect(() => {
    void stores.passages
      .getState()
      .openList(list, packId === undefined || translationCode === undefined ? undefined : { packId, translationCode });
    return () => stores.passages.getState().closeList();
  }, [stores, list, packId, translationCode]);

  const entries = useMemo(() => filterPassages(open?.entries ?? [], query), [open, query]);

  const read = (verseId: number) => {
    if (packId === undefined || translationCode === undefined) return;
    void stores.reader.getState().openVerse({ packId, translationCode }, verseId);
    router.dismissTo('/read');
  };

  if (open === null) {
    return (
      <View style={[styles.root, styles.content]}>
        {error === null ? <ActivityIndicator color={colors.accent.primary} /> : <Text style={styles.lede}>{error.userMessage}</Text>}
      </View>
    );
  }

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={[styles.listContent, { paddingBottom: clearance }]}
      data={entries}
      keyExtractor={(entry) => entry.key}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <Text accessibilityRole="header" style={styles.title}>
            {open.title}
          </Text>
          <Text style={styles.count} accessibilityLiveRegion="polite">
            {query.trim() === '' ? passages(open.entries.length) : `${entries.length} of ${passages(open.entries.length)}`}
          </Text>
          {open.entries.length > PASSAGE_FILTER_MIN && (
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Find a word or reference"
              placeholderTextColor={colors.text.secondary}
              accessibilityLabel="Find in this list"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.input}
            />
          )}
        </View>
      }
      ListEmptyComponent={<Text style={styles.lede}>No passage here has those words.</Text>}
      ListFooterComponent={
        <View style={styles.credits}>
          {open.credits.map((credit) => (
            <Text key={credit} style={styles.credit}>
              {credit}
            </Text>
          ))}
        </View>
      }
      renderItem={({ item }) => <PassageRow entry={item} onPress={() => read(item.startVerseId)} />}
    />
  );
}

function PassageRow({ entry, onPress }: { entry: PassageListEntry; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const text = entry.text ?? '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Read ${entry.passageReference}`}
      style={({ pressed }) => [styles.card, pressed && styles.rowPressed]}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.reference}>{entry.passageReference}</Text>
        <Icon name="chevronRight" size={16} color={colors.text.secondary} />
      </View>
      {entry.heading !== null && <Text style={styles.heading}>{entry.heading}</Text>}
      {text !== '' && (
        <Text style={styles.verse}>{text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text}</Text>
      )}
    </Pressable>
  );
}

function passages(count: number): string {
  return count === 1 ? '1 passage' : `${count} passages`;
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xl, gap: SPACING.xl },
  listContent: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xl, gap: SPACING.sm },
  listHeader: { gap: SPACING.sm, marginBottom: SPACING.sm },
  title: { fontFamily: t.fonts.display.semibold, fontSize: 38, lineHeight: 46, color: c.text.primary },
  lede: {
    fontFamily: t.fonts.scripture.italic,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.5,
    color: c.text.secondary,
  },
  section: { gap: SPACING.sm },
  label: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: c.text.secondary,
  },
  row: {
    minHeight: MIN_TOUCH_TARGET + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: 18,
    backgroundColor: c.bg.surface,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  rowPressed: { backgroundColor: c.bg.elevated },
  rowTitle: { flex: 1, fontFamily: t.fonts.display.semibold, fontSize: 21, lineHeight: 27, color: c.text.primary },
  count: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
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
  card: {
    gap: SPACING.xs,
    padding: SPACING.lg,
    borderRadius: 18,
    backgroundColor: c.bg.surface,
    borderWidth: 1,
    borderColor: c.border.subtle,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  heading: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  verse: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.55,
    color: c.text.primary,
  },
  credits: { gap: SPACING.xs, marginTop: SPACING.lg },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary, textAlign: 'center' },
  empty: { gap: SPACING.md, alignItems: 'flex-start' },
  secondary: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + 2,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
}));
