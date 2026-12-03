// FR-101 structured reader (mobile) + FR-104 Focus Mode + FR-301 word card.
// Redesigned with:
// - 2px reading-progress thread & optional Immersive Scroll header auto-hide
// - Whisper-quiet header ambience/audio toggle + on-demand Audio popover (no permanent bottom dock)
// - Literary Paragraph Flow (with poetry stanza grouping) vs. Verse-by-Verse toggle
// - Quiet margin signs vs. Editorial Signal Cards
// - Contextual Tap-to-Act Verse Dock (Pray · Capture · Mark · Study · Chain)
// - Serene Chapter-End Colophon & 6-Point State coverage
// Zero SQL here (AGENTS.md rule 1).

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { useFocusEffect, useRouter } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  bookName,
  computeVerseMarks,
  countSignalVerses,
  formatCanonicalRange,
  fromCanonicalVerseId,
  groupVersesIntoParagraphs,
  personalMarkName,
  personalMarksByVerse,
  pushRecentPassage,
  SIGNAL_CATEGORY_ORDER,
  strongsOccurrenceRank,
  type Footnote,
  type PersonalSignal,
  type PrayerSignal,
  type SignalCategory,
  type SignalsStyle,
  type SymbolTag,
  type TranslationSummary,
  type Verse,
  type VerseParagraph,
  type VerseWordAlignment,
} from '@breath-and-word/core';
import {
  FONT_SIZES,
  INDUCTIVE_HIGHLIGHTS,
  inductiveWash,
  MIN_TOUCH_TARGET,
  RADII,
  SPACING,
} from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';

import { AudioMiniPlayer } from './AudioMiniPlayer';
import { CaptureSheet } from './CaptureSheet';
import { passageListHref } from './CollectionsScreen';
import { useCoreRuntime } from './CoreRuntime';
import { setFocusMode, useFocusMode } from './nav/chrome';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { PassageSheet } from './reader/PassageSheet';
import {
  markTarget,
  PersonalMarkCard,
  PersonalMarkList,
  PersonalMarkSheet,
  PersonalSign,
  type MarkTarget,
} from './reader/PersonalMarks';
import { ReadingSettingsSheet } from './reader/ReadingSettingsSheet';
import { SignalCard } from './reader/SignalCard';
import { SIGNAL_LABELS, SignalSign } from './reader/SignalSign';
import { WordCard } from './reader/WordCard';
import { useCurrentUserId } from './study/useCurrentUserId';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore, useCoreStoreSelector } from './useCoreStore';
import { VerseSpans } from './VerseSpans';

const FIRST_BOOK = 43;
const FIRST_CHAPTER = 1;
const PREFERRED_PACK = 'core_bsb';
const ARRIVAL_OFFSET = 96;

export interface ReaderStart {
  readonly packId?: string;
  readonly translationCode?: string;
  readonly bookNumber?: number;
  readonly chapter?: number;
}

export interface ReaderScreenProps {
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

  const { location, chapter, status, error, books, translations, focusVerseId } = useCoreStore(
    runtime.stores.reader,
  );
  const highlights = useCoreStoreSelector(runtime.stores.study, (state) => state.highlights);
  const wordAlignments = useCoreStoreSelector(runtime.stores.study, (state) => state.wordAlignments);
  const narratedVerseId = useCoreStoreSelector(runtime.stores.audio, (state) => state.activeVerseId);
  const audioPlaying = useCoreStoreSelector(runtime.stores.audio, (state) => state.isPlaying);
  const ambientTrack = useCoreStoreSelector(runtime.stores.audio, (state) => state.ambientTrack);
  const chapterSignals = useCoreStoreSelector(runtime.stores.signals, (state) => state.signals);
  const signalCards = useCoreStoreSelector(runtime.stores.signals, (state) => state.cards);
  const signalVerseId = useCoreStoreSelector(runtime.stores.signals, (state) => state.cardVerseId);
  const ownMarks = useCoreStoreSelector(runtime.stores.personalSignals, (state) => state.marks);
  const chainStop = useCoreStoreSelector(
    runtime.stores.truthChain,
    (state) => state.trail[state.trail.length - 1] ?? null,
  );

