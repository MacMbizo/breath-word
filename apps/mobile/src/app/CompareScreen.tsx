// FR-102 parallel multi-translation compare (mobile) — redesigned with Passage Pill +
// toggleable translation chips + 6-point states. Zero raw SQL (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { useRouter } from 'expo-router';

import { bookName, fromCanonicalVerseId, type TranslationRef } from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { PassageSheet } from './reader/PassageSheet';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';
import { VerseSpans } from './VerseSpans';

const DEFAULT_BOOK = 45;
const DEFAULT_CHAPTER = 8;

function sameRef(a: TranslationRef, b: TranslationRef): boolean {
  return a.packId === b.packId && a.translationCode === b.translationCode;
}

export function CompareScreen() {
  const styles = useStyles();
  const router = useRouter();
  const clearance = useNavClearance();
  const runtime = useCoreRuntime();
  const {
    location,
    translations,
    books,
    comparisonRows,
    comparisonStatus,
  } = useCoreStore(runtime.stores.reader);

  const [bookNumber, setBookNumber] = useState<number>(() => location?.bookNumber ?? DEFAULT_BOOK);
  const [chapterNumber, setChapterNumber] = useState<number>(() => location?.chapter ?? DEFAULT_CHAPTER);
  const [selectedRefs, setSelectedRefs] = useState<TranslationRef[]>([]);
  const [passageOpen, setPassageOpen] = useState(false);

  useEffect(() => {
    void runtime.stores.reader.getState().loadTranslations();
  }, [runtime]);

  // Seed up to 2 installed translations once the catalogue resolves.
  useEffect(() => {
    if (translations.length === 0) return;
    setSelectedRefs((prev) => {
      const kept = prev.filter((ref) => translations.some((t) => sameRef(t, ref)));
      if (kept.length > 0) return kept;
      return translations.slice(0, Math.min(2, translations.length)).map((t) => ({
        packId: t.packId,
        translationCode: t.translationCode,
      }));
    });
  }, [translations]);

  // Ensure books are loaded for the passage picker.
  const primaryRef = selectedRefs[0] ?? translations[0] ?? null;
  useEffect(() => {
    if (primaryRef === null) return;
    void runtime.stores.reader.getState().loadBooks(primaryRef.packId, primaryRef.translationCode);
  }, [runtime, primaryRef]);

  const runCompare = useCallback(() => {
    if (selectedRefs.length === 0) return;
    void runtime.stores.reader.getState().compareChapters(selectedRefs, bookNumber, chapterNumber);
  }, [runtime, selectedRefs, bookNumber, chapterNumber]);

  useEffect(() => {
    runCompare();
  }, [runCompare]);

  const toggleTranslation = (ref: TranslationRef) => {
    setSelectedRefs((prev) => {
      const exists = prev.some((item) => sameRef(item, ref));
      if (exists) {
        if (prev.length <= 1) return prev;
        return prev.filter((item) => !sameRef(item, ref));
      }
      return [...prev, ref];
    });
  };

  const pickChapter = (nextBook: number, nextChapter: number) => {
    setBookNumber(nextBook);
    setChapterNumber(nextChapter);
    setPassageOpen(false);
  };

  const passageLabel = useMemo(() => `${bookName(bookNumber)} ${chapterNumber}`, [bookNumber, chapterNumber]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>
            Compare
          </Text>
          {translations.length > 0 && (
            <Pressable
              onPress={() => setPassageOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Change passage, currently ${passageLabel}`}
              style={styles.passagePill}
            >
              <Text style={styles.passagePillText}>{`${passageLabel} ▾`}</Text>
            </Pressable>
          )}
        </View>

        {translations.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.versionsRow}
          >
            <Text style={styles.microLabel}>VERSIONS</Text>
            {translations.map((tr) => {
              const ref: TranslationRef = { packId: tr.packId, translationCode: tr.translationCode };
              const active = selectedRefs.some((item) => sameRef(item, ref));
              return (
                <Pressable
                  key={`${tr.packId}:${tr.translationCode}`}
                  onPress={() => toggleTranslation(ref)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Toggle ${tr.translationCode}`}
                  style={[styles.versionChip, active && styles.versionChipActive]}
                >
                  <Text style={[styles.versionChipText, active && styles.versionChipTextActive]}>
                    {tr.translationCode}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      <OfflineBanner />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        {translations.length === 1 && (
          <View style={styles.tipBanner}>
            <Text style={styles.tipText}>
              Only one Bible is on your device. Install another translation in Library to compare side by side.
            </Text>
            <Pressable
              onPress={() => router.navigate('/(tabs)/library')}
              accessibilityRole="button"
              style={styles.tipBtn}
            >
              <Text style={styles.tipBtnText}>Library</Text>
            </Pressable>
          </View>
        )}

        {translations.length === 0 && comparisonStatus !== 'loading' ? (
          <EmptyStateCard
            icon="compare"
            title="Add Bibles to compare"
            body="Download two translations from Library to read verses side by side offline."
            actionLabel="Open Library"
            onAction={() => router.navigate('/(tabs)/library')}
          />
        ) : comparisonStatus === 'loading' ? (
          <View style={styles.stack}>
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </View>
        ) : comparisonStatus === 'error' ? (
          <ErrorStateCard
            title="Couldn’t align columns"
            body="One of the selected chapters is unavailable in your installed packs."
            retryLabel="Try again"
            onRetry={runCompare}
          />
        ) : comparisonRows.length === 0 ? (
          <EmptyStateCard
            icon="compare"
            title="Chapter unavailable"
            body={`${passageLabel} wasn’t found in the selected versions. Choose another chapter.`}
            actionLabel="Choose passage"
            onAction={() => setPassageOpen(true)}
          />
        ) : (
          <View style={styles.stack}>
            {comparisonRows.map((row) => (
              <View key={row.canonicalVerseId} style={styles.verseCard}>
                <View style={styles.verseHeader}>
                  <Text style={styles.verseBadge}>{`VERSE ${row.verse}`}</Text>
                  <Text style={styles.alignedCount}>{`${selectedRefs.length} aligned`}</Text>
                </View>
                {row.cells.map((cell, index) => (
                  <View
                    key={`${row.canonicalVerseId}-${index}`}
                    style={[styles.cell, index > 0 && styles.cellSeparated]}
                  >
                    <Text style={styles.cellHeading}>
                      {selectedRefs[index]?.translationCode ?? ''}
                    </Text>
                    {cell === undefined ? (
                      <Text style={styles.muted}>Not in this translation.</Text>
                    ) : (
                      <Text style={styles.verse}>
                        <VerseSpans verseId={cell.canonicalVerseId} spans={cell.spans} />
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <PassageSheet
        visible={passageOpen}
        onClose={() => setPassageOpen(false)}
        translations={translations}
        packId={primaryRef?.packId ?? ''}
        translationCode={primaryRef?.translationCode ?? ''}
        books={books}
        bookNumber={bookNumber}
        chapter={chapterNumber}
        chapterOnly
        onSelectChapter={pickChapter}
        onSelectVerse={(nextBook, nextCh, canonical) => {
          const parsed = fromCanonicalVerseId(canonical);
          pickChapter(nextBook, parsed.chapter || nextCh);
        }}
      />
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
    borderBottomWidth: 1,
    borderBottomColor: THEME.border.subtle,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 34,
    color: THEME.text.primary,
  },
  passagePill: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.elevated,
  },
  passagePillText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  versionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  microLabel: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1,
    color: THEME.text.secondary,
    marginRight: SPACING.xxs,
  },
  versionChip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  versionChipActive: {
    backgroundColor: THEME.accent.primary,
    borderColor: THEME.accent.primary,
  },
  versionChipText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  versionChipTextActive: {
    color: THEME.text.onAccent,
  },
  content: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    gap: SPACING.md,
  },
  tipBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.sunken,
  },
  tipText: {
    flex: 1,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    lineHeight: FONT_SIZES.uiXs * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  tipBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: THEME.bg.surface,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
  },
  tipBtnText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
  },
  stack: { gap: SPACING.md },
  verseCard: {
    gap: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
    padding: SPACING.lg,
  },
  verseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  verseBadge: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1,
    color: THEME.text.verseNum,
  },
  alignedCount: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  cell: { gap: SPACING.xxs },
  cellSeparated: {
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: THEME.border.subtle,
  },
  cellHeading: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1,
    color: THEME.accent.primary,
  },
  verse: {
    fontFamily: FONT_FACES.scripture.regular,
    fontSize: FONT_SIZES.scriptureDefault,
    lineHeight: FONT_SIZES.scriptureDefault * LINE_HEIGHTS.scripture,
    color: THEME.text.primary,
  },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.secondary,
  },
}));
