// FR-101 / FR-102 — Redesigned Book · Chapter · Verse Passage Picker (mobile):
// - Step 1 (Book): Quick-jump reference parser ("rom 8:28"), recent passages, OT/NT tabs,
//   Canon/A–Z order, literary section chunking, Editorial 3-col Grid (primary) or Calm List,
//   and a pinned bottom Translation & Compare bar.
// - Step 2 (Chapter): Long-book landmark ranges (Psalms 150, Isaiah 66), 5-col tactile grid,
//   and a Chapter-only / Pick-verse toggle.
// - Step 3 (Verse): "Read from verse 1", long-chapter ranges (Psalm 119), 5-col grid, and a
//   Live Verse Peek card before jumping.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  bookName,
  bookSection,
  buildNumberRanges,
  parsePassageQuery,
  type BookSection,
  type BookSummary,
  type ChapterVersePreview,
  type TranslationSummary,
} from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../../theme/ThemeProvider';
import { useCoreRuntime } from '../CoreRuntime';
import { Icon } from '../nav/Icon';
import { Sheet } from '../ui/Sheet';

type PickerStep = 'book' | 'chapter' | 'verse';
type SortOrder = 'canonical' | 'az';

export interface PassageSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly translations: readonly TranslationSummary[];
  readonly packId: string;
  readonly translationCode: string;
  readonly books: readonly BookSummary[];
  readonly bookNumber: number;
  readonly chapter: number;
  readonly chapterOnly?: boolean;
  readonly onSelectTranslation?: (t: TranslationSummary) => void;
  readonly onSelectChapter: (bookNumber: number, chapter: number) => void;
  readonly onSelectVerse: (bookNumber: number, chapter: number, canonicalVerseId: number) => void;
  readonly onCompare?: () => void;
  /** FR-502 — the Beatitudes, the "I AM" sayings and the other gathered passages. */
  readonly onCollections?: () => void;
  /** FR-508 — the Bible in the order it happened, opened where the reader is. */
  readonly onStory?: () => void;
}