  const [signalFocus, setSignalFocus] = useState<SignalCategory | null>(null);
  const [ownVerseId, setOwnVerseId] = useState<number | null>(null);
  const [marking, setMarking] = useState<MarkTarget | null>(null);
  const [translationsReady, setTranslationsReady] = useState(false);
  const [passageOpen, setPassageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [selectedVerseId, setSelectedVerseId] = useState<number | null>(null);
  const [activeFootnote, setActiveFootnote] = useState<Footnote | null>(null);
  const [activeWord, setActiveWord] = useState<ActiveWord | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollY = useRef(0);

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

  const lastPassage = theme.prefs.lastPassage;
  const target = useMemo(() => {
    if (!translationsReady) return null;
    const installed = (packId: string, code: string) =>
      translations.some((t) => t.packId === packId && t.translationCode === code);
    if (start?.packId !== undefined && start.translationCode !== undefined) {
      return {
        packId: start.packId,
        translationCode: start.translationCode,
        bookNumber: start.bookNumber ?? FIRST_BOOK,
        chapter: start.chapter ?? FIRST_CHAPTER,
      };
    }
    if (lastPassage !== null && installed(lastPassage.packId, lastPassage.translationCode) && start?.bookNumber === undefined) {
      return lastPassage;
    }
    const fallback = translations.find((t) => t.packId === PREFERRED_PACK) ?? translations[0];
    if (fallback === undefined) return null;
    return {
      packId: fallback.packId,
      translationCode: fallback.translationCode,
      bookNumber: start?.bookNumber ?? FIRST_BOOK,
      chapter: start?.chapter ?? FIRST_CHAPTER,
    };
  }, [translationsReady, translations, start, lastPassage]);

  const appliedStart = useRef<string | null>(null);
  const startKey = JSON.stringify(start ?? {});
  useEffect(() => {
    if (target === null || appliedStart.current === startKey) return;
    appliedStart.current = startKey;
    if (startKey === '{}' && runtime.stores.reader.getState().location !== null) return;
    void runtime.stores.reader.getState().openChapter(target);
    void runtime.stores.reader.getState().loadBooks(target.packId, target.translationCode);
  }, [runtime, target, startKey]);

  const update = theme.update;
  const locationKey =
    location === null ? null : `${location.packId}|${location.translationCode}|${location.bookNumber}|${location.chapter}`;
  useEffect(() => {
    if (status !== 'ready' || location === null) return;
    const last = lastPassage;
    const lastKey = last === null ? null : `${last.packId}|${last.translationCode}|${last.bookNumber}|${last.chapter}`;
    if (lastKey !== locationKey) update({ lastPassage: location });
  }, [status, locationKey, update, lastPassage, location]);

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
      setSelectedVerseId(null);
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

  const footnotesById = useMemo(
    () => new Map((chapter?.footnotes ?? []).map((note) => [note.footnoteId, note])),
    [chapter],
  );
  const openFootnote = useCallback(
    (footnoteId: string) => {
      const note = footnotesById.get(footnoteId);
      if (note !== undefined) setActiveFootnote(note);
    },
    [footnotesById],
  );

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

  useEffect(() => {
    if (status !== 'ready' || location === null) return;
    setSignalFocus(null);
    setOwnVerseId(null);
    setSelectedVerseId(null);
    setHeaderHidden(false);
    setScrollProgress(0);
    runtime.stores.signals.getState().closeCards();
    void runtime.stores.signals.getState().loadChapter(location.bookNumber, location.chapter);
  }, [runtime, status, locationKey, location]);

  const signalsStyle = theme.prefs.signalsStyle;
  const verseIds = useMemo(() => (chapter?.verses ?? []).map((v) => v.canonicalVerseId), [chapter]);
  const signalMarks = useMemo(
    () =>
      computeVerseMarks(
        chapterSignals,
        verseIds,
        signalFocus !== null ? 'labelled' : signalsStyle,
        signalFocus ?? undefined,
      ),
    [chapterSignals, verseIds, signalsStyle, signalFocus],
  );
  useEffect(() => {
    void runtime.stores.personalSignals.getState().load();
  }, [runtime]);
  const ownByVerse = useMemo(() => personalMarksByVerse(ownMarks, verseIds), [ownMarks, verseIds]);
  const bookList = useCoreStoreSelector(runtime.stores.passages, (state) =>
    state.bookNumber === bookNumber ? state.bookCounts : null,
  );
  const openBook = location?.bookNumber;
  useEffect(() => {
    if (openBook !== undefined) void runtime.stores.passages.getState().loadOverview(openBook);
  }, [runtime, openBook]);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowTops = useRef(new Map<number, number>());
  const reduceMotion = useReducedMotion() === true;
  const [arrivedVerseId, setArrivedVerseId] = useState<number | null>(null);
  const shownChapter = chapter === null ? null : `${chapter.bookNumber}:${chapter.chapter}`;
  useLayoutEffect(() => {
    rowTops.current.clear();
    setArrivedVerseId(null);
    lastScrollY.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [shownChapter]);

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
    setSelectedVerseId(wanted);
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
    if (
      status === 'ready' &&
      chapter !== null &&
      !chapter.verses.some((v) => v.canonicalVerseId === focusVerseId)
    ) {
      runtime.stores.reader.getState().clearFocusVerse();
    } else {
      showFocusVerse();
    }
  }, [runtime, focusVerseId, inFront, status, chapter, showFocusVerse]);

  const signalCounts = useMemo(() => countSignalVerses(chapterSignals, verseIds), [chapterSignals, verseIds]);
  const showSignalPills =
    signalsStyle !== 'off' && SIGNAL_CATEGORY_ORDER.some((c) => signalCounts[c] > 0);
  const cardMode = signalFocus !== null || signalsStyle === 'labelled';

