// FR-101 structured reader (desktop) — redesigned with:
// - 2px reading progress thread across the chapter
// - Whisper-quiet header Ambience/Listen trigger + on-demand Audio popover
// - Paragraph Flow vs. Verse-by-Verse typesetting & Editorial Signal Cards
// - Inline Split Compare (aligned side-by-side column right inside Reader)
// - Contextual Quick Verse Action Bar + Chapter-End Colophon + 6-Point States
// Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react';

import { useReducedMotion } from 'framer-motion';

import {
  alignChapterVerses,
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
  type AlignedVerseRow,
  type Footnote,
  type PassageListKind,
  type PersonalSignal,
  type PrayerSignal,
  type SignalCategory,
  type SymbolTag,
  type TranslationSummary,
  type Verse,
  type VerseWordAlignment,
} from '@breath-and-word/core';
import { INDUCTIVE_HIGHLIGHTS, SCRIPTURE_METRICS, inductiveCssVariable } from '@breath-and-word/tokens';

import { AudioMiniPlayer } from './AudioMiniPlayer';
import { CapturePanel } from './CapturePanel';
import { useCoreRuntime } from './CoreRuntime';
import { PassagePopover } from './PassagePopover';
import { Icon } from './shell/Icon';
import { markTarget, PersonalMarkCard, PersonalMarkDialog, PersonalMarkList, PersonalSign, type MarkTarget } from './study/PersonalMarks';
import { QuickLook } from './study/QuickLook';
import { SignalCard } from './study/SignalCard';
import { SIGNAL_LABELS, SignalSign, signalColor } from './study/SignalSign';
import { StudyPanel, StudyRail, type StudyTab, type WordFocus } from './study/StudyPanel';
import { TruthChainPanel } from './study/TruthChainPanel';
import { useCurrentUserId } from './study/useCurrentUserId';
import { ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore, useCoreStoreSelector } from './useCoreStore';
import { VerseSpans } from './VerseSpans';

const FIRST_BOOK = 43;
const FIRST_CHAPTER = 1;
const PREFERRED_PACK = 'core_bsb';
const MEASURE = `${SCRIPTURE_METRICS.optimalMeasureCh.max}ch`;

const BUTTON =
  'rounded-pill bg-elevated px-lg py-sm font-ui text-uiSm text-ink-primary transition hover:bg-sunken disabled:opacity-40';
const ROUND_BUTTON =
  'flex h-10 w-10 items-center justify-center rounded-pill text-ink-secondary transition hover:bg-sunken hover:text-ink-primary disabled:opacity-30';

export interface ReaderViewProps {
  readonly focusMode?: boolean;
  readonly onExitFocus?: () => void;
  readonly onPray?: (request: PrayRequest) => void;
  readonly onBrowse?: (list: PassageListKind | null) => void;
  readonly onOpenLibrary?: () => void;
}

export interface PrayRequest {
  readonly reference: string;
  readonly text: string;
  readonly signal?: PrayerSignal;
}