export function PassageSheet(props: PassageSheetProps) {
  const { visible, onClose, translations, packId, translationCode, books, bookNumber, chapter } = props;
  const styles = useStyles();
  const { colors, prefs, update } = useTheme();
  const runtime = useCoreRuntime();

  const [step, setStep] = useState<PickerStep>('book');
  const [query, setQuery] = useState('');
  const [testament, setTestament] = useState<'OT' | 'NT'>('OT');
  const [sortOrder, setSortOrder] = useState<SortOrder>('canonical');
  const [chosenBook, setChosenBook] = useState<BookSummary | null>(null);
  const [chosenChapter, setChosenChapter] = useState<number>(chapter);
  const [chapterRangeIdx, setChapterRangeIdx] = useState(0);
  const [verseRangeIdx, setVerseRangeIdx] = useState(0);
  const [verses, setVerses] = useState<readonly ChapterVersePreview[]>([]);
  const [versesLoading, setVersesLoading] = useState(false);
  const [selectedVerse, setSelectedVerse] = useState<ChapterVersePreview | null>(null);

  // Reset to Step 1 (Book) aligned to the current book's testament whenever the sheet opens.
  useEffect(() => {
    if (!visible) return;
    const currentBook = books.find((b) => b.bookNumber === bookNumber) ?? null;
    setStep('book');
    setQuery('');
    setTestament(currentBook?.testament ?? 'OT');
    setChosenBook(currentBook);
    setChosenChapter(chapter);
    setChapterRangeIdx(0);
    setVerseRangeIdx(0);
    setVerses([]);
    setSelectedVerse(null);
  }, [visible, books, bookNumber, chapter]);

  // Load verse previews when entering the Verse step.
  useEffect(() => {
    if (!visible || step !== 'verse' || chosenBook === null) return;
    let alive = true;
    setVersesLoading(true);
    setVerses([]);
    setSelectedVerse(null);
    void runtime.repositories.reader
      .listChapterVerses(packId, translationCode, chosenBook.bookNumber, chosenChapter)
      .then((rows) => {
        if (!alive) return;
        setVerses(rows);
        setSelectedVerse(rows[0] ?? null);
      })
      .catch(() => {
        if (!alive) return;
        setVerses([]);
      })
      .finally(() => {
        if (alive) setVersesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, step, chosenBook, chosenChapter, packId, translationCode, runtime]);

  const parsedJump = useMemo(() => parsePassageQuery(query, books), [query, books]);

  const filteredBooks = useMemo(() => {
    const inTestament = books.filter((b) => b.testament === testament);
    if (sortOrder === 'az') {
      return [...inTestament].sort((a, b) => a.name.localeCompare(b.name));
    }
    return inTestament;
  }, [books, testament, sortOrder]);

  const bookGroups = useMemo(() => {
    if (sortOrder === 'az') {
      return [{ title: testament === 'OT' ? 'Old Testament A–Z' : 'New Testament A–Z', books: filteredBooks }];
    }
    const groups: { title: BookSection; books: BookSummary[] }[] = [];
    for (const book of filteredBooks) {
      const section = bookSection(book.bookNumber);
      let group = groups.find((g) => g.title === section);
      if (group === undefined) {
        group = { title: section, books: [] };
        groups.push(group);
      }
      group.books.push(book);
    }
    return groups;
  }, [filteredBooks, sortOrder, testament]);

  const chapterRanges = useMemo(
    () => (chosenBook !== null && chosenBook.chapterCount > 40 ? buildNumberRanges(chosenBook.chapterCount, 30) : null),
    [chosenBook],
  );
  const visibleChapters = useMemo(() => {
    if (chosenBook === null) return [];
    const active = chapterRanges !== null ? chapterRanges[Math.min(chapterRangeIdx, chapterRanges.length - 1)] : undefined;
    const start = active?.start ?? 1;
    const end = active?.end ?? chosenBook.chapterCount;
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [chosenBook, chapterRanges, chapterRangeIdx]);

  const verseRanges = useMemo(
    () => (verses.length > 50 ? buildNumberRanges(verses.length, 40) : null),
    [verses.length],
  );
  const visibleVerses = useMemo(() => {
    if (verseRanges === null) return verses;
    const active = verseRanges[Math.min(verseRangeIdx, verseRanges.length - 1)];
    if (active === undefined) return verses;
    return verses.filter((v) => v.verse >= active.start && v.verse <= active.end);
  }, [verses, verseRanges, verseRangeIdx]);

  const handleBookTap = (book: BookSummary) => {
    setChosenBook(book);
    setChapterRangeIdx(0);
    if (book.chapterCount === 1) {
      if (prefs.skipVersePicker) {
        props.onSelectChapter(book.bookNumber, 1);
      } else {
        setChosenChapter(1);
        setVerseRangeIdx(0);
        setStep('verse');
      }
      return;
    }
    setStep('chapter');
  };

  const handleChapterTap = (ch: number) => {
    if (chosenBook === null) return;
    if (prefs.skipVersePicker || props.chapterOnly === true) {
      props.onSelectChapter(chosenBook.bookNumber, ch);
      return;
    }
    setChosenChapter(ch);
    setVerseRangeIdx(0);
    setStep('verse');
  };

  const handleParsedJump = () => {
    if (parsedJump === null) return;
    if (parsedJump.verse !== undefined) {
      const canonical = parsedJump.book.bookNumber * 1_000_000 + parsedJump.chapter * 1_000 + parsedJump.verse;
      props.onSelectVerse(parsedJump.book.bookNumber, parsedJump.chapter, canonical);
    } else {
      props.onSelectChapter(parsedJump.book.bookNumber, parsedJump.chapter);
    }
  };

  const sheetTitle =
    step === 'book'
      ? 'Go to a passage'
      : step === 'chapter'
        ? chosenBook?.name ?? 'Chapter'
        : `${chosenBook?.name ?? ''} ${chosenChapter}`;

  return (
    <Sheet visible={visible} title={sheetTitle} onClose={onClose}>
      {/* Breadcrumb Bar */}
      <View style={styles.breadcrumbRow} accessibilityRole="tablist" aria-label="Passage step">
        <Pressable
          onPress={() => setStep('book')}
          accessibilityRole="tab"
          accessibilityState={{ selected: step === 'book' }}
          style={[styles.crumb, step === 'book' && styles.crumbActive]}
        >
          <Text style={[styles.crumbText, step === 'book' && styles.crumbTextActive]}>Book</Text>
        </Pressable>
        <Text style={styles.crumbSep}>›</Text>
        <Pressable
          disabled={chosenBook === null}
          onPress={() => {
            if (chosenBook !== null) setStep('chapter');
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: step === 'chapter' }}
          style={[styles.crumb, step === 'chapter' && styles.crumbActive, chosenBook === null && styles.disabled]}
        >
          <Text style={[styles.crumbText, step === 'chapter' && styles.crumbTextActive]}>
            {chosenBook !== null && step !== 'book' ? chosenBook.name : 'Chapter'}
          </Text>
        </Pressable>
        {props.chapterOnly !== true && (
          <>
            <Text style={styles.crumbSep}>›</Text>
            <View style={[styles.crumb, step === 'verse' && styles.crumbActive, step !== 'verse' && styles.disabled]}>
              <Text style={[styles.crumbText, step === 'verse' && styles.crumbTextActive]}>Verse</Text>
            </View>
          </>
        )}
      </View>

      {step === 'book' && (
        <>
          {/* Quick-Jump Reference Input */}
          {books.length > 0 && (
            <View style={styles.jumpWrap}>
              <View style={styles.searchBox}>
                <Icon name="search" size={16} color={colors.text.secondary} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={handleParsedJump}
                  returnKeyType="go"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="Jump to passage… e.g. rom 8:28, ps 119:105"
                  placeholderTextColor={colors.text.secondary}
                  accessibilityLabel="Jump to passage reference"
                  style={styles.searchInput}
                />
                {query.length > 0 && (
                  <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear reference" style={styles.clearBtn}>
                    <Icon name="close" size={14} color={colors.text.secondary} />
                  </Pressable>
                )}
              </View>
              {parsedJump !== null && (
                <Pressable onPress={handleParsedJump} accessibilityRole="button" style={styles.jumpPill}>
                  <Text style={styles.jumpPillText}>
                    {`Go to ${parsedJump.book.name} ${parsedJump.chapter}${parsedJump.verse !== undefined ? `:${parsedJump.verse}` : ''}`}
                  </Text>
                  <Icon name="chevronRight" size={16} color={colors.text.onAccent} />
                </Pressable>
              )}
            </View>
          )}

          {/* Recent Passages */}
          {prefs.recentPassages.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentRow}>
              {prefs.recentPassages.map((recent) => {
                const label = `${bookName(recent.bookNumber)} ${recent.chapter}${recent.verse !== undefined ? `:${recent.verse}` : ''}`;
                return (
                  <Pressable
                    key={`${recent.bookNumber}:${recent.chapter}:${recent.verse ?? 0}`}
                    onPress={() => {
                      if (recent.verse !== undefined) {
                        const canonical = recent.bookNumber * 1_000_000 + recent.chapter * 1_000 + recent.verse;
                        props.onSelectVerse(recent.bookNumber, recent.chapter, canonical);
                      } else {
                        props.onSelectChapter(recent.bookNumber, recent.chapter);
                      }
                    }}
                    accessibilityRole="button"
                    style={styles.recentChip}
                  >
                    <Text style={styles.recentChipText}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {books.length === 0 ? (
            <Text style={styles.muted}>Install a Bible from the Library to browse the books.</Text>
          ) : (
            <>
              {/* OT/NT + Canon/A-Z + Grid/List Controls */}
              <View style={styles.controlsRow}>
                <View style={styles.segmented} accessibilityRole="tablist">
                  {(
                    [
                      ['OT', 'Old'],
                      ['NT', 'New'],
                    ] as const
                  ).map(([val, lbl]) => {
                    const active = testament === val;
                    return (
                      <Pressable
                        key={val}
                        onPress={() => setTestament(val)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        style={[styles.segment, active && styles.segmentActive]}
                      >
                        <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{lbl}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.miniToggles}>
                  <Pressable
                    onPress={() => setSortOrder((prev) => (prev === 'canonical' ? 'az' : 'canonical'))}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle book sort order"
                    style={styles.miniToggle}
                  >
                    <Text style={styles.miniToggleText}>{sortOrder === 'canonical' ? 'Canon' : 'A–Z'}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => update({ bookPickerStyle: prefs.bookPickerStyle === 'grid' ? 'list' : 'grid' })}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle editorial grid or calm list"
                    style={styles.miniToggle}
                  >
                    <Text style={styles.miniToggleText}>{prefs.bookPickerStyle === 'grid' ? 'Grid' : 'List'}</Text>
                  </Pressable>
                </View>
              </View>

              {/* Literary Section Groups */}
              {bookGroups.map((group) => (
                <View key={group.title} style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.label}>{group.title}</Text>
                    <Text style={styles.sectionCount}>{group.books.length}</Text>
                  </View>
                  {prefs.bookPickerStyle === 'list' ? (
                    <View style={styles.bookListCard}>
                      {group.books.map((book) => {
                        const active = book.bookNumber === bookNumber;
                        return (
                          <Pressable
                            key={book.bookNumber}
                            onPress={() => handleBookTap(book)}
                            accessibilityRole="button"
                            style={[styles.bookListRow, active && styles.bookListRowActive]}
                          >
                            <Text style={[styles.bookListName, active && { color: colors.accent.onWash }]}>{book.name}</Text>
                            <View style={styles.bookListMeta}>
                              <Text style={[styles.bookMetaCount, active && { color: colors.accent.onWash }]}>{`${book.chapterCount} ch`}</Text>
                              <Icon name="chevronRight" size={16} color={active ? colors.accent.onWash : colors.text.secondary} />
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={styles.bookGrid}>
                      {group.books.map((book) => {
                        const active = book.bookNumber === bookNumber;
                        return (
                          <Pressable
                            key={book.bookNumber}
                            onPress={() => handleBookTap(book)}
                            accessibilityRole="button"
                            style={[styles.bookTile, active && styles.bookTileActive]}
                          >
                            <Text numberOfLines={1} style={[styles.bookTileName, active && styles.bookTileNameActive]}>
                              {book.name}
                            </Text>
                            <Text style={[styles.bookTileCh, active && styles.bookTileChActive]}>{`${book.chapterCount} ch`}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              ))}

              {/* Explore Destinations (Collections & Unfolding Story) */}
              {(props.onCollections !== undefined || props.onStory !== undefined) && (
                <View style={styles.exploreRow}>
                  {props.onCollections !== undefined && (
                    <Pressable onPress={props.onCollections} accessibilityRole="button" style={styles.exploreCard}>
                      <Text style={styles.exploreTitle}>Collections</Text>
                      <Text style={styles.exploreSub} numberOfLines={1}>Beatitudes, “I AM”…</Text>
                    </Pressable>
                  )}
                  {props.onStory !== undefined && (
                    <Pressable onPress={props.onStory} accessibilityRole="button" style={styles.exploreCard}>
                      <Text style={styles.exploreTitle}>Unfolding Story</Text>
                      <Text style={styles.exploreSub} numberOfLines={1}>Chronological order</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </>
          )}

          {/* Bottom Translation & Compare Bar */}
          {translations.length > 0 && (props.onSelectTranslation !== undefined || props.onCompare !== undefined) && (
            <View style={styles.translationBar}>
              {props.onSelectTranslation !== undefined && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.translationChips}>
                  {translations.map((t) => {
                    const active = t.packId === packId && t.translationCode === translationCode;
                    return (
                      <Pressable
                        key={`${t.packId}:${t.translationCode}`}
                        onPress={() => props.onSelectTranslation?.(t)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={t.name}
                        style={[styles.trChip, active && styles.trChipActive]}
                      >
                        <Text style={[styles.trChipText, active && styles.trChipTextActive]}>{t.translationCode}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              {props.onCompare !== undefined && (
                <Pressable onPress={props.onCompare} accessibilityRole="button" style={styles.compare}>
                  <Icon name="compare" size={17} color={colors.accent.primary} />
                  <Text style={styles.compareText}>Compare</Text>
                </Pressable>
              )}
            </View>
          )}
        </>
      )}

      {step === 'chapter' && chosenBook !== null && (
        <View style={styles.section}>
          <View style={styles.stepTopRow}>
            <Pressable onPress={() => setStep('book')} accessibilityRole="button" style={styles.back}>
              <Icon name="back" size={17} color={colors.accent.primary} />
              <Text style={styles.compareText}>All books</Text>
            </Pressable>
            <Pressable
              onPress={() => update({ skipVersePicker: !prefs.skipVersePicker })}
              accessibilityRole="button"
              accessibilityState={{ selected: prefs.skipVersePicker }}
              style={[styles.miniToggle, prefs.skipVersePicker && styles.miniToggleActive]}
            >
              <Text style={[styles.miniToggleText, prefs.skipVersePicker && { color: colors.accent.onWash }]}>
                {prefs.skipVersePicker ? 'Chapter-only ✓' : 'Pick verse too'}
              </Text>
            </Pressable>
          </View>

          {chapterRanges !== null && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rangeRow}>
              {chapterRanges.map((range, idx) => {
                const active = idx === Math.min(chapterRangeIdx, chapterRanges.length - 1);
                return (
                  <Pressable
                    key={range.label}
                    onPress={() => setChapterRangeIdx(idx)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.rangeChip, active && styles.rangeChipActive]}
                  >
                    <Text style={[styles.rangeChipText, active && styles.rangeChipTextActive]}>{range.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View style={styles.grid}>
            {visibleChapters.map((n) => {
              const current = chosenBook.bookNumber === bookNumber && n === chapter;
              return (
                <Pressable
                  key={n}
                  onPress={() => handleChapterTap(n)}
                  accessibilityRole="button"
                  accessibilityLabel={`${chosenBook.name} chapter ${n}`}
                  style={[styles.cell, current && styles.cellActive]}
                >
                  <Text style={[styles.cellText, current && styles.cellTextActive]}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {step === 'verse' && chosenBook !== null && (
        <View style={styles.section}>
          <View style={styles.stepTopRow}>
            <Pressable onPress={() => setStep('chapter')} accessibilityRole="button" style={styles.back}>
              <Icon name="back" size={17} color={colors.accent.primary} />
              <Text style={styles.compareText}>{chosenBook.name}</Text>
            </Pressable>
            <Pressable
              onPress={() => props.onSelectChapter(chosenBook.bookNumber, chosenChapter)}
              accessibilityRole="button"
              style={styles.miniToggle}
            >
              <Text style={styles.miniToggleText}>Read from v.1</Text>
            </Pressable>
          </View>

          {verseRanges !== null && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rangeRow}>
              {verseRanges.map((range, idx) => {
                const active = idx === Math.min(verseRangeIdx, verseRanges.length - 1);
                return (
                  <Pressable
                    key={range.label}
                    onPress={() => setVerseRangeIdx(idx)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.rangeChip, active && styles.rangeChipActive]}
                  >
                    <Text style={[styles.rangeChipText, active && styles.rangeChipTextActive]}>{range.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {versesLoading ? (
            <ActivityIndicator color={colors.accent.primary} />
          ) : verses.length === 0 ? (
            <Pressable
              onPress={() => props.onSelectChapter(chosenBook.bookNumber, chosenChapter)}
              accessibilityRole="button"
              style={styles.jumpPill}
            >
              <Text style={styles.jumpPillText}>{`Open ${chosenBook.name} ${chosenChapter}`}</Text>
            </Pressable>
          ) : (
            <>
              <View style={styles.grid}>
                {visibleVerses.map((v) => {
                  const selected = selectedVerse?.verse === v.verse;
                  return (
                    <Pressable
                      key={v.canonicalVerseId}
                      onPress={() => setSelectedVerse(v)}
                      accessibilityRole="button"
                      accessibilityLabel={`${chosenBook.name} ${chosenChapter}:${v.verse}`}
                      style={[styles.cell, selected && styles.cellActive]}
                    >
                      <Text style={[styles.cellText, selected && styles.cellTextActive]}>{v.verse}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {selectedVerse !== null && (
                <View style={styles.peekCard}>
                  <View style={styles.peekHeader}>
                    <Text style={styles.peekLabel}>{`LIVE PEEK · ${chosenBook.name.toUpperCase()} ${chosenChapter}:${selectedVerse.verse}`}</Text>
                    <Text style={styles.sectionCount}>{translationCode}</Text>
                  </View>
                  <Text style={styles.peekText} numberOfLines={3}>
                    {selectedVerse.plainText}
                  </Text>
                  <Pressable
                    onPress={() => props.onSelectVerse(chosenBook.bookNumber, chosenChapter, selectedVerse.canonicalVerseId)}
                    accessibilityRole="button"
                    style={styles.jumpPill}
                  >
                    <Text style={styles.jumpPillText}>{`Go to ${chosenBook.name} ${chosenChapter}:${selectedVerse.verse}`}</Text>
                    <Icon name="chevronRight" size={16} color={colors.text.onAccent} />
                  </Pressable>
                </View>
              )}
            </>
          )}
        </View>
      )}
    </Sheet>
  );
}

const useStyles = makeStyles((c, t) => ({
  breadcrumbRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  crumb: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
  },
  crumbActive: { backgroundColor: c.accent.wash },
  crumbText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs + 1, color: c.text.secondary },
  crumbTextActive: { fontFamily: t.fonts.ui.semibold, color: c.accent.onWash },
  crumbSep: { color: c.text.secondary, fontSize: FONT_SIZES.uiSm },
  disabled: { opacity: 0.45 },
  jumpWrap: { gap: SPACING.xs },
  searchBox: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.strong,
    backgroundColor: c.bg.canvas,
  },
  searchInput: {
    flex: 1,
    fontFamily: t.fonts.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.primary,
    paddingVertical: SPACING.xs,
  },
  clearBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  jumpPill: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  jumpPillText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.onAccent },
  recentRow: { gap: SPACING.xs, paddingVertical: 2 },
  recentChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  recentChipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs + 1, color: c.text.primary },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.sunken,
  },
  segment: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md + 2,
    borderRadius: RADII.pill,
  },
  segmentActive: { backgroundColor: c.bg.surface },
  segmentText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs + 1, color: c.text.secondary },
  segmentTextActive: { fontFamily: t.fonts.ui.semibold, color: c.text.primary },
  miniToggles: { flexDirection: 'row', gap: SPACING.xs },
  miniToggle: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.sunken,
  },
  miniToggleActive: { backgroundColor: c.accent.wash, borderColor: c.accent.primary },
  miniToggleText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.primary },
  section: { gap: SPACING.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionCount: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  label: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: c.text.secondary,
  },
  bookGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  bookTile: {
    width: '31.8%',
    minHeight: 48,
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
  },
  bookTileActive: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  bookTileName: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs + 1, color: c.text.primary },
  bookTileNameActive: { color: c.text.onAccent, fontFamily: t.fonts.ui.semibold },
  bookTileCh: { fontFamily: t.fonts.ui.regular, fontSize: 11, color: c.text.secondary },
  bookTileChActive: { color: c.text.onAccent, opacity: 0.85 },
  bookListCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
    overflow: 'hidden',
  },
  bookListRow: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md + 2,
    borderBottomWidth: 1,
    borderBottomColor: c.border.subtle,
  },
  bookListRowActive: { backgroundColor: c.accent.wash },
  bookListName: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  bookListMeta: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  bookMetaCount: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  exploreRow: { flexDirection: 'row', gap: SPACING.sm },
  exploreCard: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET + 8,
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: c.bg.sunken,
  },
  exploreTitle: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  exploreSub: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  translationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: c.border.subtle,
  },
  translationChips: { gap: SPACING.xs },
  trChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  trChipActive: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  trChipText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  trChipTextActive: { color: c.text.onAccent },
  compare: {
    minHeight: MIN_TOUCH_TARGET - 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  compareText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
  stepTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: MIN_TOUCH_TARGET },
  rangeRow: { gap: SPACING.xs, paddingBottom: 2 },
  rangeChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.sunken,
  },
  rangeChipActive: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  rangeChipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  rangeChipTextActive: { fontFamily: t.fonts.ui.semibold, color: c.text.onAccent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  cell: {
    width: 52,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
  },
  cellActive: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  cellText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiMd, color: c.text.primary },
  cellTextActive: { fontFamily: t.fonts.ui.semibold, color: c.text.onAccent },
  peekCard: {
    gap: SPACING.sm,
    padding: SPACING.md + 2,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.strong,
    backgroundColor: c.bg.sunken,
    marginTop: SPACING.sm,
  },
  peekHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  peekLabel: { fontFamily: t.fonts.ui.semibold, fontSize: 11, letterSpacing: 1, color: c.accent.primary },
  peekText: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiSm + 1, lineHeight: 22, color: c.text.primary },
  muted: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
}));