  const openSignals = useCallback(
    (canonicalVerseId: number) => {
      setActiveWord(null);
      setSelectedVerseId(null);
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

  const openChain = useCallback(
    (startVerseId: number, endVerseId: number) => {
      closeSignals();
      setOwnVerseId(null);
      setSelectedVerseId(null);
      void runtime.stores.truthChain.getState().open({ startVerseId, endVerseId }, { packId, translationCode });
      router.push('/chain');
    },
    [closeSignals, runtime, packId, translationCode, router],
  );

  const praySignal = useCallback(
    (passageReference: string, text: string, signal: PrayerSignal | undefined) => {
      closeSignals();
      setOwnVerseId(null);
      setSelectedVerseId(null);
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

  const openStudy = useCallback(
    (canonicalVerseId: number) => {
      setSelectedVerseId(null);
      router.push({
        pathname: '/study',
        params: { verse: String(canonicalVerseId), pack: packId, translation: translationCode },
      });
    },
    [router, packId, translationCode],
  );

  const openWord = useCallback(
    (alignment: VerseWordAlignment) => {
      const verse = chapter?.verses.find((v) => v.canonicalVerseId === alignment.canonicalVerseId);
      const text =
        verse?.spans[alignment.spanIndex]?.text.slice(alignment.charStart, alignment.charEnd) ?? '';
      runtime.stores.signals.getState().closeCards();
      setOwnVerseId(null);
      setSelectedVerseId(null);
      setActiveWord({ alignment, text });
    },
    [chapter, runtime],
  );

  const toggleVerseSelection = useCallback(
    (canonicalVerseId: number) => {
      if (focusMode) return;
      setActiveWord(null);
      setOwnVerseId(null);
      closeSignals();
      setSelectedVerseId((prev) => (prev === canonicalVerseId ? null : canonicalVerseId));
    },
    [focusMode, closeSignals],
  );

  const editMark = useCallback(
    (mark: PersonalSignal) => setMarking({ startVerseId: mark.startVerseId, endVerseId: mark.endVerseId, mark }),
    [],
  );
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
        ...(alignment.interlinearWordPos !== undefined
          ? { wordPos: String(alignment.interlinearWordPos) }
          : {}),
        rank: String(strongsOccurrenceRank(verseAlignments, alignment)),
      },
    });
  }, [activeWord, wordAlignments, router, packId, translationCode]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const y = contentOffset.y;
      const maxScroll = Math.max(1, contentSize.height - layoutMeasurement.height);
      setScrollProgress(Math.max(0, Math.min(1, y / maxScroll)));

