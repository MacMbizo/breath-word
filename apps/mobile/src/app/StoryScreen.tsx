// FR-508 — Unfolding Story, mobile (D1 §4.8): an era timeline, and the era's passages in the order they
// happened, with psalms standing in the moment their own titles name. Order, dates and places come from
// the pack; choosing a verse opens the reader on that same verse.
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from 'react-native';

import { useRouter } from 'expo-router';

import { storyDateLine, type StoryPassage } from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { useCoreStore } from './useCoreStore';
import { makeStyles, useTheme } from '../theme/ThemeProvider';

export function StoryScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { stores } = useCoreRuntime();
  const clearance = useNavClearance();
  const { status, available, eras, eraId, passages, focusItemId, error } = useCoreStore(stores.story);
  const { location, translations } = useCoreStore(stores.reader);
  const list = useRef<FlatList<StoryPassage>>(null);
  const timeline = useRef<ComponentRef<typeof ScrollView>>(null);

  const packId = location?.packId ?? translations[0]?.packId;
  const translationCode = location?.translationCode ?? translations[0]?.translationCode;
  // Where the reader was when the story opened. Choosing a verse moves the reader, not this screen.
  const from = useRef(location);

  useEffect(() => {
    if (stores.reader.getState().translations.length === 0) void stores.reader.getState().loadTranslations();
  }, [stores]);

  useEffect(() => {
    const here = from.current;
    void stores.story
      .getState()
      .enter(
        here === null ? undefined : { bookNumber: here.bookNumber, chapter: here.chapter },
        packId === undefined || translationCode === undefined ? undefined : { packId, translationCode },
      );
  }, [stores, packId, translationCode]);

  // The list begins at the passage the reader came from; "Before this" brings back the ones above it.
  // (Jumping down a virtualised list of very unequal passages lands in the wrong place.)
  const [firstItemId, setFirstItemId] = useState<number | null>(null);
  useEffect(() => {
    if (focusItemId === null) return;
    setFirstItemId(focusItemId);
    stores.story.getState().clearFocus();
  }, [focusItemId, stores]);
  const firstIndex = Math.max(0, passages.findIndex((passage) => passage.itemId === firstItemId));
  const before = passages[firstIndex - 1];

  const openEra = (id: string) => {
    setFirstItemId(null);
    list.current?.scrollToOffset({ offset: 0, animated: false });
    void stores.story.getState().openEra(id, packId === undefined || translationCode === undefined ? undefined : { packId, translationCode });
  };

  const read = useCallback(
    (verseId: number) => {
      if (packId === undefined || translationCode === undefined) return;
      void stores.reader.getState().openVerse({ packId, translationCode }, verseId);
      router.dismissTo('/read');
    },
    [stores, router, packId, translationCode],
  );

  const eraIndex = eras.findIndex((e) => e.eraId === eraId);
  const era = eras[eraIndex];
  const next = eraIndex < 0 ? undefined : eras[eraIndex + 1];

  if (era === undefined) {
    return (
      <View style={[styles.root, styles.empty]}>
        <Text accessibilityRole="header" style={styles.title}>
          Unfolding Story
        </Text>
        {error !== null && <Text style={styles.lede}>{error.userMessage}</Text>}
        {status !== 'ready' && <ActivityIndicator color={colors.accent.primary} />}
        {status === 'ready' && !available && error === null && (
          <>
            <Text style={styles.lede}>
              Download or update the Passage Guide & Factbook pack from Library to read the Bible in the order it happened.
            </Text>
            <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" style={styles.secondary}>
              <Text style={styles.secondaryText}>Open Library</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.timelineBar}>
        <ScrollView ref={timeline} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeline}>
          <View style={styles.timelineLine} />
          {eras.map((e) => {
            const active = e.eraId === eraId;
            return (
              <Pressable
                key={e.eraId}
                onPress={() => openEra(e.eraId)}
                onLayout={active ? (event) => timeline.current?.scrollTo({ x: Math.max(0, event.nativeEvent.layout.x - 120), animated: false }) : undefined}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={e.title}
                style={styles.era}
              >
                <View style={[styles.dot, active && styles.dotActive]} />
                <Text style={[styles.eraText, active && styles.eraTextActive]}>{e.shortTitle}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        ref={list}
        data={passages.slice(firstIndex)}
        keyExtractor={(passage) => String(passage.itemId)}
        contentContainerStyle={[styles.content, { paddingBottom: clearance }]}
        initialNumToRender={4}
        windowSize={7}
        ListHeaderComponent={
          <View style={styles.header}>
            {era.years !== null && <Text style={styles.label}>{era.years}</Text>}
            <Text accessibilityRole="header" style={styles.title}>
              {era.title}
            </Text>
            {before !== undefined && (
              <Pressable onPress={() => setFirstItemId(before.itemId)} accessibilityRole="button" style={[styles.secondary, styles.before]}>
                <Text style={styles.secondaryText}>{`Before this: ${before.title}`}</Text>
              </Pressable>
            )}
          </View>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {next !== undefined && (
              <Pressable onPress={() => openEra(next.eraId)} accessibilityRole="button" style={styles.primary}>
                <Text style={styles.primaryText}>{`Go on to ${next.title}`}</Text>
              </Pressable>
            )}
            <Text style={styles.credit}>
              Dates and places from Theographic Bible Metadata (CC BY-SA 4.0). It follows a traditional chronology; every date is
              approximate, and others date many events differently.
            </Text>
          </View>
        }
        renderItem={({ item }) => <Passage passage={item} onRead={read} />}
      />
    </View>
  );
}

function Passage({ passage, onRead }: { passage: StoryPassage; onRead: (verseId: number) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const psalm = passage.kind === 'PSALM';
  const verses = passage.verses ?? [];
  return (
    <View style={[styles.passage, psalm && styles.psalm]}>
      <View style={styles.facts}>
        <Text style={styles.reference}>{passage.passageReference}</Text>
        {passage.place !== null && (
          <View style={styles.place}>
            <Icon name="place" size={14} color={colors.accent.primary} />
            <Text style={styles.placeText}>{passage.place.name}</Text>
          </View>
        )}
        {passage.years !== null && <Text style={styles.years}>{storyDateLine(passage.years, passage.dateBasis)}</Text>}
      </View>
      <Text accessibilityRole="header" style={styles.passageTitle}>
        {passage.title}
      </Text>
      {passage.placedBy !== null && <Text style={styles.placedBy}>{`Its title: “${passage.placedBy}”`}</Text>}
      {passage.note !== null && <Text style={styles.years}>{passage.note}</Text>}
      {passage.verses === undefined && <ActivityIndicator color={colors.accent.primary} />}
      {verses.length > 0 && (
        <Text style={styles.verse}>
          {verses.map((verse, index) => (
            <Text key={verse.canonicalVerseId} onPress={() => onRead(verse.canonicalVerseId)} suppressHighlighting>
              <Text style={styles.number}>{`${index > 0 && verse.verse === 1 ? `${verse.chapter}:1` : verse.verse} `}</Text>
              {verse.text}
              {index === verses.length - 1 ? '' : psalm ? '\n' : ' '}
            </Text>
          ))}
        </Text>
      )}
      <View style={styles.actions}>
        <Pressable
          onPress={() => onRead(passage.nextVerseId ?? passage.startVerseId)}
          accessibilityRole="button"
          style={styles.secondary}
        >
          <Text style={styles.secondaryText}>{passage.nextVerseId !== null ? `Read on in ${passage.passageReference}` : 'Open in the reader'}</Text>
        </Pressable>
        {passage.parallels.map((parallel) => (
          <Pressable
            key={parallel.startVerseId}
            onPress={() => onRead(parallel.startVerseId)}
            accessibilityRole="button"
            accessibilityLabel={`Also in ${parallel.passageReference}`}
            style={styles.parallel}
          >
            <Text style={styles.placeText}>{parallel.passageReference}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  empty: { padding: SPACING.xl, gap: SPACING.lg, alignItems: 'flex-start' },
  timelineBar: { borderBottomWidth: 1, borderBottomColor: c.border.subtle },
  timeline: { paddingHorizontal: SPACING.lg },
  timelineLine: { position: 'absolute', left: SPACING.xl, right: SPACING.xl, top: 15, height: 1, backgroundColor: c.border.subtle },
  era: { minHeight: MIN_TOUCH_TARGET + 4, minWidth: 64, alignItems: 'center', paddingTop: 10, paddingHorizontal: SPACING.sm, gap: SPACING.xs },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1, borderColor: c.text.secondary, backgroundColor: c.bg.canvas },
  dotActive: { borderColor: c.accent.primary, backgroundColor: c.accent.primary },
  eraText: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  eraTextActive: { fontFamily: t.fonts.ui.semibold, color: c.accent.primary },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.xl, gap: SPACING.xl + SPACING.md },
  header: { gap: SPACING.xs },
  before: { alignSelf: 'flex-start', marginTop: SPACING.sm },
  label: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: c.text.secondary,
  },
  title: { fontFamily: t.fonts.display.semibold, fontSize: 38, lineHeight: 46, color: c.text.primary },
  lede: { fontFamily: t.fonts.scripture.italic, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.5, color: c.text.secondary },
  passage: { gap: SPACING.sm },
  psalm: { borderLeftWidth: 2, borderLeftColor: c.accent.primary, paddingLeft: SPACING.lg },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: SPACING.md, rowGap: 2 },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  place: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  placeText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.accent.primary },
  years: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, lineHeight: FONT_SIZES.uiXs * 1.5, color: c.text.secondary },
  passageTitle: { fontFamily: t.fonts.display.semibold, fontSize: 25, lineHeight: 31, color: c.text.primary },
  placedBy: { fontFamily: t.fonts.scripture.italic, fontSize: FONT_SIZES.uiSm, lineHeight: FONT_SIZES.uiSm * 1.5, color: c.text.secondary },
  verse: { fontFamily: t.fonts.scripture.regular, fontSize: 18, lineHeight: 31, color: c.text.primary },
  number: { fontFamily: t.fonts.ui.regular, fontSize: 11, color: c.text.secondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  parallel: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  secondary: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  footer: { gap: SPACING.xl, alignItems: 'center' },
  primary: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: SPACING.xl, borderRadius: RADII.pill, backgroundColor: c.accent.primary },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.onAccent },
  credit: { fontFamily: t.fonts.ui.regular, fontSize: 12, lineHeight: 17, color: c.text.secondary, textAlign: 'center' },
}));