export function ReaderView({ focusMode = false, onExitFocus, onPray, onBrowse, onOpenLibrary }: ReaderViewProps = {}) {
  const { stores, repositories } = useCoreRuntime();
  const { location, chapter, status, error, books, translations, focusVerseId } = useCoreStore(stores.reader);
  const prefs = useCoreStoreSelector(stores.appearance, (state) => state.prefs);

  const [translationsReady, setTranslationsReady] = useState(false);
  const [activeAlignment, setActiveAlignment] = useState<VerseWordAlignment | null>(null);
  const [studyTab, setStudyTab] = useState<StudyTab>('words');
  const [activeFootnote, setActiveFootnote] = useState<Footnote | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [passageOpen, setPassageOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [selectedVerseId, setSelectedVerseId] = useState<number | null>(null);
  const [wordFocus, setWordFocus] = useState<WordFocus | null>(null);
  const [pendingVerseId, setPendingVerseId] = useState<number | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollTopRef = useRef(0);

  // Inline Split Compare state (isolated from the Compare tab store).
  const [splitCompare, setSplitCompare] = useState(false);
  const [secondaryTrKey, setSecondaryTrKey] = useState<string>('');
  const [splitRows, setSplitRows] = useState<readonly AlignedVerseRow[]>([]);
  const [splitLoading, setSplitLoading] = useState(false);

  const userId = useCurrentUserId();
  const { highlights, wordAlignments } = useCoreStore(stores.study);
  const { activeVerseId: audioVerseId, isPlaying, ambientTrack } = useCoreStore(stores.audio);
  const reduceMotion = useReducedMotion() === true;

  useEffect(() => {
    let live = true;
    void stores.reader
      .getState()
      .loadTranslations()
      .finally(() => {
        if (live) setTranslationsReady(true);
      });
    return () => {
      live = false;
    };
  }, [stores]);

  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !translationsReady) return;
    opened.current = true;
    if (stores.reader.getState().location !== null) return;
    const last = prefs.lastPassage;
    const installed = (packId: string, code: string) =>
      translations.some((t) => t.packId === packId && t.translationCode === code);
    const fallback = translations.find((t) => t.packId === PREFERRED_PACK) ?? translations[0];
    const target =
      last !== null && installed(last.packId, last.translationCode)
        ? last
        : fallback !== undefined
          ? { packId: fallback.packId, translationCode: fallback.translationCode, bookNumber: FIRST_BOOK, chapter: FIRST_CHAPTER }
          : null;
    if (target === null) return;
    void stores.reader.getState().openChapter(target);
    void stores.reader.getState().loadBooks(target.packId, target.translationCode);
  }, [stores, translationsReady, translations, prefs.lastPassage]);

  const locationKey =
    location === null ? null : `${location.packId}|${location.translationCode}|${location.bookNumber}|${location.chapter}`;
  useEffect(() => {
    if (status !== 'ready' || location === null) return;
    const last = stores.appearance.getState().prefs.lastPassage;
    const lastKey = last === null ? null : `${last.packId}|${last.translationCode}|${last.bookNumber}|${last.chapter}`;
    if (lastKey !== locationKey) void stores.appearance.getState().update({ lastPassage: location });
  }, [stores, status, locationKey, location]);

  const packId = location?.packId ?? PREFERRED_PACK;
  const translationCode = location?.translationCode ?? '';
  const bookNumber = location?.bookNumber ?? FIRST_BOOK;
  const chapterNumber = location?.chapter ?? FIRST_CHAPTER;
  const studyOpen = prefs.studyPanelOpen;
  const noBibleInstalled = translationsReady && translations.length === 0;
  const chapterCount = books.find((book) => book.bookNumber === bookNumber)?.chapterCount;
  const reference = `${bookName(bookNumber)} ${chapterNumber}`;

  const alternateTranslations = useMemo(
    () => translations.filter((t) => !(t.packId === packId && t.translationCode === translationCode)),
    [translations, packId, translationCode],
  );

  const secondaryTranslation = useMemo<TranslationSummary | null>(() => {
    if (alternateTranslations.length === 0) return null;
    const matched = alternateTranslations.find((t) => `${t.packId}:${t.translationCode}` === secondaryTrKey);
    return matched ?? alternateTranslations[0] ?? null;
  }, [alternateTranslations, secondaryTrKey]);

  useEffect(() => {
    if (!splitCompare || chapter === null || secondaryTranslation === null) {
      setSplitRows([]);
      return;
    }
    let alive = true;
    setSplitLoading(true);
    void repositories.reader
      .getChapter(secondaryTranslation.packId, secondaryTranslation.translationCode, bookNumber, chapterNumber)
      .then((sec) => {
        if (!alive) return;
        setSplitRows(alignChapterVerses([chapter, sec]));
      })
      .catch(() => {
        if (alive) setSplitRows([]);
      })
      .finally(() => {
        if (alive) setSplitLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [splitCompare, chapter, secondaryTranslation, repositories.reader, bookNumber, chapterNumber]);

  const openChapter = useCallback(
    (nextBook: number, nextChapter: number) => {
      if (nextChapter < 1) return;
      setActiveAlignment(null);
      setSelectedVerseId(null);
      setScrollProgress(0);
      void stores.reader.getState().openChapter({ packId, translationCode, bookNumber: nextBook, chapter: nextChapter });
    },
    [stores, packId, translationCode],
  );

  const atFirstChapter = chapterNumber <= 1;
  const atLastChapter = chapterCount !== undefined && chapterNumber >= chapterCount;

  useEffect(() => {
    if (focusMode) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPassageOpen(true);
      } else if (event.key === 'Escape' && audioOpen) {
        setAudioOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, audioOpen]);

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
  const openTranslation = location?.translationCode;
  useEffect(() => {
    if (userId === null || firstVerseId === undefined || lastVerseId === undefined) return;
    void stores.study.getState().loadRangeStudy(userId, firstVerseId, lastVerseId, openTranslation);
  }, [stores, userId, firstVerseId, lastVerseId, openTranslation]);

  const openPack = location?.packId;
  useEffect(() => {
    if (openPack === undefined || openTranslation === undefined) return;
    if (firstVerseId === undefined || lastVerseId === undefined) return;
    void stores.study.getState().loadRangeAlignments(openPack, openTranslation, firstVerseId, lastVerseId);
  }, [stores, openPack, openTranslation, firstVerseId, lastVerseId]);

  const openWord = useCallback(
    (alignment: VerseWordAlignment) => {
      const verseAlignments = wordAlignments.get(alignment.canonicalVerseId) ?? [];
      setActiveAlignment(alignment);
      setSelectedVerseId(alignment.canonicalVerseId);
      setWordFocus({
        alignmentId: alignment.id,
        ...(alignment.strongsId !== undefined ? { strongsId: alignment.strongsId } : {}),
        ...(alignment.interlinearWordPos !== undefined ? { wordPosition: alignment.interlinearWordPos } : {}),
        rank: strongsOccurrenceRank(verseAlignments, alignment),
      });
    },
    [wordAlignments],
  );

  const chapterSignals = useCoreStoreSelector(stores.signals, (state) => state.signals);
  const signalCards = useCoreStoreSelector(stores.signals, (state) => state.cards);
  const signalVerseId = useCoreStoreSelector(stores.signals, (state) => state.cardVerseId);
  const [signalFocus, setSignalFocus] = useState<SignalCategory | null>(null);
  const ownMarks = useCoreStoreSelector(stores.personalSignals, (state) => state.marks);
  const [ownVerseId, setOwnVerseId] = useState<number | null>(null);
  const [marking, setMarking] = useState<MarkTarget | null>(null);
  const chainOpen = useCoreStoreSelector(stores.truthChain, (state) => state.trail.length > 0);
  const closeMarking = useCallback(() => setMarking(null), []);
  useEffect(() => {
    void stores.personalSignals.getState().load();
  }, [stores]);
  useEffect(() => {
    if (status !== 'ready' || location === null) return;
    setSignalFocus(null);
    setOwnVerseId(null);
    setSelectedVerseId(null);
    setScrollProgress(0);
    stores.signals.getState().closeCards();
    void stores.signals.getState().loadChapter(location.bookNumber, location.chapter);
  }, [stores, status, locationKey, location]);

  const verseIds = useMemo(() => (chapter?.verses ?? []).map((v) => v.canonicalVerseId), [chapter]);
  const signalMarks = useMemo(
    () =>
      computeVerseMarks(
        chapterSignals,
        verseIds,
        signalFocus !== null ? 'labelled' : prefs.signalsStyle,
        signalFocus ?? undefined,
      ),
    [chapterSignals, verseIds, prefs.signalsStyle, signalFocus],
  );
  const ownByVerse = useMemo(() => personalMarksByVerse(ownMarks, verseIds), [ownMarks, verseIds]);
  const openOwnMarks = ownVerseId === null ? undefined : ownByVerse.get(ownVerseId);
  const editMark = (mark: PersonalSignal) => setMarking({ startVerseId: mark.startVerseId, endVerseId: mark.endVerseId, mark });
  const openChain = (startVerseId: number, endVerseId: number) => {
    stores.signals.getState().closeCards();
    setOwnVerseId(null);
    void stores.truthChain.getState().open({ startVerseId, endVerseId }, { packId, translationCode });
  };

  const openMargin = (verseId: number) => {
    stores.truthChain.getState().close();
    setActiveAlignment(null);
    setOwnVerseId(null);
    if (signalMarks.has(verseId)) {
      void stores.signals.getState().openCards(verseId, translationCode);
      return;
    }
    stores.signals.getState().closeCards();
    if (ownByVerse.has(verseId)) setOwnVerseId(verseId);
    else setMarking(markTarget(verseId));
  };

  const bookList = useCoreStoreSelector(stores.passages, (state) =>
    state.bookNumber === bookNumber ? state.bookCounts : null,
  );
  const openBook = location?.bookNumber;
  useEffect(() => {
    if (openBook !== undefined) void stores.passages.getState().loadOverview(openBook);
  }, [stores, openBook]);

  const signalCounts = useMemo(() => countSignalVerses(chapterSignals, verseIds), [chapterSignals, verseIds]);
  const showSignalPills =
    prefs.signalsStyle !== 'off' && SIGNAL_CATEGORY_ORDER.some((c) => signalCounts[c] > 0);
  const cardMode = signalFocus !== null || prefs.signalsStyle === 'labelled';

  const signalSummaryLine = useMemo(() => {
    const parts: string[] = [];
    for (const cat of SIGNAL_CATEGORY_ORDER) {
      const count = signalCounts[cat];
      if (count > 0) parts.push(`${count} ${count === 1 ? SIGNAL_LABELS[cat].one : SIGNAL_LABELS[cat].many}`);
    }
    return parts.join(' · ');
  }, [signalCounts]);

  const passageText = useCallback(
    (startVerseId: number, endVerseId: number) =>
      (chapter?.verses ?? [])
        .filter((v) => v.canonicalVerseId >= startVerseId && v.canonicalVerseId <= endVerseId)
        .map((v) => v.plainText)
        .join(' '),
    [chapter],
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

  const openVerse = useCallback(
    (canonicalVerseId: number) => {
      const { book, chapter: target } = fromCanonicalVerseId(canonicalVerseId);
      setSelectedVerseId(canonicalVerseId);
      setPendingVerseId(canonicalVerseId);
      if (book !== bookNumber || target !== chapterNumber) openChapter(book, target);
    },
    [bookNumber, chapterNumber, openChapter],
  );

  useEffect(() => {
    if (focusVerseId === null) return;
    setSelectedVerseId(focusVerseId);
    setPendingVerseId(focusVerseId);
    stores.reader.getState().clearFocusVerse();
  }, [stores, focusVerseId]);

  const followVerseId = pendingVerseId ?? (isPlaying ? audioVerseId : null);
  useEffect(() => {
    if (followVerseId === null || chapter === null) return;
    const element = document.getElementById(`verse-${followVerseId}`);
    if (element === null) return;
    element.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    if (pendingVerseId !== null) setPendingVerseId(null);
  }, [followVerseId, chapter, reduceMotion, pendingVerseId]);

  useEffect(() => {
    if (!prefs.immersiveScroll || focusMode || audioOpen || passageOpen) {
      setHeaderHidden(false);
    }
  }, [prefs.immersiveScroll, focusMode, audioOpen, passageOpen]);

  useEffect(() => {
    setHeaderHidden(false);
    lastScrollTopRef.current = 0;
  }, [bookNumber, chapterNumber]);

  const handleScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const target = event.currentTarget;
      const maxScroll = Math.max(1, target.scrollHeight - target.clientHeight);
      setScrollProgress(Math.max(0, Math.min(1, target.scrollTop / maxScroll)));

      if (prefs.immersiveScroll && !focusMode && !audioOpen && !passageOpen) {
        const y = target.scrollTop;
        const dy = y - lastScrollTopRef.current;
        if (y > 56 && dy > 8) {
          setHeaderHidden(true);
        } else if (dy < -10 || y < 24) {
          setHeaderHidden(false);
        }
        lastScrollTopRef.current = y;
      }
    },
    [prefs.immersiveScroll, focusMode, audioOpen, passageOpen],
  );

  const paragraphs = useMemo(
    () => (chapter !== null ? groupVersesIntoParagraphs(chapter.verses) : []),
    [chapter],
  );

  const selectedVerseObj = useMemo(
    () => (selectedVerseId === null ? null : (chapter?.verses.find((v) => v.canonicalVerseId === selectedVerseId) ?? null)),
    [chapter, selectedVerseId],
  );

  const prayThisChapter = useCallback(() => {
    if (chapter === null || chapter.verses.length === 0 || onPray === undefined) return;
    const firstProm = chapterSignals.find((s) => s.category === 'PROMISE');
    const startId = firstProm?.startVerseId ?? chapter.verses[0]!.canonicalVerseId;
    const endId = firstProm?.endVerseId ?? chapter.verses[Math.min(2, chapter.verses.length - 1)]!.canonicalVerseId;
    onPray({
      reference: formatCanonicalRange(startId, endId),
      text: passageText(startId, endId),
    });
  }, [chapter, chapterSignals, onPray, passageText]);

  const renderGutterButton = (verseId: number, verseNum: number, signs: readonly SignalCategory[] | undefined, own: readonly PersonalSignal[] | undefined) => {
    const marginNames = [
      ...(signs ?? []).map((s) => SIGNAL_LABELS[s].one),
      ...(own ?? []).map((mark) => `your mark ${personalMarkName(mark)}`),
    ];
    return (
      <button
        type="button"
        onClick={() => openMargin(verseId)}
        className={`absolute -left-8 top-[0.35em] flex flex-col items-center gap-[2px] rounded-sm p-[2px] hover:bg-sunken ${
          marginNames.length === 0 ? 'opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100' : ''
        }`}
        aria-label={marginNames.length === 0 ? `Mark verse ${verseNum}` : `${marginNames.join(' and ')}, verse ${verseNum}. Open`}
        title={marginNames.length === 0 ? 'Mark this verse' : undefined}
      >
        {signs?.slice(0, own === undefined ? 2 : 1).map((category) => (
          <SignalSign key={category} category={category} size={17} />
        ))}
        {own?.[0] !== undefined && <PersonalSign category={own[0].category} size={19} />}
        {marginNames.length === 0 && (
          <span
            aria-hidden="true"
            className="flex h-[19px] w-[19px] items-center justify-center rounded-pill border border-ink-secondary font-ui text-[14px] leading-none text-ink-secondary"
          >
            +
          </span>
        )}
      </button>
    );
  };

  const renderVerseContent = (verse: Verse) => {
    const isSelected = selectedVerseId === verse.canonicalVerseId;
    const symbols = symbolsByVerse.get(verse.canonicalVerseId) ?? [];
    const firstSign =
      !focusMode && prefs.signalsStyle === 'quiet'
        ? signalMarks.get(verse.canonicalVerseId)?.categories[0]
        : undefined;
    return (
      <>
        <VerseSpans
          number={
            focusMode ? (
              <sup className="mr-xs font-ui text-uiXs text-ink-verse">{verse.verse}</sup>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setWordFocus(null);
                  setSelectedVerseId(isSelected ? null : verse.canonicalVerseId);
                }}
                className="mr-xs align-super font-ui text-uiXs font-semibold text-ink-verse hover:text-accent"
                aria-label={`Select ${formatCanonicalRange(verse.canonicalVerseId, verse.canonicalVerseId)}`}
                aria-pressed={isSelected}
              >
                {verse.verse}
              </button>
            )
          }
          verseId={verse.canonicalVerseId}
          spans={verse.spans}
          onFootnotePress={openFootnote}
          {...(firstSign !== undefined
            ? {
                signalUnderline: {
                  color: signalColor(firstSign),
                  style: firstSign === 'PROMISE' ? 'solid' : 'dotted',
                },
              }
            : {})}
          {...(focusMode
            ? {}
            : {
                alignments: wordAlignments.get(verse.canonicalVerseId),
                onWordPress: openWord,
                wordsFocusable: isSelected,
                ...(isSelected && wordFocus !== null ? { activeAlignmentId: wordFocus.alignmentId } : {}),
              })}
        />
        {!focusMode && !studyOpen && activeAlignment !== null && activeAlignment.canonicalVerseId === verse.canonicalVerseId && (
          <QuickLook
            alignment={activeAlignment}
            englishWord={verse.spans[activeAlignment.spanIndex]?.text.slice(activeAlignment.charStart, activeAlignment.charEnd) ?? ''}
            packId={packId}
            translationCode={translationCode}
            onOpenPanel={() => {
              setStudyTab('words');
              void stores.appearance.getState().update({ studyPanelOpen: true });
            }}
            onClose={() => {
              setActiveAlignment(null);
              setWordFocus(null);
            }}
          />
        )}
        {symbols.map((symbol) => (
          <span
            key={symbol}
            className="ml-xxs font-ui text-uiXs text-ink-secondary"
            title={INDUCTIVE_HIGHLIGHTS[symbol].meaning}
            aria-label={INDUCTIVE_HIGHLIGHTS[symbol].meaning}
          >
            {INDUCTIVE_HIGHLIGHTS[symbol].badge}
          </span>
        ))}
      </>
    );
  };

  const renderVerseByVerse = (verses: readonly Verse[]) =>
    verses.map((verse) => {
      const symbols = symbolsByVerse.get(verse.canonicalVerseId) ?? [];
      const wash = symbols[0];
      const isSelected = selectedVerseId === verse.canonicalVerseId;
      const isNarrated = audioVerseId === verse.canonicalVerseId;
      const signs = focusMode ? undefined : signalMarks.get(verse.canonicalVerseId)?.categories;
      const firstSign = signs?.[0];
      const own = focusMode ? undefined : ownByVerse.get(verse.canonicalVerseId);
      const dimmed = !focusMode && signalFocus !== null && signs === undefined;
      const signWash =
        cardMode && firstSign !== undefined
          ? `color-mix(in srgb, ${signalColor(firstSign)} 11%, transparent)`
          : undefined;

      if (cardMode && firstSign !== undefined && !focusMode) {
        return (
          <div
            key={verse.canonicalVerseId}
            id={`verse-${verse.canonicalVerseId}`}
            className={`group relative mb-sm rounded-lg border px-md py-sm transition ${
              isSelected ? 'border-accent' : 'border-hairline'
            } ${dimmed ? 'opacity-40' : ''}`}
            style={{ backgroundColor: signWash }}
          >
            {renderGutterButton(verse.canonicalVerseId, verse.verse, signs, own)}
            <div className="mb-xxs flex items-center justify-between gap-sm">
              <span
                className="inline-flex items-center gap-xs font-ui text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: signalColor(firstSign) }}
              >
                <SignalSign category={firstSign} size={14} />
                <span>{SIGNAL_LABELS[firstSign].one}</span>
              </span>
              <span className="font-ui text-uiXs font-semibold text-ink-verse">{`v.${verse.verse}`}</span>
            </div>
            <p className="m-0">{renderVerseContent(verse)}</p>
          </div>
        );
      }

      return (
        <p
          key={verse.canonicalVerseId}
          id={`verse-${verse.canonicalVerseId}`}
          className={`group relative mb-sm rounded-sm transition-opacity ${
            isSelected ? 'outline outline-1 outline-accent' : ''
          } ${isNarrated ? 'border-l-2 border-accent pl-xs' : ''} ${dimmed ? 'opacity-40' : ''}`}
          style={
            wash !== undefined
              ? { backgroundColor: `var(${inductiveCssVariable(wash)})` }
              : isSelected
                ? { backgroundColor: 'color-mix(in srgb, var(--bw-accent-wash) 40%, transparent)' }
                : undefined
          }
          aria-current={isNarrated ? 'true' : undefined}
        >
          {!focusMode && renderGutterButton(verse.canonicalVerseId, verse.verse, signs, own)}
          {renderVerseContent(verse)}
        </p>
      );
    });

  const renderParagraphFlow = () =>
    paragraphs.map((paragraph, idx) => {
      const distinctSigns: SignalCategory[] = [];
      let primaryId = paragraph.verses[0]?.canonicalVerseId ?? 0;
      let primaryOwn: PersonalSignal | undefined;
      for (const v of paragraph.verses) {
        const s = focusMode ? undefined : signalMarks.get(v.canonicalVerseId)?.categories;
        if (s !== undefined) {
          for (const cat of s) {
            if (!distinctSigns.includes(cat)) distinctSigns.push(cat);
          }
          if (primaryId === paragraph.verses[0]?.canonicalVerseId) primaryId = v.canonicalVerseId;
        }
        const o = focusMode ? undefined : ownByVerse.get(v.canonicalVerseId);
        if (primaryOwn === undefined && o?.[0] !== undefined) primaryOwn = o[0];
      }

      return (
        <div key={`para-${idx}`} className="group relative mb-md">
          {!focusMode &&
            renderGutterButton(
              primaryId,
              paragraph.verses[0]?.verse ?? 1,
              distinctSigns,
              primaryOwn === undefined ? undefined : [primaryOwn],
            )}
          <p className={`m-0 ${paragraph.isPoetry ? 'my-md pl-md' : ''}`}>
            {paragraph.verses.map((verse, vIdx) => {
              const isSelected = selectedVerseId === verse.canonicalVerseId;
              const isNarrated = audioVerseId === verse.canonicalVerseId;
              const dimmed =
                !focusMode && signalFocus !== null && !signalMarks.has(verse.canonicalVerseId);
              const symbols = symbolsByVerse.get(verse.canonicalVerseId);
              const wash = symbols?.[0];
              return (
                <span
                  key={verse.canonicalVerseId}
                  id={`verse-${verse.canonicalVerseId}`}
                  className={`rounded-sm transition-opacity ${
                    isSelected ? 'outline outline-1 outline-accent' : ''
                  } ${isNarrated ? 'border-b-2 border-accent' : ''} ${dimmed ? 'opacity-40' : ''}`}
                  style={
                    isSelected
                      ? { backgroundColor: 'var(--bw-accent-wash)', color: 'var(--bw-accent-on-wash)' }
                      : wash !== undefined
                        ? { backgroundColor: `var(${inductiveCssVariable(wash)})` }
                        : undefined
                  }
                  aria-current={isNarrated ? 'true' : undefined}
                >
                  {vIdx > 0 ? (paragraph.isPoetry ? <br /> : ' ') : null}
                  {renderVerseContent(verse)}
                </span>
              );
            })}
          </p>
        </div>
      );
    });

  const scripture =
    chapter !== null ? (
      <article
        className="mx-auto pl-8 font-scripture text-ink-primary"
        style={{
          maxWidth: splitCompare ? '860px' : MEASURE,
          lineHeight: 1.75,
          fontSize: 'calc(var(--bw-font-size-scriptureDefault) + 1px)',
        }}
      >
        <header className="mb-lg mt-md flex flex-col gap-xxs">
          <span className="font-ui text-uiXs font-medium uppercase tracking-[0.18em] text-ink-secondary">
            {bookName(bookNumber)}
          </span>
          <span
            className="font-display text-[72px] font-semibold leading-none text-accent-rubric [font-variant-numeric:lining-nums]"
            aria-label={`Chapter ${chapterNumber}`}
          >
            {chapterNumber}
          </span>
        </header>

        {!focusMode && showSignalPills && !splitCompare && (
          <div className="mb-md flex flex-wrap gap-xs font-ui" role="tablist" aria-label="Signals in this chapter">
            <button
              type="button"
              role="tab"
              aria-selected={signalFocus === null}
              onClick={() => setSignalFocus(null)}
              className={`rounded-pill border px-md py-xxs text-uiXs font-semibold transition ${
                signalFocus === null
                  ? 'border-ink-secondary bg-elevated text-ink-primary'
                  : 'border-hairline-strong text-ink-secondary hover:text-ink-primary'
              }`}
            >
              All
            </button>
            {SIGNAL_CATEGORY_ORDER.filter((category) => signalCounts[category] > 0).map((category) => {
              const active = signalFocus === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`${SIGNAL_LABELS[category].many}, ${signalCounts[category]} verses`}
                  title={SIGNAL_LABELS[category].many}
                  onClick={() => setSignalFocus(active ? null : category)}
                  className={`flex items-center gap-xxs rounded-pill border px-md py-xxs text-uiXs font-semibold transition ${
                    active
                      ? 'border-ink-secondary bg-elevated text-ink-primary'
                      : 'border-hairline-strong text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <SignalSign category={category} size={15} />
                  {signalCounts[category]}
                </button>
              );
            })}
            {onBrowse !== undefined && (
              <button
                type="button"
                onClick={() => onBrowse(signalFocus === null ? null : { kind: 'book', bookNumber, category: signalFocus })}
                className="rounded-pill px-sm py-xxs text-uiXs font-semibold text-accent transition hover:underline"
              >
                {signalFocus === null || bookList === null
                  ? 'Collections'
                  : `${SIGNAL_LABELS[signalFocus].many} in ${bookName(bookNumber)} · ${bookList[signalFocus]}`}
              </button>
            )}
          </div>
        )}

        {splitCompare && secondaryTranslation !== null ? (
          <div className="flex flex-col gap-sm">
            <div className="sticky top-0 z-10 grid grid-cols-2 gap-lg border-b border-hairline bg-canvas pb-sm pt-xs font-ui text-uiXs font-semibold uppercase tracking-wider text-accent">
              <span>{translationCode}</span>
              <select
                aria-label="Second comparison translation"
                value={`${secondaryTranslation.packId}:${secondaryTranslation.translationCode}`}
                onChange={(e) => setSecondaryTrKey(e.target.value)}
                className="justify-self-start rounded-pill border border-hairline bg-elevated px-sm py-xxs font-ui text-uiXs font-semibold text-ink-primary outline-none focus:border-accent"
              >
                {alternateTranslations.map((t) => (
                  <option key={`${t.packId}:${t.translationCode}`} value={`${t.packId}:${t.translationCode}`}>
                    {t.translationCode}
                  </option>
                ))}
              </select>
            </div>
            {splitLoading ? (
              <SkeletonCard lines={4} />
            ) : (
              splitRows.map((row) => {
                const isSelected = selectedVerseId === row.canonicalVerseId;
                return (
                  <div
                    key={row.canonicalVerseId}
                    id={`verse-${row.canonicalVerseId}`}
                    className={`grid grid-cols-2 gap-lg border-b border-hairline py-sm ${
                      isSelected ? 'rounded-md px-xs' : ''
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: 'color-mix(in srgb, var(--bw-accent-wash) 30%, transparent)' }
                        : undefined
                    }
                  >
                    <p className="m-0">
                      {row.cells[0] !== undefined ? (
                        <VerseSpans
                          number={
                            <button
                              type="button"
                              onClick={() => setSelectedVerseId(isSelected ? null : row.canonicalVerseId)}
                              className="mr-xs align-super font-ui text-uiXs font-semibold text-ink-verse hover:text-accent"
                            >
                              {row.verse}
                            </button>
                          }
                          verseId={row.canonicalVerseId}
                          spans={row.cells[0].spans}
                          onFootnotePress={openFootnote}
                        />
                      ) : (
                        <span className="font-ui text-uiXs text-ink-secondary">{`${row.verse} —`}</span>
                      )}
                    </p>
                    <p className="m-0">
                      {row.cells[1] !== undefined ? (
                        <VerseSpans
                          number={<span className="mr-xs align-super font-ui text-uiXs text-ink-verse">{row.verse}</span>}
                          verseId={row.canonicalVerseId}
                          spans={row.cells[1].spans}
                        />
                      ) : (
                        <span className="font-ui text-uiXs text-ink-secondary">{`${row.verse} —`}</span>
                      )}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        ) : prefs.readerLayout === 'paragraph' && !cardMode ? (
          renderParagraphFlow()
        ) : (
          renderVerseByVerse(chapter.verses)
        )}

        {!focusMode && (
          <footer className="mt-xxl flex flex-col items-center gap-md border-t border-hairline pt-xl text-center">
            <span className="font-ui text-uiXs font-semibold uppercase tracking-[0.14em] text-ink-secondary">
              {`End of ${reference}`}
            </span>
            {signalSummaryLine !== '' && (
              <p className="font-ui text-uiXs text-ink-secondary">{signalSummaryLine}</p>
            )}
            {onPray !== undefined && (
              <button
                type="button"
                onClick={prayThisChapter}
                className="inline-flex items-center gap-xs rounded-pill bg-accent-wash px-lg py-xs font-ui text-uiXs font-semibold text-accent-on-wash transition hover:opacity-90"
              >
                <Icon name="pray" size={14} />
                <span>Pause &amp; pray this chapter</span>
              </button>
            )}
            <div className="flex w-full items-center justify-between pt-xs">
              <button
                type="button"
                disabled={atFirstChapter}
                onClick={() => openChapter(bookNumber, chapterNumber - 1)}
                className="inline-flex items-center gap-xs rounded-pill border border-hairline bg-elevated px-lg py-sm font-ui text-uiSm text-ink-primary transition hover:border-accent disabled:opacity-30"
              >
                <Icon name="back" size={15} />
                <span>{`${bookName(bookNumber)} ${chapterNumber - 1}`}</span>
              </button>
              <button
                type="button"
                disabled={atLastChapter}
                onClick={() => openChapter(bookNumber, chapterNumber + 1)}
                className="inline-flex items-center gap-xs rounded-pill bg-accent px-lg py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90 disabled:opacity-30"
              >
                <span>{`${bookName(bookNumber)} ${chapterNumber + 1}`}</span>
                <Icon name="next" size={15} />
              </button>
            </div>
          </footer>
        )}
      </article>
    ) : null;

  const footnoteSheet =
    activeFootnote !== null ? (
      <div
        className="fixed inset-0 z-20 flex flex-col justify-end p-md backdrop-blur-sm"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
        role="dialog"
        aria-modal="true"
        aria-label={`Note ${activeFootnote.marker}`}
        onClick={() => setActiveFootnote(null)}
      >
        <div
          className="mx-auto flex w-full max-w-2xl flex-col gap-md rounded-2xl border border-hairline-strong bg-surface p-xl shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-ui text-uiMd font-semibold text-ink-primary">{`Note ${activeFootnote.marker}`}</h3>
            <button type="button" onClick={() => setActiveFootnote(null)} className={BUTTON}>
              Close
            </button>
          </div>
          <p className="max-h-64 overflow-y-auto font-scripture text-uiMd text-ink-primary">
            {activeFootnote.bodyText}
          </p>
        </div>
      </div>
    ) : null;

  if (focusMode) {
    return (
      <>
        <section className="relative flex h-full flex-col overflow-hidden">
          <div className="h-[2px] w-full shrink-0 bg-hairline">
            <div className="h-full bg-accent" style={{ width: `${Math.round(scrollProgress * 100)}%` }} />
          </div>
          <button
            type="button"
            onClick={onExitFocus}
            className="absolute right-lg top-lg z-10 rounded-pill border border-hairline bg-surface px-md py-xs font-ui text-uiXs text-ink-secondary opacity-40 transition hover:opacity-100 focus-visible:opacity-100"
            aria-label="Exit focus mode"
          >
            Exit focus · Esc
          </button>
          <div onScroll={handleScroll} className="flex-1 overflow-y-auto px-xl py-xxl">
            {error !== null && (
              <ErrorStateCard
                title="Couldn’t open this chapter"
                body={error.userMessage}
                retryLabel="Exit focus"
                onRetry={onExitFocus}
              />
            )}
            {scripture === null && error === null && (
              <p className="mx-auto font-ui text-uiSm text-ink-secondary" style={{ maxWidth: MEASURE }}>
                Open a chapter to begin reading.
              </p>
            )}
            {scripture}
          </div>
        </section>
        {footnoteSheet}
      </>
    );
  }

  const verseForStudy = selectedVerseId ?? chapter?.verses[0]?.canonicalVerseId ?? null;
  const audioActive = isPlaying || ambientTrack !== 'none';

  return (
    <section className="relative flex h-full flex-col overflow-hidden">
      {/* 2px Razor-Thin Progress Thread */}
      <div className="h-[2px] w-full shrink-0 bg-hairline">
        <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(scrollProgress * 100)}%` }} />
      </div>

      <div className="flex min-h-0 flex-1 gap-lg">
        <div
          onScroll={handleScroll}
          className="relative flex min-w-0 flex-1 flex-col overflow-y-auto px-xl pb-xxl pt-lg"
        >
          {/* Centered Navigation Pill + Quiet Subtle Utility Triggers */}
          {headerHidden ? (
            <div className="sticky top-0 z-10 flex justify-center">
              <button
                type="button"
                onClick={() => setHeaderHidden(false)}
                aria-label="Show reader controls"
                className="rounded-pill border border-hairline bg-surface px-md py-xxs font-ui text-uiXs font-medium text-ink-secondary shadow-sm transition hover:border-accent hover:text-ink-primary"
              >
                {`${reference} ▾`}
              </button>
            </div>
          ) : (
          <div className="relative flex items-center justify-center gap-xs">
            <button
              type="button"
              disabled={atFirstChapter}
              onClick={() => openChapter(bookNumber, chapterNumber - 1)}
              className={ROUND_BUTTON}
              aria-label="Previous chapter"
            >
              <Icon name="back" />
            </button>
            <button
              type="button"
              onClick={() => setPassageOpen(true)}
              aria-label="Choose passage (Ctrl+K)"
              className="flex h-10 items-center gap-sm rounded-pill border border-hairline bg-elevated px-lg font-ui text-uiSm font-semibold text-ink-primary transition hover:bg-sunken focus-visible:ring-2 focus-visible:ring-[var(--bw-accent-primary)]"
            >
              <span>{`${reference}${translationCode !== '' ? ` · ${translationCode}` : ''} ▾`}</span>
              <span className="rounded-sm bg-surface px-xs py-[1px] font-ui text-[11px] font-medium text-ink-secondary">
                Ctrl K
              </span>
            </button>
            <button
              type="button"
              disabled={atLastChapter}
              onClick={() => openChapter(bookNumber, chapterNumber + 1)}
              className={ROUND_BUTTON}
              aria-label="Next chapter"
            >
              <Icon name="next" />
            </button>

            <div className="ml-md flex items-center gap-xxs">
              {alternateTranslations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSplitCompare((prev) => !prev)}
                  aria-pressed={splitCompare}
                  aria-label="Toggle split compare"
                  title="Split Compare"
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-sunken ${
                    splitCompare
                      ? 'bg-accent-wash text-accent-on-wash'
                      : 'text-ink-secondary opacity-50 hover:text-ink-primary hover:opacity-100'
                  }`}
                >
                  <Icon name="compare" size={17} />
                </button>
              )}

              {/* Whisper-quiet borderless Ambience / Listen toggle */}
              <button
                type="button"
                onClick={() => setAudioOpen((prev) => !prev)}
                aria-expanded={audioOpen}
                aria-label={audioActive ? 'Ambience or audio playing. Toggle controls' : 'Toggle ambience and audio'}
                title="Listen & Ambience"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-sunken ${
                  audioActive || audioOpen
                    ? 'text-accent opacity-100'
                    : 'text-ink-secondary opacity-45 hover:text-ink-primary hover:opacity-100'
                }`}
              >
                <Icon name="headphones" size={17} />
                {audioActive && (
                  <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setCaptureOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-ink-secondary opacity-50 transition hover:bg-sunken hover:text-ink-primary hover:opacity-100"
                aria-label="Capture a prayer from this passage"
                title="Capture"
              >
                <Icon name="capture" size={17} />
              </button>
            </div>
          </div>
          )}

          <div className="mx-auto mt-sm w-full" style={{ maxWidth: MEASURE }}>
            <OfflineBanner />
          </div>

          {noBibleInstalled && (
            <div className="mx-auto mt-xxl flex flex-col items-start gap-md" style={{ maxWidth: MEASURE }}>
              <h2 className="font-display text-[40px] font-semibold text-ink-primary">Let’s add a Bible</h2>
              <p className="font-scripture text-uiMd leading-relaxed text-ink-secondary">
                Breath &amp; Word reads entirely on your device. Download a translation once from the Library and it stays with you, even offline.
              </p>
              {onOpenLibrary !== undefined && (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  className="mt-xs rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90"
                >
                  Open the Library
                </button>
              )}
            </div>
          )}

          {!noBibleInstalled && chapter === null && status !== 'error' && (
            <div className="mx-auto mt-xl flex w-full flex-col gap-md" style={{ maxWidth: MEASURE }} aria-label="Loading chapter">
              <SkeletonCard lines={4} />
              <SkeletonCard lines={3} />
            </div>
          )}

          {error !== null && !noBibleInstalled && (
            <div className="mx-auto mt-xl w-full" style={{ maxWidth: MEASURE }}>
              <ErrorStateCard
                title="Couldn’t open this chapter"
                body={error.userMessage}
                retryLabel="Choose another passage"
                onRetry={() => setPassageOpen(true)}
              />
            </div>
          )}

          {chapter !== null && scripture}
        </div>

        {chainOpen ? (
          <div className="flex w-[440px] shrink-0 py-lg pr-lg">
            <TruthChainPanel
              source={{ packId, translationCode }}
              onOpenVerse={openVerse}
              onPray={(passageReference, text, signal) =>
                onPray?.({ reference: passageReference, text, ...(signal === undefined ? {} : { signal }) })
              }
            />
          </div>
        ) : chapter !== null && signalCards !== null && signalCards.length > 0 ? (
          <div className="flex w-[440px] shrink-0 py-lg pr-lg">
            <SignalCard
              cards={signalCards}
              passageText={passageText}
              translationCode={translationCode}
              onPray={(passageReference, text, signal) => {
                stores.signals.getState().closeCards();
                onPray?.({ reference: passageReference, text, signal });
              }}
              onKeep={() => {
                stores.signals.getState().closeCards();
                setCaptureOpen(true);
              }}
              onLinks={openChain}
              onClose={() => stores.signals.getState().closeCards()}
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
          </div>
        ) : ownVerseId !== null && openOwnMarks !== undefined ? (
          <div className="flex w-[440px] shrink-0 overflow-y-auto py-lg pr-lg">
            <PersonalMarkCard
              verseId={ownVerseId}
              text={passageText(ownVerseId, ownVerseId)}
              marks={openOwnMarks}
              onEdit={editMark}
              onAdd={() => setMarking(markTarget(ownVerseId))}
              onPray={(passageReference, text, signal) => {
                setOwnVerseId(null);
                onPray?.({ reference: passageReference, text, ...(signal === undefined ? {} : { signal }) });
              }}
              onLinks={() => openChain(ownVerseId, ownVerseId)}
              onClose={() => setOwnVerseId(null)}
            />
          </div>
        ) : chapter !== null && verseForStudy !== null && (
          <div className={`flex shrink-0 py-lg pr-lg ${studyOpen ? 'w-[440px]' : 'w-auto items-start'}`}>
            {studyOpen ? (
              <StudyPanel
                key={studyTab}
                userId={userId}
                verseId={verseForStudy}
                reference={formatCanonicalRange(verseForStudy, verseForStudy)}
                packId={packId}
                translationCode={translationCode}
                wordFocus={wordFocus}
                initialTab={studyTab}
                onOpenVerse={openVerse}
                onCollapse={() => void stores.appearance.getState().update({ studyPanelOpen: false })}
              />
            ) : (
              <StudyRail
                onOpen={(nextTab) => {
                  setStudyTab(nextTab);
                  void stores.appearance.getState().update({ studyPanelOpen: true });
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* Contextual Verse Quick Action Bar */}
      {selectedVerseObj !== null && !chainOpen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-lg">
          <div className="pointer-events-auto flex items-center gap-xs rounded-pill border border-hairline-strong bg-surface px-md py-xs shadow-xl">
            <span className="px-xs font-ui text-uiXs font-semibold text-accent">
              {`${bookName(bookNumber)} ${chapterNumber}:${selectedVerseObj.verse}`}
            </span>
            {onPray !== undefined && (
              <button
                type="button"
                onClick={() =>
                  onPray({
                    reference: formatCanonicalRange(selectedVerseObj.canonicalVerseId, selectedVerseObj.canonicalVerseId),
                    text: selectedVerseObj.plainText,
                  })
                }
                className="inline-flex items-center gap-xxs rounded-pill bg-elevated px-sm py-xxs font-ui text-uiXs font-medium text-ink-primary hover:bg-sunken"
              >
                <Icon name="pray" size={13} className="text-accent" />
                <span>Pray</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="inline-flex items-center gap-xxs rounded-pill bg-elevated px-sm py-xxs font-ui text-uiXs font-medium text-ink-primary hover:bg-sunken"
            >
              <Icon name="capture" size={13} className="text-accent" />
              <span>Capture</span>
            </button>
            <button
              type="button"
              onClick={() => openMargin(selectedVerseObj.canonicalVerseId)}
              className="inline-flex items-center gap-xxs rounded-pill bg-elevated px-sm py-xxs font-ui text-uiXs font-medium text-ink-primary hover:bg-sunken"
            >
              <Icon name="bookmark" size={13} className="text-accent" />
              <span>Mark</span>
            </button>
            <button
              type="button"
              onClick={() => openChain(selectedVerseObj.canonicalVerseId, selectedVerseObj.canonicalVerseId)}
              className="inline-flex items-center gap-xxs rounded-pill bg-elevated px-sm py-xxs font-ui text-uiXs font-medium text-ink-primary hover:bg-sunken"
            >
              <Icon name="chain" size={13} className="text-accent" />
              <span>Chain</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedVerseId(null)}
              aria-label="Close verse actions"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-secondary hover:bg-sunken hover:text-ink-primary"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        </div>
      )}

      {/* On-Demand Floating Audio & Ambience Popover (Hidden cleanly unless toggled) */}
      {chapter !== null && (
        <div className="pointer-events-none fixed right-8 top-16 z-30">
          <div className="pointer-events-auto">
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
          </div>
        </div>
      )}

      {footnoteSheet}
      {marking !== null && (
        <PersonalMarkDialog
          target={marking}
          text={passageText(marking.startVerseId, marking.endVerseId)}
          onClose={closeMarking}
        />
      )}
      <CapturePanel
        visible={captureOpen}
        onClose={() => setCaptureOpen(false)}
        chapter={chapter}
        reference={reference}
      />
      <PassagePopover
        visible={passageOpen}
        onClose={() => setPassageOpen(false)}
        translations={translations}
        packId={packId}
        translationCode={translationCode}
        books={books}
        bookNumber={bookNumber}
        chapter={chapterNumber}
        onSelectTranslation={(t) => {
          setActiveAlignment(null);
          const next = { packId: t.packId, translationCode: t.translationCode, bookNumber, chapter: chapterNumber };
          void stores.reader.getState().openChapter(next);
          void stores.reader.getState().loadBooks(t.packId, t.translationCode);
        }}
        onSelectChapter={(b, c) => {
          setPassageOpen(false);
          openChapter(b, c);
          void stores.appearance.getState().update({
            recentPassages: pushRecentPassage(prefs.recentPassages, {
              packId,
              translationCode,
              bookNumber: b,
              chapter: c,
            }),
          });
        }}
        onSelectVerse={(b, c, canonicalVerseId) => {
          setPassageOpen(false);
          setActiveAlignment(null);
          setSelectedVerseId(canonicalVerseId);
          setPendingVerseId(canonicalVerseId);
          void stores.reader.getState().openVerse({ packId, translationCode }, canonicalVerseId);
          void stores.appearance.getState().update({
            recentPassages: pushRecentPassage(prefs.recentPassages, {
              packId,
              translationCode,
              bookNumber: b,
              chapter: c,
              verse: fromCanonicalVerseId(canonicalVerseId).verse,
            }),
          });
        }}
      />
    </section>
  );
}