      if (
        theme.prefs.immersiveScroll &&
        !focusMode &&
        !audioOpen &&
        selectedVerseId === null
      ) {
        const dy = y - lastScrollY.current;
        if (y > 64 && dy > 8) {
          setHeaderHidden(true);
        } else if (dy < -12 || y < 24) {
          setHeaderHidden(false);
        }
      }
      lastScrollY.current = y;
    },
    [theme.prefs.immersiveScroll, focusMode, audioOpen, selectedVerseId],
  );

  const paragraphs = useMemo(
    () => (chapter !== null ? groupVersesIntoParagraphs(chapter.verses) : []),
    [chapter],
  );

  const selectedVerseObj = useMemo(
    () => (selectedVerseId === null ? null : (chapter?.verses.find((v) => v.canonicalVerseId === selectedVerseId) ?? null)),
    [chapter, selectedVerseId],
  );

  const signalSummaryLine = useMemo(() => {
    const parts: string[] = [];
    for (const cat of SIGNAL_CATEGORY_ORDER) {
      const count = signalCounts[cat];
      if (count > 0) parts.push(`${count} ${count === 1 ? SIGNAL_LABELS[cat].one : SIGNAL_LABELS[cat].many}`);
    }
    return parts.join(' · ');
  }, [signalCounts]);

  const audioActive = audioPlaying || ambientTrack !== 'none';
  const atFirstChapter = chapterNumber <= 1;
  const atLastChapter = chapterCount !== undefined && chapterNumber >= chapterCount;
  const noBibleInstalled = translationsReady && translations.length === 0;
  const floatingBottom = clearance - SPACING.lg + SPACING.sm;

  const prayThisChapter = useCallback(() => {
    if (chapter === null || chapter.verses.length === 0) return;
    const firstProm = chapterSignals.find((s) => s.category === 'PROMISE');
    const startId = firstProm?.startVerseId ?? chapter.verses[0]!.canonicalVerseId;
    const endId = firstProm?.endVerseId ?? chapter.verses[Math.min(2, chapter.verses.length - 1)]!.canonicalVerseId;
    praySignal(formatCanonicalRange(startId, endId), passageText(startId, endId), undefined);
  }, [chapter, chapterSignals, passageText, praySignal]);

  const dockVisible =
    !focusMode &&
    selectedVerseObj !== null &&
    !audioOpen &&
    (signalCards === null || signalCards.length === 0) &&
    ownVerseId === null &&
    activeWord === null;

  return (
    <View style={styles.root}>
      {/* 2px Razor-Thin Reading Progress Thread */}
      <View style={styles.progressTrack} pointerEvents="none">
        <View style={[styles.progressFill, { width: `${Math.round(scrollProgress * 100)}%` }]} />
      </View>

      {!focusMode && !headerHidden && (
        <View style={styles.header}>
          <Pressable
            onPress={() => router.push('/search')}
            accessibilityRole="button"
            accessibilityLabel="Search scripture"
            style={styles.iconButton}
          >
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
          <View style={styles.headerRight}>
            {/* Whisper-quiet borderless Ambience / Listen toggle */}
            <Pressable
              onPress={() => setAudioOpen((prev) => !prev)}
              accessibilityRole="button"
              accessibilityState={{ expanded: audioOpen }}
              accessibilityLabel={audioActive ? 'Ambience or audio playing. Open controls' : 'Open ambience and audio'}
              style={[styles.iconButton, !audioActive && !audioOpen && styles.subtleTrigger]}
            >
              <Icon
                name="headphones"
                size={18}
                color={audioActive || audioOpen ? colors.accent.primary : colors.text.secondary}
              />
              {audioActive && <View style={styles.activeDot} />}
            </Pressable>
            <Pressable
              onPress={() => setSettingsOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Reading settings"
              style={styles.iconButton}
            >
              <Text style={styles.aa}>Aa</Text>
            </Pressable>
          </View>
        </View>
      )}

      {!focusMode && headerHidden && (
        <Pressable
          onPress={() => setHeaderHidden(false)}
          accessibilityRole="button"
          accessibilityLabel="Show reader bar"
          style={[styles.restoreBarBtn, { top: SPACING.xs }]}
        >
          <Text style={styles.restoreBarText}>{`${reference} ▾`}</Text>
        </Pressable>
      )}

      {!focusMode && <OfflineBanner />}

      <ScrollView
        ref={scrollRef}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: focusMode ? insets.bottom + SPACING.xxxl : clearance + (dockVisible ? 72 : 24) },
        ]}
      >
        {noBibleInstalled && (
          <EmptyStateCard
            icon="read"
            tone="wash"
            title="Let’s add a Bible"
            body="Breath & Word reads entirely on your device. Download a translation once from the Library and it stays with you, even offline."
            actionLabel="Open the Library"
            onAction={() => router.navigate('/library')}
          />
        )}

        {!noBibleInstalled && chapter === null && status !== 'error' && (
          <View style={styles.skeletonWrap} accessibilityLabel="Loading chapter">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={3} />
          </View>
        )}

        {error !== null && !noBibleInstalled && (
          <ErrorStateCard
            title="Couldn’t open this chapter"
            body={error.userMessage}
            retryLabel="Choose another passage"
            onRetry={() => setPassageOpen(true)}
          />
        )}

        {chapter !== null && (
          <>
            <View style={styles.opening}>
              <Text style={styles.bookLabel}>{bookName(bookNumber)}</Text>
              <Text style={styles.numeral} accessibilityLabel={`Chapter ${chapterNumber}`}>
                {chapterNumber}
              </Text>
            </View>

            {chapter.verses.length === 0 && (
              <Text style={styles.muted}>{`No text is available for ${reference}.`}</Text>
            )}

            {showSignalPills && !focusMode && (
              <View
                style={styles.signalPills}
                accessibilityRole="tablist"
                accessibilityLabel="Signals in this chapter"
              >
                <Pressable
                  onPress={() => setSignalFocus(null)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: signalFocus === null }}
                  style={[styles.signalPill, signalFocus === null && styles.signalPillActive]}
                >
                  <Text
                    style={[
                      styles.signalPillText,
                      signalFocus === null && styles.signalPillTextActive,
                    ]}
                  >
                    All
                  </Text>
                </Pressable>
                {SIGNAL_CATEGORY_ORDER.filter((category) => signalCounts[category] > 0).map(
                  (category) => {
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
                        <Text style={[styles.signalPillText, active && styles.signalPillTextActive]}>
                          {String(signalCounts[category])}
                        </Text>
                      </Pressable>
                    );
                  },
                )}
                <Pressable
                  onPress={() =>
                    router.push(
                      signalFocus === null
                        ? '/collections'
                        : passageListHref({ kind: 'book', bookNumber, category: signalFocus }),
                    )
                  }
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

            {theme.prefs.readerLayout === 'paragraph' && !cardMode ? (
              <View style={styles.paragraphList}>
                {paragraphs.map((paragraph, pIndex) => (
                  <ParagraphBlock
                    key={`${shownChapter}-p-${pIndex}`}
                    paragraph={paragraph}
                    focusMode={focusMode}
                    signalsStyle={theme.prefs.signalsStyle}
                    signalFocus={signalFocus}
                    signalMarks={signalMarks}
                    ownByVerse={ownByVerse}
                    symbolsByVerse={symbolsByVerse}
                    narratedVerseId={narratedVerseId}
                    arrivedVerseId={arrivedVerseId}
                    selectedVerseId={selectedVerseId}
                    wordAlignments={wordAlignments}
                    activeAlignmentId={activeWord?.alignment.id}
                    onRowLayout={onRowLayout}
                    onSign={openSignals}
                    onSelectVerse={toggleVerseSelection}
                    onWord={openWord}
                    onFootnote={openFootnote}
                  />
                ))}
              </View>
            ) : (
              chapter.verses.map((verse) => (
                <VerseRow
                  key={verse.canonicalVerseId}
                  signs={focusMode ? undefined : signalMarks.get(verse.canonicalVerseId)?.categories}
                  own={focusMode ? undefined : ownByVerse.get(verse.canonicalVerseId)}
                  labelled={cardMode}
                  quietUnderline={theme.prefs.signalsStyle === 'quiet'}
                  dimmed={signalFocus !== null && !signalMarks.has(verse.canonicalVerseId)}
                  onSign={openSignals}
                  verse={verse}
                  symbols={symbolsByVerse.get(verse.canonicalVerseId)}
                  narrated={narratedVerseId === verse.canonicalVerseId}
                  arrived={arrivedVerseId === verse.canonicalVerseId}
                  selected={selectedVerseId === verse.canonicalVerseId}
                  onRowLayout={onRowLayout}
                  focusMode={focusMode}
                  alignments={wordAlignments.get(verse.canonicalVerseId)}
                  activeAlignmentId={
                    activeWord?.alignment.canonicalVerseId === verse.canonicalVerseId
                      ? activeWord.alignment.id
                      : undefined
                  }
                  onSelectVerse={toggleVerseSelection}
                  onWord={openWord}
                  onFootnote={openFootnote}
                  onCapture={openCapture}
                />
              ))
            )}

            {!focusMode && (
              <View style={styles.colophon}>
                <Text style={styles.colophonLabel}>{`END OF ${reference.toUpperCase()}`}</Text>
                {signalSummaryLine !== '' && (
                  <Text style={styles.colophonSummary}>{signalSummaryLine}</Text>
                )}
                <Pressable
                  onPress={prayThisChapter}
                  accessibilityRole="button"
                  style={styles.colophonPrayBtn}
                >
                  <Icon name="pray" size={14} color={colors.accent.onWash} />
                  <Text style={styles.colophonPrayText}>Pause &amp; pray this chapter</Text>
                </Pressable>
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
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Tap-outside backdrop + On-Demand Header Audio Popover */}
      {!focusMode && audioOpen && (
        <Pressable
          onPress={() => setAudioOpen(false)}
          accessibilityLabel="Dismiss ambience controls"
          style={styles.audioOverlay}
        />
      )}
      {!focusMode && chapter !== null && (
        <View
          pointerEvents="box-none"
          style={[styles.audioPopoverWrap, { top: headerHidden ? SPACING.xxl : 58 + SPACING.xs }]}
        >
          <AudioMiniPlayer
            popover
            open={audioOpen}
            onClose={() => setAudioOpen(false)}
            packId={packId}
            translationCode={translationCode}
            bookNumber={bookNumber}
            chapter={chapterNumber}
            reference={reference}
          />
        </View>
      )}

      {/* Contextual Floating Area (SignalCard · OwnMarks · WordCard · Contextual Verse Dock · Chain Back) */}
      {!focusMode && chapter !== null && (
        <View
          style={[styles.floating, { top: insets.top + SPACING.sm, bottom: floatingBottom }]}
          pointerEvents="box-none"
        >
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
          ) : dockVisible && selectedVerseObj !== null ? (
            <View style={styles.verseDock}>
              <Text style={styles.dockVerseTag}>{`v.${selectedVerseObj.verse}`}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.dockActions}
              >
                <Pressable
                  onPress={() =>
                    praySignal(
                      formatCanonicalRange(selectedVerseObj.canonicalVerseId, selectedVerseObj.canonicalVerseId),
                      selectedVerseObj.plainText,
                      undefined,
                    )
                  }
                  accessibilityRole="button"
                  style={styles.dockBtn}
                >
                  <Icon name="pray" size={13} color={colors.accent.primary} />
                  <Text style={styles.dockBtnText}>Pray</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setSelectedVerseId(null);
                    openCapture();
                  }}
                  accessibilityRole="button"
                  style={styles.dockBtn}
                >
                  <Icon name="journal" size={13} color={colors.accent.primary} />
                  <Text style={styles.dockBtnText}>Capture</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const id = selectedVerseObj.canonicalVerseId;
                    setSelectedVerseId(null);
                    if (ownByVerse.has(id)) setOwnVerseId(id);
                    else setMarking(markTarget(id));
                  }}
                  accessibilityRole="button"
                  style={styles.dockBtn}
                >
                  <Icon name="bookmark" size={13} color={colors.accent.primary} />
                  <Text style={styles.dockBtnText}>Mark</Text>
                </Pressable>
                <Pressable
                  onPress={() => openStudy(selectedVerseObj.canonicalVerseId)}
                  accessibilityRole="button"
                  style={styles.dockBtn}
                >
                  <Icon name="read" size={13} color={colors.accent.primary} />
                  <Text style={styles.dockBtnText}>Study</Text>
                </Pressable>
                <Pressable
                  onPress={() => openChain(selectedVerseObj.canonicalVerseId, selectedVerseObj.canonicalVerseId)}
                  accessibilityRole="button"
                  style={styles.dockBtn}
                >
                  <Icon name="chain" size={13} color={colors.accent.primary} />
                  <Text style={styles.dockBtnText}>Chain</Text>
                </Pressable>
              </ScrollView>
              <Pressable
                onPress={() => setSelectedVerseId(null)}
                accessibilityRole="button"
                accessibilityLabel="Close verse actions"
                style={styles.dockClose}
              >
                <Icon name="close" size={14} color={colors.text.secondary} />
              </Pressable>
            </View>
          ) : (
            chainStop !== null && (
              <Pressable onPress={() => router.push('/chain')} accessibilityRole="button" style={styles.chainBack}>
                <Icon name="back" size={16} color={colors.text.primary} />
                <Text style={styles.chapterButtonText}>{`Truth Chain · ${chainStop.passageReference}`}</Text>
              </Pressable>
            )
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

      <ReadingSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onFocusMode={() => setFocusMode(true)}
      />

      <Modal
        visible={activeFootnote !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveFootnote(null)}
      >
        <View style={styles.noteBackdrop}>
          <View style={[styles.noteSheet, { paddingBottom: insets.bottom + SPACING.xl }]}>
            <View style={styles.noteHeader}>
              <Text style={styles.noteTitle}>{`Note ${activeFootnote?.marker ?? ''}`}</Text>
              <Pressable
                onPress={() => setActiveFootnote(null)}
                accessibilityRole="button"
                accessibilityLabel="Close footnote"
                style={styles.closeChip}
              >
                <Text style={styles.closeChipText}>Done</Text>
              </Pressable>
            </View>
            <Text style={styles.noteText}>{activeFootnote?.bodyText ?? ''}</Text>
          </View>
        </View>
      </Modal>

      {marking !== null && (
        <PersonalMarkSheet
          target={marking}
          text={passageText(marking.startVerseId, marking.endVerseId)}
          onClose={() => setMarking(null)}
        />
      )}

      <CaptureSheet
        visible={captureOpen}
        onClose={() => setCaptureOpen(false)}
        chapter={chapter}
        reference={reference}
      />
    </View>
  );
}

