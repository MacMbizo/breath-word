// FR-103 offline FTS5 search (mobile) — redesigned with progressive filter pills, 6-point states,
// and direct tap-to-open verse navigation. No SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, type TextStyle } from 'react-native';

import { useRouter } from 'expo-router';

import { formatCanonicalRange, type BookSummary, type TranslationSummary } from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { Sheet } from './ui/Sheet';
import { useCoreStore } from './useCoreStore';

const TESTAMENT_OPTIONS: readonly { readonly value: '' | 'OT' | 'NT'; readonly label: string }[] = [
  { value: '', label: 'All' },
  { value: 'OT', label: 'OT' },
  { value: 'NT', label: 'NT' },
];

const SAMPLE_QUERIES = ['steadfast love', 'shepherd', 'living water', 'peace'] as const;

function renderSnippet(snippet: string, keyPrefix: string, matchStyle: TextStyle): ReactNode[] {
  return snippet.split(/(\[\[.*?\]\])/g).map((part, index) =>
    part.startsWith('[[') && part.endsWith(']]') ? (
      <Text key={`${keyPrefix}-${index}`} style={matchStyle}>
        {part.slice(2, -2)}
      </Text>
    ) : (
      part
    ),
  );
}

export function SearchScreen() {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const router = useRouter();
  const clearance = useNavClearance();
  const runtime = useCoreRuntime();
  const {
    location,
    translations,
    books,
    searchQuery,
    searchResults,
    searchStatus,
    searchError,
  } = useCoreStore(runtime.stores.reader);

  const [selectedTranslation, setSelectedTranslation] = useState<TranslationSummary | null>(null);
  const [bookFilter, setBookFilter] = useState<BookSummary | null>(null);
  const [testament, setTestament] = useState<'' | 'OT' | 'NT'>('');
  const [text, setText] = useState(searchQuery);
  const [translationPickerOpen, setTranslationPickerOpen] = useState(false);
  const [bookPickerOpen, setBookPickerOpen] = useState(false);

  useEffect(() => {
    void runtime.stores.reader.getState().loadTranslations();
  }, [runtime]);

  const activeTranslation = useMemo<TranslationSummary | null>(() => {
    if (selectedTranslation !== null) {
      const stillInstalled = translations.find(
        (t) => t.packId === selectedTranslation.packId && t.translationCode === selectedTranslation.translationCode,
      );
      if (stillInstalled !== undefined) return stillInstalled;
    }
    if (location !== null) {
      const fromLocation = translations.find(
        (t) => t.packId === location.packId && t.translationCode === location.translationCode,
      );
      if (fromLocation !== undefined) return fromLocation;
    }
    return translations[0] ?? null;
  }, [selectedTranslation, translations, location]);

  useEffect(() => {
    if (activeTranslation === null) return;
    void runtime.stores.reader.getState().loadBooks(activeTranslation.packId, activeTranslation.translationCode);
  }, [runtime, activeTranslation]);

  const runSearch = useCallback(
    (
      overrideText?: string,
      overrideBook?: BookSummary | null,
      overrideTestament?: '' | 'OT' | 'NT',
      overrideTr?: TranslationSummary | null,
    ) => {
      const tr = overrideTr !== undefined ? overrideTr : activeTranslation;
      if (tr === null) return;
      const queryText = (overrideText ?? text).trim();
      if (queryText === '') {
        runtime.stores.reader.getState().clearSearch();
        return;
      }
      const nextBook = overrideBook !== undefined ? overrideBook : bookFilter;
      const nextTestament = overrideTestament !== undefined ? overrideTestament : testament;
      void runtime.stores.reader.getState().search({
        packId: tr.packId,
        translationCode: tr.translationCode,
        text: queryText,
        bookNumber: nextBook?.bookNumber,
        testament: nextTestament === '' ? undefined : nextTestament,
      });
    },
    [activeTranslation, text, bookFilter, testament, runtime],
  );

  const hasFilters =
    bookFilter !== null ||
    testament !== '' ||
    (activeTranslation !== null && translations[0] !== undefined && activeTranslation.packId !== translations[0].packId);

  const clearFilters = () => {
    const base = translations[0] ?? null;
    setSelectedTranslation(base);
    setBookFilter(null);
    setTestament('');
    runSearch(text, null, '', base);
  };

  const openHit = (canonicalVerseId: number, translationCode: string) => {
    const target =
      translations.find((t) => t.translationCode === translationCode) ?? activeTranslation;
    if (target === null) return;
    void runtime.stores.reader
      .getState()
      .openVerse({ packId: target.packId, translationCode: target.translationCode }, canonicalVerseId);
    router.dismissTo('/read');
  };

  const openLibrary = () => {
    router.navigate('/(tabs)/library');
  };

  const filteredBooks = useMemo(() => {
    if (testament === '') return books;
    return books.filter((b) => b.testament === testament);
  }, [books, testament]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>
            Search
          </Text>
          <Text style={styles.caption}>Instant · On-device</Text>
        </View>

        <View style={styles.searchPill}>
          <Icon name="search" size={17} color={THEME.text.secondary} />
          <TextInput
            style={styles.searchInput}
            value={text}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => runSearch()}
            placeholder="Search a word or phrase…"
            placeholderTextColor={THEME.text.secondary}
            accessibilityLabel="Search scripture text"
            onChangeText={setText}
          />
          {text.length > 0 && (
            <Pressable
              onPress={() => {
                setText('');
                runtime.stores.reader.getState().clearSearch();
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear search query"
              style={styles.iconHit}
            >
              <Icon name="close" size={15} color={THEME.text.secondary} />
            </Pressable>
          )}
          <Pressable
            onPress={() => runSearch()}
            accessibilityRole="button"
            accessibilityLabel="Run search"
            style={styles.goPill}
          >
            <Text style={styles.goPillText}>Search</Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {activeTranslation !== null && (
            <Pressable
              onPress={() => setTranslationPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Filter translation ${activeTranslation.translationCode}`}
              style={styles.filterPill}
            >
              <Text style={styles.filterPillText}>{`${activeTranslation.translationCode} ▾`}</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => setBookPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Filter book ${bookFilter?.name ?? 'All books'}`}
            style={[styles.filterPill, bookFilter !== null && styles.filterPillActive]}
          >
            <Text style={[styles.filterPillText, bookFilter !== null && styles.filterPillTextActive]}>
              {`${bookFilter?.name ?? 'All books'} ▾`}
            </Text>
          </Pressable>

          <View style={styles.segmented} accessibilityRole="tablist">
            {TESTAMENT_OPTIONS.map((option) => {
              const active = testament === option.value;
              return (
                <Pressable
                  key={option.label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    const nextBook =
                      bookFilter !== null && option.value !== '' && bookFilter.testament !== option.value
                        ? null
                        : bookFilter;
                    setTestament(option.value);
                    if (nextBook !== bookFilter) setBookFilter(nextBook);
                    runSearch(text, nextBook, option.value);
                  }}
                  style={[styles.segment, active && styles.segmentActive]}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {hasFilters && (
            <Pressable
              onPress={clearFilters}
              accessibilityRole="button"
              style={styles.clearFiltersBtn}
            >
              <Text style={styles.clearFiltersText}>Clear all</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>

      <OfflineBanner />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        {translations.length === 0 && searchStatus !== 'loading' ? (
          <EmptyStateCard
            icon="library"
            title="Add a Bible to search"
            body="Download a Scripture translation once in the Library and search every verse offline."
            actionLabel="Open Library"
            onAction={openLibrary}
          />
        ) : searchStatus === 'loading' ? (
          <View style={styles.stack}>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </View>
        ) : searchError !== null ? (
          <ErrorStateCard
            title="Search needs attention"
            body={`We kept your query “${text || searchQuery}”. ${searchError.userMessage}`}
            retryLabel="Retry search"
            onRetry={() => runSearch()}
          />
        ) : searchStatus === 'idle' ? (
          <View style={styles.idleBox}>
            <EmptyStateCard
              icon="search"
              title="Search across Scripture"
              body="Runs instantly on your device. Try a phrase or tap a starting word below."
            />
            <View style={styles.sampleRow}>
              {SAMPLE_QUERIES.map((sample) => (
                <Pressable
                  key={sample}
                  onPress={() => {
                    setText(sample);
                    runSearch(sample);
                  }}
                  accessibilityRole="button"
                  style={styles.samplePill}
                >
                  <Text style={styles.samplePillText}>{sample}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : searchResults.length === 0 ? (
          <EmptyStateCard
            icon="search"
            title="No matching verses"
            body={`Nothing matched “${searchQuery}”. Try fewer words or clear your active book and testament filters.`}
            actionLabel={hasFilters ? 'Clear filters' : undefined}
            onAction={hasFilters ? clearFilters : undefined}
          />
        ) : (
          <View style={styles.stack}>
            <View style={styles.resultsBar}>
              <Text style={styles.summary}>
                {`${searchResults.length} verse${searchResults.length === 1 ? '' : 's'} in ${activeTranslation?.translationCode ?? 'BSB'}`}
              </Text>
              <Text style={styles.summary}>Tap any verse to read</Text>
            </View>
            {searchResults.map((hit) => {
              const key = `${hit.canonicalVerseId}-${hit.translationCode}`;
              const refLabel = formatCanonicalRange(hit.canonicalVerseId, hit.canonicalVerseId);
              return (
                <Pressable
                  key={key}
                  onPress={() => openHit(hit.canonicalVerseId, hit.translationCode)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${refLabel} in reader`}
                  style={styles.card}
                >
                  <View style={styles.cardRow}>
                    <Text style={styles.cardReference}>{refLabel}</Text>
                    <View style={styles.cardTrailing}>
                      <Text style={styles.cardTranslation}>{hit.translationCode}</Text>
                      <Icon name="chevronRight" size={14} color={THEME.accent.primary} />
                    </View>
                  </View>
                  <Text style={styles.verse}>
                    {renderSnippet(hit.snippet, key, styles.snippetMatch)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Sheet
        visible={translationPickerOpen}
        title="Search translation"
        onClose={() => setTranslationPickerOpen(false)}
      >
        <View style={styles.sheetList}>
          {translations.map((tr) => {
            const active =
              activeTranslation?.packId === tr.packId &&
              activeTranslation.translationCode === tr.translationCode;
            return (
              <Pressable
                key={`${tr.packId}:${tr.translationCode}`}
                onPress={() => {
                  setSelectedTranslation(tr);
                  setBookFilter(null);
                  setTranslationPickerOpen(false);
                  runSearch(text, null, testament, tr);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.sheetRow, active && styles.sheetRowActive]}
              >
                <Text style={[styles.sheetRowText, active && styles.sheetRowTextActive]}>
                  {tr.name !== '' ? `${tr.translationCode} · ${tr.name}` : tr.translationCode}
                </Text>
                {active && <Icon name="check" size={16} color={THEME.accent.primary} />}
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      <Sheet
        visible={bookPickerOpen}
        title="Filter by book"
        onClose={() => setBookPickerOpen(false)}
      >
        <View style={styles.sheetList}>
          <Pressable
            onPress={() => {
              setBookFilter(null);
              setBookPickerOpen(false);
              runSearch(text, null, testament);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: bookFilter === null }}
            style={[styles.sheetRow, bookFilter === null && styles.sheetRowActive]}
          >
            <Text style={[styles.sheetRowText, bookFilter === null && styles.sheetRowTextActive]}>
              All books
            </Text>
            {bookFilter === null && <Icon name="check" size={16} color={THEME.accent.primary} />}
          </Pressable>
          {filteredBooks.map((book) => {
            const active = bookFilter?.bookNumber === book.bookNumber;
            return (
              <Pressable
                key={book.bookNumber}
                onPress={() => {
                  setBookFilter(book);
                  setBookPickerOpen(false);
                  runSearch(text, book, testament);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.sheetRow, active && styles.sheetRowActive]}
              >
                <Text style={[styles.sheetRowText, active && styles.sheetRowTextActive]}>
                  {book.name}
                </Text>
                {active && <Icon name="check" size={16} color={THEME.accent.primary} />}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  root: { flex: 1, backgroundColor: THEME.bg.canvas },
  header: {
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 34,
    color: THEME.text.primary,
  },
  caption: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  searchPill: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xxs,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.surface,
  },
  searchInput: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  iconHit: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goPill: {
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: THEME.accent.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goPillText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.onAccent,
  },
  filterStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xxs,
  },
  filterPill: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.elevated,
  },
  filterPillActive: {
    backgroundColor: THEME.accent.wash,
    borderColor: THEME.accent.primary,
  },
  filterPillText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.primary,
  },
  filterPillTextActive: {
    color: THEME.accent.onWash,
  },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.sunken,
  },
  segment: {
    minHeight: 36,
    minWidth: 38,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: THEME.bg.surface,
  },
  segmentText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  segmentTextActive: {
    color: THEME.text.primary,
  },
  clearFiltersBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  clearFiltersText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
    textDecorationLine: 'underline',
  },
  content: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
  },
  stack: { gap: SPACING.sm },
  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.xxs,
  },
  summary: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  idleBox: { gap: SPACING.md },
  sampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  samplePill: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  samplePillText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
  },
  card: {
    gap: SPACING.xs,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  cardReference: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  cardTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
  },
  cardTranslation: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  verse: {
    fontFamily: FONT_FACES.scripture.regular,
    fontSize: FONT_SIZES.scriptureDefault,
    lineHeight: FONT_SIZES.scriptureDefault * LINE_HEIGHTS.scripture,
    color: THEME.text.primary,
  },
  snippetMatch: {
    fontFamily: FONT_FACES.scripture.medium,
    color: THEME.text.primary,
    textDecorationLine: 'underline',
    textDecorationColor: THEME.accent.primary,
  },
  sheetList: { gap: SPACING.xs },
  sheetRow: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  sheetRowActive: {
    borderColor: THEME.accent.primary,
    backgroundColor: THEME.accent.wash,
  },
  sheetRowText: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  sheetRowTextActive: {
    fontFamily: FONT_FACES.ui.semibold,
    color: THEME.accent.onWash,
  },
}));
