// FR-101 structured reader (mobile) + FR-104 Focus Mode + FR-301 word card — design round 2026-11-28.
//
// Renders a chapter from the headless reader store; no SQL here (AGENTS.md rule 1).
//
//   header   — search · passage pill ("John 3 · KJV", opens book/chapter/translation) · "Aa"
//   page     — book name, the chapter numeral as a rubric, verses with rubric verse numbers;
//              chapter navigation sits at the end of the chapter, where the reader arrives
//   floating — above the pill nav: the word card when an aligned word is tapped, otherwise the
//              audio bar
//
// The reader reopens where it was last (device-local `lastPassage`), falls back to an installed
// translation, and shows a gentle way to the Library when no Bible is installed yet.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { useFocusEffect, useRouter } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  bookName,
  computeVerseMarks,
  fromCanonicalVerseId,
  personalMarkName,
  personalMarksByVerse,
  countSignalVerses,
  pushRecentPassage,
  SIGNAL_CATEGORY_ORDER,
  strongsOccurrenceRank,
  type Footnote,
  type PersonalSignal,
  type PrayerSignal,
  type SignalCategory,
  type SymbolTag,
  type TranslationSummary,
  type Verse,
  type VerseWordAlignment,
} from '@breath-and-word/core';
import { FONT_SIZES, INDUCTIVE_HIGHLIGHTS, inductiveWash, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';

import { AudioMiniPlayer } from './AudioMiniPlayer';
import { CaptureSheet } from './CaptureSheet';
import { passageListHref } from './CollectionsScreen';
import { useCoreRuntime } from './CoreRuntime';
import { setFocusMode, useFocusMode } from './nav/chrome';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { PassageSheet } from './reader/PassageSheet';
import { markTarget, PersonalMarkCard, PersonalMarkList, PersonalMarkSheet, PersonalSign, type MarkTarget } from './reader/PersonalMarks';
import { ReadingSettingsSheet } from './reader/ReadingSettingsSheet';
import { SignalCard } from './reader/SignalCard';
import { SIGNAL_LABELS, SignalSign } from './reader/SignalSign';
import { WordCard } from './reader/WordCard';
import { useCurrentUserId } from './study/useCurrentUserId';
import { useCoreStore, useCoreStoreSelector } from './useCoreStore';
import { VerseSpans } from './VerseSpans';

/** A first open with nothing remembered starts at John 1 — "In the beginning was the Word". */
const FIRST_BOOK = 43;
const FIRST_CHAPTER = 1;
/** Preferred default translation pack when several are installed. */
const PREFERRED_PACK = 'core_bsb';
/** A verse opened from a list lands this far below the top of the page. */
const ARRIVAL_OFFSET = 96;

/** Where the reader opens; any field left out comes from the last passage or the defaults. */
export interface ReaderStart {
  readonly packId?: string;
  readonly translationCode?: string;
  readonly bookNumber?: number;
  readonly chapter?: number;
}

export interface ReaderScreenProps {
  /** Deep-link start (`/read?pack=trans_kjv&translation=KJV&book=43&chapter=3`). */
  readonly start?: ReaderStart;
}

interface ActiveWord {
  readonly alignment: VerseWordAlignment;
  readonly text: string;
}

export function ReaderScreen({ start }: ReaderScreenProps = {}) {
  const styles = useStyles();
  const theme = useTheme();
  const { colors } = theme;
  const runtime = useCoreRuntime();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useCurrentUserId();
  const clearance = useNavClearance();
  const focusMode = useFocusMode();
  const { location, chapter, status, error, books, translations, focusVerseId } = useCoreStore(runtime.stores.reader);
  // Select only the slices the page draws: a word lookup's loading flags must not re-render
  // every verse of the chapter.
  const highlights = useCoreStoreSelector(runtime.stores.study, (state) => state.highlights);
  const wordAlignments = useCoreStoreSelector(runtime.stores.study, (state) => state.wordAlignments);
  const narratedVerseId = useCoreStoreSelector(runtime.stores.audio, (state) => state.activeVerseId);
  // FR-501/502 — Scripture Signals for the open chapter and the tapped verse's cards.
  const chapterSignals = useCoreStoreSelector(runtime.stores.signals, (state) => state.signals);
  const signalCards = useCoreStoreSelector(runtime.stores.signals, (state) => state.cards);
  const signalVerseId = useCoreStoreSelector(runtime.stores.signals, (state) => state.cardVerseId);
  const [signalFocus, setSignalFocus] = useState<SignalCategory | null>(null);
  // FR-506 — the reader's own marks: a layer of its own, whatever the curated signs are set to.
  const ownMarks = useCoreStoreSelector(runtime.stores.personalSignals, (state) => state.marks);
  /** The verse whose own marks are open (a verse with curated signs opens their card instead). */
  const [ownVerseId, setOwnVerseId] = useState<number | null>(null);
  const [marking, setMarking] = useState<MarkTarget | null>(null);
  // FR-507 — a Truth Chain left to read a passage in its chapter: the way back to it.
  const chainStop = useCoreStoreSelector(runtime.stores.truthChain, (state) => state.trail[state.trail.length - 1] ?? null);

  const [translationsReady, setTranslationsReady] = useState(false);
  const [passageOpen, setPassageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** FR-201 — the ≤2-tap capture sheet (from "Pray it" or a long press on a verse). */
  const [captureOpen, setCaptureOpen] = useState(false);
  const [activeFootnote, setActiveFootnote] = useState<Footnote | null>(null);
  const [activeWord, setActiveWord] = useState<ActiveWord | null>(null);

  // Focus Mode is a reader state: leaving the reader always brings the chrome back.
  useEffect(() => () => setFocusMode(false), []);

  useEffect(() => {
    let live = true;
    void runtime.stores.reader
      .getState()
      .loadTranslations()
      .finally(() => {
        if (live) setTranslationsReady(true);
      });
    return () => {
      live = false;
    };
  }, [runtime]);

  // Decide where to open: an explicit deep link wins, then the remembered passage, then an
  // installed translation at John 1. Applied once per distinct start request.
  const lastPassage = theme.prefs.lastPassage;
  const target = useMemo(() => {
    if (!translationsReady) return null;
    const installed = (packId: string, code: string) => translations.some((t) => t.packId === packId && t.translationCode === code);
    if (start?.packId !== undefined && start.translationCode !== undefined) {
      return { packId: start.packId, translationCode: start.translationCode, bookNumber: start.bookNumber ?? FIRST_BOOK, chapter: start.chapter ?? FIRST_CHAPTER };
    }
    if (lastPassage !== null && installed(lastPassage.packId, lastPassage.translationCode) && start?.bookNumber === undefined) {
      return lastPassage;
    }
    const fallback = translations.find((t) => t.packId === PREFERRED_PACK) ?? translations[0];
    if (fallback === undefined) return null;
    return { packId: fallback.packId, translationCode: fallback.translationCode, bookNumber: start?.bookNumber ?? FIRST_BOOK, chapter: start?.chapter ?? FIRST_CHAPTER };
  }, [translationsReady, translations, start, lastPassage]);

  const appliedStart = useRef<string | null>(null);
  const startKey = JSON.stringify(start ?? {});
  useEffect(() => {
    if (target === null || appliedStart.current === startKey) return;
    appliedStart.current = startKey;
    // Coming back to a passage already open (or opened from a list, FR-502) keeps it.
    if (startKey === '{}' && runtime.stores.reader.getState().location !== null) return;
    void runtime.stores.reader.getState().openChapter(target);
    void runtime.stores.reader.getState().loadBooks(target.packId, target.translationCode);
  }, [runtime, target, startKey]);

  // Remember the passage each time a chapter opens successfully.
  const update = theme.update;
  const locationKey = location === null ? null : `${location.packId}|${location.translationCode}|${location.bookNumber}|${location.chapter}`;
  useEffect(() => {
    if (status !== 'ready' || location === null) return;
    const last = lastPassage;
    const lastKey = last === null ? null : `${last.packId}|${last.translationCode}|${last.bookNumber}|${last.chapter}`;
    if (lastKey !== locationKey) update({ lastPassage: location });
    // `location` is captured via its key; re-run only when the passage (or load status) changes.
  }, [status, locationKey, update]);

  const packId = location?.packId ?? target?.packId ?? PREFERRED_PACK;
  const translationCode = location?.translationCode ?? target?.translationCode ?? '';
  const bookNumber = location?.bookNumber ?? target?.bookNumber ?? FIRST_BOOK;
  const chapterNumber = location?.chapter ?? target?.chapter ?? FIRST_CHAPTER;
  const chapterCount = books.find((book) => book.bookNumber === bookNumber)?.chapterCount;
  const reference = `${bookName(bookNumber)} ${chapterNumber}`;

  const openChapter = useCallback(
    (nextBook: number, nextChapter: number, translation?: TranslationSummary) => {
      if (nextChapter < 1) return;
      setActiveWord(null);
      const next = {
        packId: translation?.packId ?? packId,
        translationCode: translation?.translationCode ?? translationCode,
        bookNumber: nextBook,
        chapter: nextChapter,
      };
      void runtime.stores.reader.getState().openChapter(next);
      if (translation !== undefined) void runtime.stores.reader.getState().loadBooks(next.packId, next.translationCode);
    },
    [runtime, packId, translationCode],
  );

  // FR-101 — footnote markers resolve to the chapter's note bodies.
  const footnotesById = useMemo(() => new Map((chapter?.footnotes ?? []).map((note) => [note.footnoteId, note])), [chapter]);
  const openFootnote = useCallback(
    (footnoteId: string) => {
      const note = footnotesById.get(footnoteId);
      if (note !== undefined) setActiveFootnote(note);
    },
    [footnotesById],
  );

  // FR-304 highlights and FR-301 word alignments for the open chapter.
  const firstVerseId = chapter?.verses[0]?.canonicalVerseId;
  const lastVerseId = chapter?.verses[chapter.verses.length - 1]?.canonicalVerseId;
  useEffect(() => {
    if (userId === null || firstVerseId === undefined || lastVerseId === undefined) return;
    void runtime.stores.study.getState().loadRangeStudy(userId, firstVerseId, lastVerseId, translationCode);
  }, [runtime, userId, firstVerseId, lastVerseId, translationCode]);
  useEffect(() => {
    if (firstVerseId === undefined || lastVerseId === undefined) return;
    void runtime.stores.study.getState().loadRangeAlignments(packId, translationCode, firstVerseId, lastVerseId);
  }, [runtime, packId, translationCode, firstVerseId, lastVerseId]);

  // FR-501 — signals for this chapter; a new chapter clears the focus filter and any open card.
  useEffect(() => {
    if (status !== 'ready' || location === null) return;
    setSignalFocus(null);
    setOwnVerseId(null);
    runtime.stores.signals.getState().closeCards();
    void runtime.stores.signals.getState().loadChapter(location.bookNumber, location.chapter);
  }, [runtime, status, locationKey]);

  const signalsStyle = theme.prefs.signalsStyle;
  const verseIds = useMemo(() => (chapter?.verses ?? []).map((v) => v.canonicalVerseId), [chapter]);
  const signalMarks = useMemo(
    // Focusing a category (the pills) shows every verse of it, whatever the page style.
    () => computeVerseMarks(chapterSignals, verseIds, signalFocus !== null ? 'labelled' : signalsStyle, signalFocus ?? undefined),
    [chapterSignals, verseIds, signalsStyle, signalFocus],
  );
  useEffect(() => {
    void runtime.stores.personalSignals.getState().load();
  }, [runtime]);
  const ownByVerse = useMemo(() => personalMarksByVerse(ownMarks, verseIds), [ownMarks, verseIds]);
  // FR-502 — how many passages of each category the whole book holds.
  const bookList = useCoreStoreSelector(runtime.stores.passages, (state) => (state.bookNumber === bookNumber ? state.bookCounts : null));
  const openBook = location?.bookNumber;
  useEffect(() => {
    if (openBook !== undefined) void runtime.stores.passages.getState().loadOverview(openBook);
  }, [runtime, openBook]);

  // FR-502 — bring a passage chosen from a list into view: its row reports where it was laid out.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowTops = useRef(new Map<number, number>());
  const reduceMotion = useReducedMotion() === true;
  const [arrivedVerseId, setArrivedVerseId] = useState<number | null>(null);
  const shownChapter = chapter === null ? null : `${chapter.bookNumber}:${chapter.chapter}`;
  useLayoutEffect(() => {
    rowTops.current.clear();
    setArrivedVerseId(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false }); // a new chapter starts at its beginning
  }, [shownChapter]);
  // Only the reader in front answers the request: one still covered by the list would use it up unseen.
  const inFrontRef = useRef(false);
  const [inFront, setInFront] = useState(false);
  useFocusEffect(
    useCallback(() => {
      inFrontRef.current = true;
      setInFront(true);
      return () => {
        inFrontRef.current = false;
        setInFront(false);
      };
    }, []),
  );
  const showFocusVerse = useCallback(() => {
    if (!inFrontRef.current) return;
    const wanted = runtime.stores.reader.getState().focusVerseId;
    const top = wanted === null ? undefined : rowTops.current.get(wanted);
    if (wanted === null || top === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, top - ARRIVAL_OFFSET), animated: !reduceMotion });
    setArrivedVerseId(wanted);
    runtime.stores.reader.getState().clearFocusVerse();
  }, [runtime, reduceMotion]);
  const onRowLayout = useCallback(
    (canonicalVerseId: number, top: number) => {
      rowTops.current.set(canonicalVerseId, top);
      if (runtime.stores.reader.getState().focusVerseId === canonicalVerseId) showFocusVerse();
    },
    [runtime, showFocusVerse],
  );
  useEffect(() => {
    if (focusVerseId === null || !inFront) return;
    if (status === 'ready' && chapter !== null && !chapter.verses.some((v) => v.canonicalVerseId === focusVerseId)) {
      runtime.stores.reader.getState().clearFocusVerse(); // this translation does not have the verse
    } else showFocusVerse();
  }, [runtime, focusVerseId, inFront, status, chapter, showFocusVerse]);
  const signalCounts = useMemo(() => countSignalVerses(chapterSignals, verseIds), [chapterSignals, verseIds]);
  const showSignalPills = signalsStyle !== 'off' && SIGNAL_CATEGORY_ORDER.some((c) => signalCounts[c] > 0);

  const openSignals = useCallback(
    (canonicalVerseId: number) => {
      setActiveWord(null);
      if (signalMarks.has(canonicalVerseId)) {
        setOwnVerseId(null);
        void runtime.stores.signals.getState().openCards(canonicalVerseId, translationCode);
        return;
      }
      runtime.stores.signals.getState().closeCards();
      if (ownByVerse.has(canonicalVerseId)) setOwnVerseId(canonicalVerseId);
      else setMarking(markTarget(canonicalVerseId));
    },
    [runtime, translationCode, signalMarks, ownByVerse],
  );
  const closeSignals = useCallback(() => runtime.stores.signals.getState().closeCards(), [runtime]);
  const passageText = useCallback(
    (startVerseId: number, endVerseId: number) =>
      (chapter?.verses ?? [])
        .filter((v) => v.canonicalVerseId >= startVerseId && v.canonicalVerseId <= endVerseId)
        .map((v) => v.plainText)
        .join(' '),
    [chapter],
  );
  const openChain = (startVerseId: number, endVerseId: number) => {
    closeSignals();
    setOwnVerseId(null);
    void runtime.stores.truthChain.getState().open({ startVerseId, endVerseId }, { packId, translationCode });
    router.push('/chain');
  };
  const praySignal = useCallback(
    (passageReference: string, text: string, signal: PrayerSignal | undefined) => {
      closeSignals();
      setOwnVerseId(null);
      router.push({
        pathname: '/prayer-engines',
        params: {
          reference: passageReference,
          text,
          ...(signal === undefined ? {} : { signal: JSON.stringify(signal) }),
        },
      });
    },
    [router, closeSignals],
  );

  const symbolsByVerse = useMemo(() => {
    const map = new Map<number, SymbolTag[]>();
    for (const h of highlights) {
      if (h.symbolTag === undefined) continue;
      for (let id = h.startVerseId; id <= h.endVerseId; id += 1) {
        const list = map.get(id) ?? [];
        if (!list.includes(h.symbolTag)) list.push(h.symbolTag);
        map.set(id, list);
      }
    }
    return map;
  }, [highlights]);

  // FR-301..305 — a verse number opens that verse's study tools.
  const openStudy = useCallback(
    (canonicalVerseId: number) => {
      router.push({ pathname: '/study', params: { verse: String(canonicalVerseId), pack: packId, translation: translationCode } });
    },
    [router, packId, translationCode],
  );

  const openWord = useCallback(
    (alignment: VerseWordAlignment) => {
      const verse = chapter?.verses.find((v) => v.canonicalVerseId === alignment.canonicalVerseId);
      const text = verse?.spans[alignment.spanIndex]?.text.slice(alignment.charStart, alignment.charEnd) ?? '';
      runtime.stores.signals.getState().closeCards();
      setOwnVerseId(null);
      setActiveWord({ alignment, text });
    },
    [chapter, runtime],
  );

  const editMark = useCallback((mark: PersonalSignal) => setMarking({ startVerseId: mark.startVerseId, endVerseId: mark.endVerseId, mark }), []);
  const openOwnMarks = ownVerseId === null ? undefined : ownByVerse.get(ownVerseId);

  const openCapture = useCallback(() => setCaptureOpen(true), []);

  const openWordStudy = useCallback(() => {
    if (activeWord === null) return;
    const { alignment } = activeWord;
    const verseAlignments = wordAlignments.get(alignment.canonicalVerseId) ?? [];
    setActiveWord(null);
    router.push({
      pathname: '/study',
      params: {
        verse: String(alignment.canonicalVerseId),
        pack: packId,
        translation: translationCode,
        ...(alignment.strongsId !== undefined ? { strongs: alignment.strongsId } : {}),
        ...(alignment.interlinearWordPos !== undefined ? { wordPos: String(alignment.interlinearWordPos) } : {}),
        rank: String(strongsOccurrenceRank(verseAlignments, alignment)),
      },
    });
  }, [activeWord, wordAlignments, router, packId, translationCode]);

  const atFirstChapter = chapterNumber <= 1;
  const atLastChapter = chapterCount !== undefined && chapterNumber >= chapterCount;
  const noBibleInstalled = translationsReady && translations.length === 0;
  const floatingBottom = clearance - SPACING.lg + SPACING.sm;

  return (
    <View style={styles.root}>
      {!focusMode && (
        <View style={styles.header}>
          <Pressable onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel="Search scripture" style={styles.iconButton}>
            <Icon name="search" color={colors.text.secondary} />
          </Pressable>
          <Pressable
            onPress={() => setPassageOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${reference}${translationCode !== '' ? `, ${translationCode}` : ''}. Change passage`}
            style={styles.passagePill}
          >
            <Text style={styles.passageText} numberOfLines={1}>
              {reference}
              {translationCode !== '' && <Text style={styles.passageCode}>{`  ·  ${translationCode}`}</Text>}
            </Text>
          </Pressable>
          <Pressable onPress={() => setSettingsOpen(true)} accessibilityRole="button" accessibilityLabel="Reading settings" style={styles.iconButton}>
            <Text style={styles.aa}>Aa</Text>
          </Pressable>
        </View>
      )}

      <ScrollView ref={scrollRef} contentContainerStyle={[styles.content, { paddingBottom: focusMode ? insets.bottom + SPACING.xxxl : clearance + 76 }]}>
        {noBibleInstalled && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Let’s add a Bible</Text>
            <Text style={styles.emptyBody}>
              Breath & Word reads entirely on your device. Download a translation once from the Library and it stays with you, even offline.
            </Text>
            <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" style={styles.primary}>
              <Text style={styles.primaryText}>Open the Library</Text>
            </Pressable>
          </View>
        )}

        {!noBibleInstalled && chapter === null && status !== 'error' && (
          <View style={styles.skeleton} accessibilityLabel="Loading chapter">
            <View style={[styles.skeletonLine, { width: '30%', height: 48 }]} />
            {[92, 100, 86, 97, 70].map((w, i) => (
              <View key={i} style={[styles.skeletonLine, { width: `${w}%` }]} />
            ))}
          </View>
        )}

        {error !== null && !noBibleInstalled && (
          <View style={styles.notice} accessibilityRole="alert">
            <Text style={styles.noticeText}>{error.userMessage}</Text>
            <Pressable onPress={() => setPassageOpen(true)} accessibilityRole="button">
              <Text style={styles.link}>Choose another passage</Text>
            </Pressable>
          </View>
        )}

        {chapter !== null && (
          <>
            <View style={styles.opening}>
              <Text style={styles.bookLabel}>{bookName(bookNumber)}</Text>
              <Text style={styles.numeral} accessibilityLabel={`Chapter ${chapterNumber}`}>
                {chapterNumber}
              </Text>
            </View>

            {chapter.verses.length === 0 && <Text style={styles.muted}>{`No text is available for ${reference}.`}</Text>}

            {showSignalPills && !focusMode && (
              <View style={styles.signalPills} accessibilityRole="tablist" accessibilityLabel="Signals in this chapter">
                <Pressable
                  onPress={() => setSignalFocus(null)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: signalFocus === null }}
                  style={[styles.signalPill, signalFocus === null && styles.signalPillActive]}
                >
                  <Text style={[styles.signalPillText, signalFocus === null && styles.signalPillTextActive]}>All</Text>
                </Pressable>
                {SIGNAL_CATEGORY_ORDER.filter((category) => signalCounts[category] > 0).map((category) => {
                  const active = signalFocus === category;
                  return (
                    <Pressable
                      key={category}
                      onPress={() => setSignalFocus(active ? null : category)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${SIGNAL_LABELS[category].many}, ${signalCounts[category]} verses`}
                      style={[styles.signalPill, active && styles.signalPillActive]}
                    >
                      <SignalSign category={category} size={15} />
                      <Text style={[styles.signalPillText, active && styles.signalPillTextActive]}>{String(signalCounts[category])}</Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => router.push(signalFocus === null ? '/collections' : passageListHref({ kind: 'book', bookNumber, category: signalFocus }))}
                  accessibilityRole="button"
                  hitSlop={4}
                  style={styles.browse}
                >
                  <Text style={styles.browseText}>
                    {signalFocus === null || bookList === null
                      ? 'Collections'
                      : `${SIGNAL_LABELS[signalFocus].many} in ${bookName(bookNumber)} · ${bookList[signalFocus]}`}
                  </Text>
                </Pressable>
              </View>
            )}

            {chapter.verses.map((verse) => (
              <VerseRow
                key={verse.canonicalVerseId}
                signs={focusMode ? undefined : signalMarks.get(verse.canonicalVerseId)?.categories}
                own={focusMode ? undefined : ownByVerse.get(verse.canonicalVerseId)}
                labelled={signalFocus !== null || signalsStyle === 'labelled'}
                dimmed={signalFocus !== null && !signalMarks.has(verse.canonicalVerseId)}
                onSign={openSignals}
                verse={verse}
                symbols={symbolsByVerse.get(verse.canonicalVerseId)}
                narrated={narratedVerseId === verse.canonicalVerseId}
                arrived={arrivedVerseId === verse.canonicalVerseId}
                onRowLayout={onRowLayout}
                focusMode={focusMode}
                alignments={wordAlignments.get(verse.canonicalVerseId)}
                activeAlignmentId={activeWord?.alignment.canonicalVerseId === verse.canonicalVerseId ? activeWord.alignment.id : undefined}
                onStudyVerse={openStudy}
                onWord={openWord}
                onFootnote={openFootnote}
                onCapture={openCapture}
              />
            ))}

            {!focusMode && (
              <View style={styles.chapterNav}>
                <Pressable
                  disabled={atFirstChapter}
                  onPress={() => openChapter(bookNumber, chapterNumber - 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`Previous chapter, ${bookName(bookNumber)} ${chapterNumber - 1}`}
                  style={[styles.chapterButton, atFirstChapter && styles.hidden]}
                >
                  <Icon name="back" size={16} color={colors.text.secondary} />
                  <Text style={styles.chapterButtonText}>{`${bookName(bookNumber)} ${chapterNumber - 1}`}</Text>
                </Pressable>
                <Pressable
                  disabled={atLastChapter}
                  onPress={() => openChapter(bookNumber, chapterNumber + 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`Next chapter, ${bookName(bookNumber)} ${chapterNumber + 1}`}
                  style={[styles.chapterButton, styles.chapterButtonNext, atLastChapter && styles.hidden]}
                >
                  <Text style={styles.chapterButtonNextText}>{`${bookName(bookNumber)} ${chapterNumber + 1}`}</Text>
                  <Icon name="chevronRight" size={16} color={colors.text.onAccent} />
                </Pressable>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {!focusMode && chapter !== null && (
        <View style={[styles.floating, { top: insets.top + SPACING.sm, bottom: floatingBottom }]} pointerEvents="box-none">
          {signalCards !== null && signalCards.length > 0 ? (
            <SignalCard
              cards={signalCards}
              passageText={passageText}
              translationCode={translationCode}
              onPray={praySignal}
              onKeep={() => {
                closeSignals();
                setCaptureOpen(true);
              }}
              onLinks={openChain}
              onClose={closeSignals}
              {...(signalVerseId === null
                ? {}
                : {
                    mine: (
                      <PersonalMarkList
                        titled
                        marks={ownByVerse.get(signalVerseId) ?? []}
                        onEdit={editMark}
                        onAdd={() => setMarking(markTarget(signalVerseId))}
                      />
                    ),
                  })}
            />
          ) : ownVerseId !== null && openOwnMarks !== undefined ? (
            <PersonalMarkCard
              verseId={ownVerseId}
              text={passageText(ownVerseId, ownVerseId)}
              marks={openOwnMarks}
              onEdit={editMark}
              onAdd={() => setMarking(markTarget(ownVerseId))}
              onPray={praySignal}
              onLinks={() => openChain(ownVerseId, ownVerseId)}
              onClose={() => setOwnVerseId(null)}
            />
          ) : activeWord !== null ? (
            <WordCard
              alignment={activeWord.alignment}
              englishWord={activeWord.text}
              packId={packId}
              translationCode={translationCode}
              mode={theme.prefs.wordView}
              onOpenStudy={openWordStudy}
              onPray={() => setCaptureOpen(true)}
              onMark={() => setMarking(markTarget(activeWord.alignment.canonicalVerseId))}
              onClose={() => setActiveWord(null)}
            />
          ) : (
            <>
              {chainStop !== null && (
                <Pressable onPress={() => router.push('/chain')} accessibilityRole="button" style={styles.chainBack}>
                  <Icon name="back" size={16} color={colors.text.primary} />
                  <Text style={styles.chapterButtonText}>{`Truth Chain · ${chainStop.passageReference}`}</Text>
                </Pressable>
              )}
              <AudioMiniPlayer floating packId={packId} translationCode={translationCode} bookNumber={bookNumber} chapter={chapterNumber} reference={reference} />
            </>
          )}
        </View>
      )}

      {focusMode && (
        <Pressable
          onPress={() => setFocusMode(false)}
          accessibilityRole="button"
          accessibilityLabel="Exit focus mode"
          style={[styles.exitFocus, { top: SPACING.md }]}
        >
          <Text style={styles.exitFocusText}>Exit focus</Text>
        </Pressable>
      )}

      <PassageSheet
        visible={passageOpen}
        onClose={() => setPassageOpen(false)}
        translations={translations}
        packId={packId}
        translationCode={translationCode}
        books={books}
        bookNumber={bookNumber}
        chapter={chapterNumber}
        onSelectTranslation={(t) => {
          openChapter(bookNumber, chapterNumber, t);
        }}
        onSelectChapter={(b, c) => {
          setPassageOpen(false);
          openChapter(b, c);
          theme.update({
            recentPassages: pushRecentPassage(theme.prefs.recentPassages, {
              packId,
              translationCode,
              bookNumber: b,
              chapter: c,
            }),
          });
        }}
        onSelectVerse={(b, c, canonicalVerseId) => {
          setPassageOpen(false);
          setActiveWord(null);
          void runtime.stores.reader.getState().openVerse({ packId, translationCode }, canonicalVerseId);
          theme.update({
            recentPassages: pushRecentPassage(theme.prefs.recentPassages, {
              packId,
              translationCode,
              bookNumber: b,
              chapter: c,
              verse: fromCanonicalVerseId(canonicalVerseId).verse,
            }),
          });
        }}
        onCompare={() => {
          setPassageOpen(false);
          router.push('/compare');
        }}
        onCollections={() => {
          setPassageOpen(false);
          router.push('/collections');
        }}
        onStory={() => {
          setPassageOpen(false);
          router.push('/story');
        }}
      />

      <ReadingSettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} onFocusMode={() => setFocusMode(true)} />

      <Modal visible={activeFootnote !== null} animationType="slide" transparent onRequestClose={() => setActiveFootnote(null)}>
        <View style={styles.noteBackdrop}>
          <View style={[styles.noteSheet, { paddingBottom: insets.bottom + SPACING.xl }]}>
            <View style={styles.noteHeader}>
              <Text style={styles.noteTitle}>{`Note ${activeFootnote?.marker ?? ''}`}</Text>
              <Pressable onPress={() => setActiveFootnote(null)} accessibilityRole="button" accessibilityLabel="Close footnote" style={styles.closeChip}>
                <Text style={styles.closeChipText}>Done</Text>
              </Pressable>
            </View>
            <Text style={styles.noteText}>{activeFootnote?.bodyText ?? ''}</Text>
          </View>
        </View>
      </Modal>

      {marking !== null && (
        <PersonalMarkSheet target={marking} text={passageText(marking.startVerseId, marking.endVerseId)} onClose={() => setMarking(null)} />
      )}

      <CaptureSheet visible={captureOpen} onClose={() => setCaptureOpen(false)} chapter={chapter} reference={reference} />
    </View>
  );
}

interface VerseRowProps {
  /** FR-501 — Scripture Signals categories on this verse (undefined = no sign). */
  readonly signs: readonly SignalCategory[] | undefined;
  /** FR-506 — the reader's own marks on this verse. */
  readonly own: readonly PersonalSignal[] | undefined;
  /** Labelled style (or a focused category): the verse sits on its category's soft wash. */
  readonly labelled: boolean;
  /** A category is focused and this verse is not in it. */
  readonly dimmed: boolean;
  readonly onSign: (canonicalVerseId: number) => void;
  readonly verse: Verse;
  readonly symbols: readonly SymbolTag[] | undefined;
  readonly narrated: boolean;
  /** Just opened from a list (FR-502): outlined so the eye finds it. */
  readonly arrived: boolean;
  readonly onRowLayout: (canonicalVerseId: number, top: number) => void;
  readonly focusMode: boolean;
  readonly alignments: readonly VerseWordAlignment[] | undefined;
  readonly activeAlignmentId: number | undefined;
  readonly onStudyVerse: (canonicalVerseId: number) => void;
  readonly onWord: (alignment: VerseWordAlignment) => void;
  readonly onFootnote: (footnoteId: string) => void;
  readonly onCapture: () => void;
}

/** One verse paragraph. Memoised: tapping a word re-renders only the verse it touched. */
const VerseRow = memo(function VerseRow({
  signs,
  own,
  labelled,
  dimmed,
  onSign,
  verse,
  symbols,
  narrated,
  arrived,
  onRowLayout,
  focusMode,
  alignments,
  activeAlignmentId,
  onStudyVerse,
  onWord,
  onFootnote,
  onCapture,
}: VerseRowProps) {
  const styles = useStyles();
  const { name: themeName, colors, dark } = useTheme();
  const wash = symbols?.[0];
  const firstSign = signs?.[0];
  const signWash =
    labelled && firstSign !== undefined
      ? withAlpha(colors.signal[firstSign.toLowerCase() as 'promise' | 'command' | 'warning' | 'wisdom'], dark ? 0.14 : 0.09)
      : undefined;
  return (
    <View
      onLayout={(event) => onRowLayout(verse.canonicalVerseId, event.nativeEvent.layout.y)}
      style={[styles.verseRow, signWash !== undefined && [styles.verseRowWashed, { backgroundColor: signWash }], dimmed && styles.verseDimmed, arrived && styles.verseArrived]}
    >
      {!focusMode && (
        <Pressable
          onPress={() => onSign(verse.canonicalVerseId)}
          accessibilityRole="button"
          accessibilityLabel={gutterLabel(verse.verse, signs, own)}
          hitSlop={8}
          style={styles.signGutter}
        >
          {signs?.slice(0, own === undefined ? 2 : 1).map((category) => <SignalSign key={category} category={category} size={17} />)}
          {own?.[0] !== undefined && <PersonalSign category={own[0].category} size={19} />}
        </Pressable>
      )}
    <Text
      style={[styles.verse, styles.verseText, wash !== undefined && { backgroundColor: inductiveWash(wash, themeName) }, narrated && styles.verseNarrated]}
      onLongPress={focusMode ? undefined : onCapture}
    >
      <Text
        style={styles.verseNumber}
        onPress={focusMode ? undefined : () => onStudyVerse(verse.canonicalVerseId)}
        accessibilityRole={focusMode ? undefined : 'button'}
        accessibilityLabel={focusMode ? undefined : `Study verse ${verse.verse}`}
        suppressHighlighting={false}
      >{`${verse.verse}\u2009 `}</Text>
      <VerseSpans
        verseId={verse.canonicalVerseId}
        spans={verse.spans}
        onFootnotePress={onFootnote}
        {...(focusMode ? {} : { alignments, onWordPress: onWord, ...(activeAlignmentId !== undefined ? { activeAlignmentId } : {}) })}
      />
      {symbols !== undefined && symbols.length > 0 && (
        <Text style={styles.verseNumber} accessibilityLabel={symbols.map((sym) => INDUCTIVE_HIGHLIGHTS[sym].meaning).join(', ')}>
          {`  ${symbols.map((sym) => INDUCTIVE_HIGHLIGHTS[sym].badge).join(' ')}`}
        </Text>
      )}
    </Text>
    </View>
  );
});

/** What the margin beside a verse says to a screen reader: its signs, the reader's marks, or "mark it". */
function gutterLabel(verse: number, signs: readonly SignalCategory[] | undefined, own: readonly PersonalSignal[] | undefined): string {
  const names = [...(signs ?? []).map((s) => SIGNAL_LABELS[s].one), ...(own ?? []).map((mark) => `your mark ${personalMarkName(mark)}`)];
  return names.length === 0 ? `Mark verse ${verse}` : `${names.join(' and ')}, verse ${verse}. Open`;
}

/** `#RRGGBB` + alpha → `rgba(…)`, for a category's soft wash (tokens give only the solid colour). */
function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  iconButton: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: MIN_TOUCH_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aa: { fontFamily: t.fonts.scripture.regular, fontSize: 18, color: c.text.secondary },
  passagePill: {
    flexShrink: 1,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg + 2,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  passageText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  passageCode: { fontFamily: t.fonts.ui.medium, color: c.text.secondary },
  content: { paddingHorizontal: SPACING.xl + 2, paddingTop: SPACING.sm, gap: SPACING.sm + 2 },
  opening: { gap: 2, marginTop: SPACING.md, marginBottom: SPACING.sm },
  bookLabel: {
    fontFamily: t.fonts.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: c.text.secondary,
  },
  numeral: {
    // Literata, not Cormorant: the bundled Cormorant build draws an old-style "1" that reads as a
    // Roman "I" and Android ignores its lining-figure feature. Cormorant stays for titles.
    fontFamily: t.fonts.scripture.medium,
    fontSize: FONT_SIZES.chapterNumeral - 6,
    lineHeight: (FONT_SIZES.chapterNumeral - 6) * 1.1,
    color: c.accent.rubric,
  },
  verse: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: t.scriptureSize,
    lineHeight: t.scriptureLineHeight,
    color: c.text.primary,
  },
  verseNarrated: { backgroundColor: c.bg.elevated },
  // FR-501 — a narrow gutter for the signs; the text keeps its full measure beside it.
  verseRow: { flexDirection: 'row', alignItems: 'flex-start', marginLeft: -(SPACING.lg + 4) },
  verseRowWashed: { borderRadius: 12, paddingVertical: SPACING.xxs },
  // An outline takes no room, so the text does not shift when it appears.
  verseArrived: { borderRadius: 12, outlineWidth: 1.5, outlineStyle: 'solid', outlineColor: c.accent.primary },
  verseDimmed: { opacity: 0.38 },
  signGutter: { width: SPACING.lg + 4, alignSelf: 'stretch', paddingTop: 5, alignItems: 'center', gap: 2 },
  verseText: { flex: 1 },
  signalPills: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.xs },
  signalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs + 2,
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.strong,
  },
  browse: { minHeight: 36, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  browseText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs + 1, color: c.accent.primary },
  signalPillActive: { backgroundColor: c.bg.elevated, borderColor: c.text.secondary },
  signalPillText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs + 1, color: c.text.secondary },
  signalPillTextActive: { color: c.text.primary },
  verseNumber: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: Math.max(10, Math.round(t.scriptureSize * 0.55)),
    color: c.text.verseNum,
  },
  chapterNav: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm, marginTop: SPACING.xl },
  chapterButton: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  chapterButtonText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  chapterButtonNext: { backgroundColor: c.accent.primary },
  chapterButtonNextText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.text.onAccent },
  hidden: { opacity: 0 },
  chainBack: {
    alignSelf: 'center',
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.strong,
    backgroundColor: c.bg.elevated,
  },
  // Reaches from the status bar to the nav, so a tall card shrinks and scrolls instead of running off the top.
  floating: { position: 'absolute', left: SPACING.md, right: SPACING.md, justifyContent: 'flex-end' },
  muted: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  link: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
  notice: { gap: SPACING.sm, padding: SPACING.lg, borderRadius: 16, backgroundColor: c.bg.sunken, marginTop: SPACING.lg },
  noticeText: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  empty: { gap: SPACING.md, marginTop: SPACING.xxl },
  emptyTitle: { fontFamily: t.fonts.display.semibold, fontSize: 34, color: c.text.primary },
  emptyBody: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.6, color: c.text.secondary },
  primary: {
    alignSelf: 'flex-start',
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.onAccent },
  skeleton: { gap: SPACING.md, marginTop: SPACING.lg },
  skeletonLine: { height: 16, borderRadius: 8, backgroundColor: c.bg.sunken },
  exitFocus: {
    position: 'absolute',
    right: SPACING.lg,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
    opacity: 0.55,
  },
  exitFocusText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  noteBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'transparent' },
  noteSheet: {
    padding: SPACING.xl,
    gap: SPACING.md,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: c.bg.surface,
    borderTopWidth: 1,
    borderColor: c.border.strong,
    shadowColor: c.shadow,
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 16,
  },
  noteHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  noteTitle: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiMd, color: c.text.primary },
  closeChip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: SPACING.lg, borderRadius: RADII.pill, backgroundColor: c.bg.elevated },
  closeChipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  noteText: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.6, color: c.text.primary },
}));