interface ParagraphBlockProps {
  readonly paragraph: VerseParagraph;
  readonly focusMode: boolean;
  readonly signalsStyle: SignalsStyle;
  readonly signalFocus: SignalCategory | null;
  readonly signalMarks: Map<number, { categories: SignalCategory[] }>;
  readonly ownByVerse: Map<number, readonly PersonalSignal[]>;
  readonly symbolsByVerse: Map<number, SymbolTag[]>;
  readonly narratedVerseId: number | null;
  readonly arrivedVerseId: number | null;
  readonly selectedVerseId: number | null;
  readonly wordAlignments: ReadonlyMap<number, readonly VerseWordAlignment[]>;
  readonly activeAlignmentId: number | undefined;
  readonly onRowLayout: (canonicalVerseId: number, top: number) => void;
  readonly onSign: (canonicalVerseId: number) => void;
  readonly onSelectVerse: (canonicalVerseId: number) => void;
  readonly onWord: (alignment: VerseWordAlignment) => void;
  readonly onFootnote: (footnoteId: string) => void;
}

const ParagraphBlock = memo(function ParagraphBlock({
  paragraph,
  focusMode,
  signalsStyle,
  signalFocus,
  signalMarks,
  ownByVerse,
  symbolsByVerse,
  narratedVerseId,
  arrivedVerseId,
  selectedVerseId,
  wordAlignments,
  activeAlignmentId,
  onRowLayout,
  onSign,
  onSelectVerse,
  onWord,
  onFootnote,
}: ParagraphBlockProps) {
  const styles = useStyles();
  const { name: themeName, colors } = useTheme();

  // Up to 2 distinct gutter signs for the paragraph.
  const distinctSigns: SignalCategory[] = [];
  let firstMarkedVerseId: number | null = null;
  let firstOwnMark: PersonalSignal | undefined;
  for (const v of paragraph.verses) {
    const cats = signalMarks.get(v.canonicalVerseId)?.categories ?? [];
    for (const c of cats) {
      if (!distinctSigns.includes(c)) distinctSigns.push(c);
      if (firstMarkedVerseId === null) firstMarkedVerseId = v.canonicalVerseId;
    }
    const own = ownByVerse.get(v.canonicalVerseId);
    if (firstOwnMark === undefined && own?.[0] !== undefined) {
      firstOwnMark = own[0];
      if (firstMarkedVerseId === null) firstMarkedVerseId = v.canonicalVerseId;
    }
  }
  const primaryTargetId = firstMarkedVerseId ?? paragraph.verses[0]?.canonicalVerseId ?? 0;

  return (
    <View
      onLayout={(event) => {
        const y = event.nativeEvent.layout.y;
        for (const v of paragraph.verses) onRowLayout(v.canonicalVerseId, y);
      }}
      style={styles.verseRow}
    >
      {!focusMode && (
        <Pressable
          onPress={() => onSign(primaryTargetId)}
          accessibilityRole="button"
          accessibilityLabel={`Open signs or mark for paragraph starting verse ${paragraph.verses[0]?.verse ?? ''}`}
          hitSlop={8}
          style={styles.signGutter}
        >
          {distinctSigns.slice(0, firstOwnMark === undefined ? 2 : 1).map((cat) => (
            <SignalSign key={cat} category={cat} size={16} />
          ))}
          {firstOwnMark !== undefined && <PersonalSign category={firstOwnMark.category} size={18} />}
        </Pressable>
      )}
      <Text style={[styles.verse, styles.verseText, paragraph.isPoetry && styles.poetryBlock]}>
        {paragraph.verses.map((verse, idx) => {
          const isSelected = selectedVerseId === verse.canonicalVerseId;
          const isNarrated = narratedVerseId === verse.canonicalVerseId;
          const isArrived = arrivedVerseId === verse.canonicalVerseId;
          const dimmed =
            signalFocus !== null && !signalMarks.has(verse.canonicalVerseId);
          const firstSign =
            !focusMode && signalsStyle === 'quiet'
              ? signalMarks.get(verse.canonicalVerseId)?.categories[0]
              : undefined;
          const quietUnderlineColor =
            firstSign !== undefined
              ? colors.signal[firstSign.toLowerCase() as 'promise' | 'command' | 'warning' | 'wisdom']
              : undefined;
          const symbols = symbolsByVerse.get(verse.canonicalVerseId);
          const wash = symbols?.[0];
          const bgTint = isSelected
            ? colors.accent.wash
            : isNarrated
              ? colors.bg.elevated
              : wash !== undefined
                ? inductiveWash(wash, themeName)
                : isArrived
                  ? colors.accent.wash
                  : undefined;

          return (
            <Text key={verse.canonicalVerseId} style={dimmed ? styles.verseDimmed : undefined}>
              {idx > 0 ? (paragraph.isPoetry ? '\n' : ' ') : ''}
              <VerseSpans
                number={
                  <Text
                    style={[styles.verseNumber, bgTint !== undefined && { backgroundColor: bgTint }]}
                    onPress={focusMode ? undefined : () => onSelectVerse(verse.canonicalVerseId)}
                    accessibilityRole={focusMode ? undefined : 'button'}
                    accessibilityLabel={focusMode ? undefined : `Select verse ${verse.verse}`}
                  >
                    {`${verse.verse}\u2009 `}
                  </Text>
                }
                verseId={verse.canonicalVerseId}
                spans={verse.spans}
                onFootnotePress={onFootnote}
                onPlainPress={focusMode ? undefined : () => onSelectVerse(verse.canonicalVerseId)}
                highlightBackgroundColor={bgTint}
                {...(quietUnderlineColor !== undefined ? { signalUnderlineColor: quietUnderlineColor } : {})}
                {...(focusMode
                  ? {}
                  : {
                      alignments: wordAlignments.get(verse.canonicalVerseId),
                      onWordPress: onWord,
                      ...(activeAlignmentId !== undefined ? { activeAlignmentId } : {}),
                    })}
              />
              {symbols !== undefined && symbols.length > 0 && (
                <Text style={styles.verseNumber}>
                  {`  ${symbols.map((sym) => INDUCTIVE_HIGHLIGHTS[sym].badge).join(' ')}`}
                </Text>
              )}
            </Text>
          );
        })}
      </Text>
    </View>
  );
});

interface VerseRowProps {
  readonly signs: readonly SignalCategory[] | undefined;
  readonly own: readonly PersonalSignal[] | undefined;
  readonly labelled: boolean;
  readonly quietUnderline?: boolean;
  readonly dimmed: boolean;
  readonly onSign: (canonicalVerseId: number) => void;
  readonly verse: Verse;
  readonly symbols: readonly SymbolTag[] | undefined;
  readonly narrated: boolean;
  readonly arrived: boolean;
  readonly selected: boolean;
  readonly onRowLayout: (canonicalVerseId: number, top: number) => void;
  readonly focusMode: boolean;
  readonly alignments: readonly VerseWordAlignment[] | undefined;
  readonly activeAlignmentId: number | undefined;
  readonly onSelectVerse: (canonicalVerseId: number) => void;
  readonly onWord: (alignment: VerseWordAlignment) => void;
  readonly onFootnote: (footnoteId: string) => void;
  readonly onCapture: () => void;
}

const VerseRow = memo(function VerseRow({
  signs,
  own,
  labelled,
  quietUnderline = false,
  dimmed,
  onSign,
  verse,
  symbols,
  narrated,
  arrived,
  selected,
  onRowLayout,
  focusMode,
  alignments,
  activeAlignmentId,
  onSelectVerse,
  onWord,
  onFootnote,
  onCapture,
}: VerseRowProps) {
  const styles = useStyles();
  const { name: themeName, colors, dark } = useTheme();
  const wash = symbols?.[0];
  const firstSign = signs?.[0];
  const signalHex =
    firstSign !== undefined
      ? colors.signal[firstSign.toLowerCase() as 'promise' | 'command' | 'warning' | 'wisdom']
      : undefined;
  const signWash =
    labelled && signalHex !== undefined ? withAlpha(signalHex, dark ? 0.14 : 0.09) : undefined;

  if (labelled && firstSign !== undefined && signalHex !== undefined && !focusMode) {
    return (
      <View
        onLayout={(event) => onRowLayout(verse.canonicalVerseId, event.nativeEvent.layout.y)}
        style={[
          styles.editorialCard,
          { backgroundColor: signWash, borderColor: selected ? colors.accent.primary : colors.border.subtle },
          dimmed && styles.verseDimmed,
          arrived && styles.verseArrived,
        ]}
      >
        <Pressable
          onPress={() => onSign(verse.canonicalVerseId)}
          accessibilityRole="button"
          accessibilityLabel={gutterLabel(verse.verse, signs, own)}
          style={styles.editorialCardHeader}
        >
          <View style={styles.editorialEyebrow}>
            <SignalSign category={firstSign} size={15} />
            <Text style={[styles.editorialEyebrowText, { color: signalHex }]}>
              {SIGNAL_LABELS[firstSign].one.toUpperCase()}
            </Text>
          </View>
          <Text style={styles.verseNumber}>{`v.${verse.verse}`}</Text>
        </Pressable>
        <Text
          style={[styles.verse, wash !== undefined && { backgroundColor: inductiveWash(wash, themeName) }]}
          onLongPress={onCapture}
        >
          <VerseSpans
            verseId={verse.canonicalVerseId}
            spans={verse.spans}
            onFootnotePress={onFootnote}
            onPlainPress={() => onSelectVerse(verse.canonicalVerseId)}
            highlightBackgroundColor={selected ? colors.accent.wash : undefined}
            alignments={alignments}
            onWordPress={onWord}
            {...(activeAlignmentId !== undefined ? { activeAlignmentId } : {})}
          />
        </Text>
      </View>
    );
  }

  return (
    <View
      onLayout={(event) => onRowLayout(verse.canonicalVerseId, event.nativeEvent.layout.y)}
      style={[
        styles.verseRow,
        selected && { backgroundColor: colors.accent.wash, borderRadius: 12 },
        dimmed && styles.verseDimmed,
        arrived && styles.verseArrived,
      ]}
    >
      {!focusMode && (
        <Pressable
          onPress={() => onSign(verse.canonicalVerseId)}
          accessibilityRole="button"
          accessibilityLabel={gutterLabel(verse.verse, signs, own)}
          hitSlop={8}
          style={styles.signGutter}
        >
          {signs?.slice(0, own === undefined ? 2 : 1).map((category) => (
            <SignalSign key={category} category={category} size={17} />
          ))}
          {own?.[0] !== undefined && <PersonalSign category={own[0].category} size={19} />}
        </Pressable>
      )}
      <Text
        style={[
          styles.verse,
          styles.verseText,
          wash !== undefined && { backgroundColor: inductiveWash(wash, themeName) },
          narrated && styles.verseNarrated,
        ]}
        onLongPress={focusMode ? undefined : onCapture}
      >
        <VerseSpans
          number={
            <Text
              style={styles.verseNumber}
              onPress={focusMode ? undefined : () => onSelectVerse(verse.canonicalVerseId)}
              accessibilityRole={focusMode ? undefined : 'button'}
              accessibilityLabel={focusMode ? undefined : `Select verse ${verse.verse}`}
            >
              {`${verse.verse}\u2009 `}
            </Text>
          }
          verseId={verse.canonicalVerseId}
          spans={verse.spans}
          onFootnotePress={onFootnote}
          onPlainPress={focusMode ? undefined : () => onSelectVerse(verse.canonicalVerseId)}
          {...(quietUnderline && !focusMode && signalHex !== undefined
            ? { signalUnderlineColor: signalHex }
            : {})}
          {...(focusMode
            ? {}
            : { alignments, onWordPress: onWord, ...(activeAlignmentId !== undefined ? { activeAlignmentId } : {}) })}
        />
        {symbols !== undefined && symbols.length > 0 && (
          <Text
            style={styles.verseNumber}
            accessibilityLabel={symbols.map((sym) => INDUCTIVE_HIGHLIGHTS[sym].meaning).join(', ')}
          >
            {`  ${symbols.map((sym) => INDUCTIVE_HIGHLIGHTS[sym].badge).join(' ')}`}
          </Text>
        )}
      </Text>
    </View>
  );
});

function gutterLabel(
  verse: number,
  signs: readonly SignalCategory[] | undefined,
  own: readonly PersonalSignal[] | undefined,
): string {
  const names = [
    ...(signs ?? []).map((s) => SIGNAL_LABELS[s].one),
    ...(own ?? []).map((mark) => `your mark ${personalMarkName(mark)}`),
  ];
  return names.length === 0 ? `Mark verse ${verse}` : `${names.join(' and ')}, verse ${verse}. Open`;
}

function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  progressTrack: { height: 2.5, width: '100%', backgroundColor: c.border.subtle },
  progressFill: { height: '100%', backgroundColor: c.accent.primary },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconButton: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: MIN_TOUCH_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  subtleTrigger: { opacity: 0.42 },
  activeDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.accent.primary,
  },
  restoreBarBtn: {
    position: 'absolute',
    right: SPACING.lg,
    zIndex: 15,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
    opacity: 0.85,
  },
  restoreBarText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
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
    fontFamily: t.fonts.scripture.medium,
    fontSize: FONT_SIZES.chapterNumeral - 6,
    lineHeight: (FONT_SIZES.chapterNumeral - 6) * 1.1,
    color: c.accent.rubric,
  },
  paragraphList: { gap: SPACING.md + 2 },
  poetryBlock: { paddingLeft: SPACING.md, marginVertical: SPACING.xxs },
  verse: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: t.scriptureSize,
    lineHeight: t.scriptureLineHeight,
    color: c.text.primary,
  },
  verseNarrated: { backgroundColor: c.bg.elevated },
  verseRow: { flexDirection: 'row', alignItems: 'flex-start', marginLeft: -(SPACING.lg + 4) },
  editorialCard: {
    gap: SPACING.xs,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  editorialCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  editorialEyebrow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  editorialEyebrowText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 1 },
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
  colophon: {
    marginTop: SPACING.xl,
    paddingTop: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: c.border.subtle,
    gap: SPACING.md,
    alignItems: 'center',
  },
  colophonLabel: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.2,
    color: c.text.secondary,
  },
  colophonSummary: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  colophonPrayBtn: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.wash,
  },
  colophonPrayText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, color: c.accent.onWash },
  chapterNav: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm },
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
  audioOverlay: {
    position: 'absolute',
    inset: 0,
    zIndex: 18,
    backgroundColor: 'transparent',
  },
  audioPopoverWrap: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    zIndex: 20,
  },
  verseDock: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xxs,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.strong,
    backgroundColor: c.bg.surface,
    shadowColor: c.shadow,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  dockVerseTag: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    color: c.accent.primary,
  },
  dockActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingVertical: SPACING.xxs,
  },
  dockBtn: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  dockBtnText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.primary },
  dockClose: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floating: { position: 'absolute', left: SPACING.md, right: SPACING.md, justifyContent: 'flex-end' },
  skeletonWrap: { gap: SPACING.md, marginTop: SPACING.md },
  muted: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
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
  closeChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  closeChipText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  noteText: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd, lineHeight: FONT_SIZES.uiMd * 1.6, color: c.text.primary },
}));
