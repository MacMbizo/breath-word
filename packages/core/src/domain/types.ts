// B4 §4.5 — Canonical TypeScript domain & view contracts.

export type PackType = 'TRANSLATION' | 'EXEGESIS' | 'STUDY_REFS' | 'COMMENTARY' | 'STUDY_SIGNALS';

/** Scripture Signals categories (A2 §4.5 FR-501), always taken from an attributed source. */
export type SignalCategory = 'PROMISE' | 'COMMAND' | 'WARNING' | 'WISDOM';

export type PrayerCategory =
  | 'ANXIETY'
  | 'GUIDANCE'
  | 'THANKSGIVING'
  | 'FAMILY'
  | 'FINANCE'
  | 'HEALING'
  | 'CUSTOM';

export type PrayerFramework = 'LECTIO_DIVINA' | 'THREE_RS' | 'ACTS' | 'BREATH' | 'DECK';
export type PoolVisibility = 'PRIVATE' | 'SHARED';
export type PoolRole = 'OWNER' | 'LEADER' | 'MEMBER';
export type NoteType = 'GENERAL' | 'INDUCTIVE_5WH' | 'PARAPHRASE' | 'APPLICATION';
export type SymbolTag = 'KEY_TERM' | 'GOD_REF' | 'TRANSITION' | 'PROMISE' | 'COMMAND';

/** Structured span inside verses.content_json */
export interface VerseSpan {
  type: 'text' | 'heading' | 'poetry' | 'red_letter' | 'footnote' | 'paragraph_break';
  text: string;
  indentLevel?: number;
  footnoteId?: string;
}

export interface Verse {
  translationCode: string;
  canonicalVerseId: number; // BBCCCVVV
  bookNumber: number;
  chapter: number;
  verse: number;
  plainText: string;
  spans: VerseSpan[];
}

export interface InkStrokePoint {
  x: number; // Normalized 0..1000
  y: number; // Normalized 0..1000
  pressure: number; // 0..1
  t: number; // Relative ms from stroke start
}

export interface InkStroke {
  id: string;
  colorHex: string;
  width: number; // Normalized 1..20
  points: InkStrokePoint[];
}

/** Persisted Prayer Pool record (1:1 with prayer_pools table) */
export interface PrayerPoolRecord {
  id: string;
  ownerUserId: string;
  title: string;
  description?: string;
  category: PrayerCategory;
  colorHex: string;
  visibility: PoolVisibility;
  shareCode?: string;
  allowMemberContributions: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Derived Read-Model for UI (never persisted directly) */
export interface PrayerPoolView extends PrayerPoolRecord {
  userRole: PoolRole;
  activeItemsCount: number;
  answeredItemsCount: number;
  memberCount: number;
}

/** Derived Read-Model joining prayer_pool_items + prayer_item_user_states (decrypted in-memory) */
export interface PrayerPoolItemView {
  itemId: string;
  poolId: string;
  stateId?: string; // Created lazily on first user interaction in shared pools
  createdByUserId: string;
  startVerseId: number;
  endVerseId: number;
  passageReference: string; // Derived via formatCanonicalRange()
  translationCode: string;
  capturedText: string;
  sharedPromptText?: string;
  userNotes?: string; // Decrypted in-memory
  generatedPrayerPrompt?: string;
  isEncrypted: boolean;
  prayCount: number;
  lastPrayedAt?: string;
  answeredAt?: string;
  testimony?: string; // Decrypted in-memory
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Synced prayer-session record (B4 §4.3 `prayer_session_logs`; FR-205). */
export interface PrayerSessionLog {
  id: string;
  userId: string;
  poolId?: string;
  itemId?: string;
  framework: PrayerFramework;
  durationSeconds: number;
  /** Decrypted in-memory; never persisted in the clear (B6). */
  journal?: string;
  isEncrypted: boolean;
  completedAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type ReadingPlanCategory =
  | 'WHOLE_BIBLE'
  | 'NEW_TESTAMENT'
  | 'PSALMS_PROVERBS'
  | 'TOPICAL';

/** Static plan definition from the `study_refs` pack (B4 §4.2 `reading_plans`). */
export interface ReadingPlan {
  planId: string;
  title: string;
  description: string;
  totalDays: number;
  category: ReadingPlanCategory;
  recommendedMannaMode: boolean;
}

/** One day's passage(s) from the `study_refs` pack (B4 §4.2 `reading_plan_days`). */
export interface ReadingPlanDay {
  id: number;
  planId: string;
  dayNumber: number;
  sequenceOrder: number;
  startVerseId: number;
  endVerseId: number;
  label: string;
}

/** Synced enrollment in `user_data.sqlite` (B4 §4.3 `reading_plan_enrollments`). */
export interface ReadingPlanEnrollment {
  id: string;
  userId: string;
  planId: string;
  startedAt: string;
  mannaLocked: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Synced per-day completion in `user_data.sqlite` (B4 §4.3 `reading_progress`). */
export interface ReadingProgress {
  id: string;
  userId: string;
  enrollmentId: string;
  planId: string;
  dayNumber: number;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

// ============================================================================
// Phase 3 — Exegesis, Study Refs, Inductive Study, Stylus Ink & Audio
// ============================================================================

export type OriginalLanguage = 'hebrew' | 'aramaic' | 'greek';
export type SourceVersification = 'hebrew_mt' | 'lxx' | 'na28';
export type VersificationMappingType = 'EXACT' | 'OFFSET' | 'SPLIT' | 'MERGE';

/** Versification mapping entry from `exegesis_step` (`versification_maps`, B4 §4.2). */
export interface VersificationMapping {
  sourceVersification: SourceVersification;
  sourceVerseId: number;
  canonicalVerseId: number;
  mappingType: VersificationMappingType;
}

/** Word-level alignment inside a translation pack (`verse_word_alignments`, FR-301). */
export interface VerseWordAlignment {
  id: number;
  translationCode: string;
  canonicalVerseId: number;
  spanIndex: number;
  charStart: number;
  charEnd: number;
  strongsId?: string;
  interlinearWordPos?: number;
}

/** Original-language token from `exegesis_step` (`interlinear_tokens`, FR-301). */
export interface InterlinearToken {
  tokenId: number;
  canonicalVerseId: number;
  sourceVerseId: number;
  wordPosition: number;
  originalWord: string;
  transliteration?: string;
  englishGloss?: string;
  strongsId?: string;
  lemma?: string;
  morphologyCode?: string;
  morphologyHuman?: string;
}

/** One structured section inside `lexicon_entries.full_entry_json` (BDB / Thayer / Abbott-Smith). */
export interface LexiconSection {
  heading: string;
  body: string;
  source?: string;
  subEntries?: string[];
}

/** Full lexical entry from `exegesis_step` (`lexicon_entries`, FR-301 / FR-302). */
export interface LexiconEntry {
  strongsId: string;
  language: OriginalLanguage;
  lemma: string;
  transliteration?: string;
  pronunciation?: string;
  shortDefinition: string;
  sections: LexiconSection[];
  otOccurrences: number;
  ntOccurrences: number;
  totalOccurrences: number;
}

/** Per-book occurrence count for the Word Frequency Suite (FR-302). */
export interface WordBookFrequency {
  bookNumber: number;
  bookName: string;
  testament: 'OT' | 'NT';
  occurrences: number;
}

/** A single verse hit for a Strong's occurrence / search query (FR-302 / FR-103). */
export interface StrongsOccurrence {
  canonicalVerseId: number;
  passageReference: string;
  bookNumber: number;
  wordPosition: number;
  originalWord: string;
  transliteration?: string;
  englishGloss?: string;
  morphologyHuman?: string;
}

/** Aggregated word frequency dossier (FR-302). */
export interface WordFrequencySummary {
  strongsId: string;
  otOccurrences: number;
  ntOccurrences: number;
  totalOccurrences: number;
  byBook: WordBookFrequency[];
  occurrences: StrongsOccurrence[];
}

/** Combined result for tapping an aligned word in the reader (FR-301). */
export interface WordInspection {
  canonicalVerseId: number;
  passageReference: string;
  alignment?: VerseWordAlignment;
  token?: InterlinearToken;
  lexicon?: LexiconEntry;
}

/** FR-507 — a passage that a published cross-reference list links to another; the list gives no link type. */
export interface LinkedPassage {
  startVerseId: number;
  endVerseId: number;
  passageReference: string;
  votes: number;
  /** The list's name, shown on every link. */
  sourceName: string;
}

/** Weighted cross-reference from `study_refs` (`cross_references`, FR-303). */
export interface CrossReference {
  id: number;
  fromVerseId: number;
  toStartVerseId: number;
  toEndVerseId: number;
  passageReference: string;
  votes: number;
  source: string;
}

export type FactbookEntityType = 'person' | 'place' | 'event' | 'topic';

/** Entity record from `study_refs` (`factbook_entities`, FR-303). */
export interface FactbookEntity {
  entityId: string;
  entityType: FactbookEntityType;
  name: string;
  aliases: string[];
  summary: string;
  latitude?: number;
  longitude?: number;
  eraLabel?: string;
  metadata: Record<string, unknown>;
}

/** Full Factbook dossier including linked Scripture occurrences (FR-303). */
export interface FactbookDossier {
  entity: FactbookEntity;
  verseIds: number[];
  references: string[];
}

/** Automated Passage Guide output for a verse or passage range (FR-303). */
export interface PassageGuide {
  startVerseId: number;
  endVerseId: number;
  passageReference: string;
  bookNumber: number;
  literaryGenre?: string;
  crossReferences: CrossReference[];
  entities: FactbookEntity[];
}

/** Synced highlight in `user_data.sqlite` (`highlights`, FR-304). */
export interface HighlightRecord {
  id: string;
  userId: string;
  translationCode: string;
  startVerseId: number;
  endVerseId: number;
  startOffset?: number;
  endOffset?: number;
  colorHex: string;
  symbolTag?: SymbolTag;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Structured Observation 5Ws & H payload stored in `study_notes.body_payload` (FR-304). */
export interface Inductive5WhContent {
  who: string;
  what: string;
  when: string;
  where: string;
  why: string;
  how: string;
}

/** Structured 5-Step Application payload stored in `study_notes.body_payload` (FR-304). */
export interface Application5StepContent {
  verse: string;
  truth: string;
  need: string;
  intent: string;
  checkupNote: string;
}

/** Synced study note in `user_data.sqlite` (`study_notes`, FR-304). */
export interface StudyNoteRecord {
  id: string;
  userId: string;
  startVerseId: number;
  endVerseId: number;
  passageReference: string;
  noteType: NoteType;
  /** Decrypted in-memory; never persisted in the clear when vault is enabled. */
  title?: string;
  /** Decrypted in-memory; never persisted in the clear when vault is enabled. */
  body: string;
  isEncrypted: boolean;
  checkupRemindAt?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

/** Local device reminder entry scheduled for an Application card's `checkup_remind_at` (FR-304). */
export interface ApplicationCheckupReminder {
  noteId: string;
  startVerseId: number;
  endVerseId: number;
  passageReference: string;
  remindAt: string;
  dismissed: boolean;
}

/** Synced portable vector sketch canvas (`ink_canvases`, FR-305 / ADR-003). */
export interface InkCanvasRecord {
  id: string;
  userId: string;
  noteId?: string;
  canonicalVerseId: number;
  strokes: InkStroke[];
  isEncrypted: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type AudioStyle = 'SINGLE_VOICE' | 'DRAMATIZED';
export type AmbientTrackId = 'none' | 'rain' | 'piano' | 'pad';

/** Audio narration edition metadata (`audio_editions`, FR-106). */
export interface AudioEdition {
  editionId: string;
  translationCode: string;
  narratorName: string;
  style: AudioStyle;
  baseUrl: string;
  format: string;
}

/** Audio chapter metadata (`audio_chapters`, FR-106). */
export interface AudioChapter {
  id: number;
  editionId: string;
  bookNumber: number;
  chapter: number;
  relativePath: string;
  durationMs: number;
  fileSizeBytes: number;
  sha256?: string;
}

/** Verse-level audio timestamp (`audio_verse_timestamps`, FR-106). */
export interface AudioVerseTimestamp {
  editionId: string;
  canonicalVerseId: number;
  startMs: number;
  endMs: number;
}

/** Local-only audio LRU cache entry (`audio_cache_entries`, B4 §4.4 / FR-106). */
export interface AudioCacheEntry {
  cacheKey: string;
  filePath: string;
  fileSizeBytes: number;
  isPinned: boolean;
  lastAccessedAt: string;
}

// ---------------------------------------------------------------------------
// Scripture Signals (A2 §4.5 FR-501–FR-505; `study_signals` pack, B4 pack type 5)
// ---------------------------------------------------------------------------

/** One mark from a source compilation, e.g. Clarke lists Prov 3:6 under "Direction". */
export interface VerseSignal {
  signalId: number;
  category: SignalCategory;
  startVerseId: number;
  endVerseId: number;
  /** e.g. "Proverbs 3:6" or "Deuteronomy 28:15-68". */
  passageReference: string;
  sourceId: string;
  headingId: string | null;
  headingTitle: string | null;
  /** Groups the ranges of one source entry ("1 Cor 15:55, 57"). */
  entrySeq: number;
}

/** FR-506 — the four curated kinds, or the reader's own name for it. */
export type PersonalSignalCategory = SignalCategory | 'CUSTOM';

/** FR-506 — the reader's own mark on a verse (`personal_signals`, synced; name and note E2EE). */
export interface PersonalSignal {
  readonly id: string;
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly passageReference: string;
  readonly category: PersonalSignalCategory;
  /** The reader's own name for a `CUSTOM` mark. */
  readonly label: string | null;
  readonly note: string | null;
  /** The mark has a name or note that cannot be read until the vault is unlocked. */
  readonly locked: boolean;
  readonly createdAt: string;
}

/** A source compilation and the credit every card from it must show (FR-501, B5 §4.4). */
export interface SignalSourceInfo {
  sourceId: string;
  title: string;
  compiler: string;
  attributionText: string;
  sourceUrl: string | null;
}

/** Who a part of a verse belongs to: the one addressed, or God (always named "God", D1 §4.7). */
export type SignalParty = 'HUMAN' | 'GOD';
/** HUMAN: what is asked (DO · SAY · TRUST · BELIEVE) or a circumstance (WHEN). GOD: WILL_DO · HAS_DONE · HAS_SAID. */
export type SignalPartRole = 'DO' | 'SAY' | 'TRUST' | 'BELIEVE' | 'WHEN' | 'WILL_DO' | 'HAS_DONE' | 'HAS_SAID';
/** DIRECT: to every reader · SHARED: to His people then and now · TRUTH: spoken about others, read for what it shows of God. */
export type SignalReach = 'DIRECT' | 'SHARED' | 'TRUTH';

/** One part of a split verse, for one translation (D1 §4.7). */
export interface SignalPart {
  translationCode: string;
  verseId: number;
  seq: number;
  /** The part is the verse text `[startChar, endChar ?? text.length)` in that translation. */
  startChar: number;
  endChar: number | null;
  party: SignalParty;
  role: SignalPartRole;
  rule: string;
}

/** Who spoke, through whom, to whom (curated per passage). */
export interface SignalContext {
  /** e.g. "God, to Solomon, by night, after the temple was dedicated". */
  contextLine: string;
  /** What the card calls the human party: "You", "His people", "A nation". */
  humanLabel: string;
  reach: SignalReach;
}

/** The owner-approved "For me" line: the verse turned toward the reader. Not Scripture text. */
export interface SignalReading {
  reading: string;
  reach: SignalReach;
}

/** The owner-approved words around the blank of "A prayer to begin". */
export interface SignalOpening {
  opening: string;
  /** Replaces the shared ending ("Keep me close to You."); `null` for nearly every passage. */
  closing: string | null;
}

/** Everything the signal card shows for one mark on a verse. */
export interface SignalCard extends VerseSignal {
  /** Heading path from the top, e.g. ["Blessings Promised to Believers", …, "Direction"]. */
  headingPath: string[];
  source: SignalSourceInfo;
  /** The split verse's parts, in order (empty when the verse is shown whole). */
  parts: SignalPart[];
  context: SignalContext | null;
  reading: SignalReading | null;
  /** The owner-approved first line of "A prayer to begin" for this passage. */
  opening: SignalOpening | null;
}

/** A heading in a source's own outline (Clarke's topics, Nave's groups). */
export interface SignalHeading {
  headingId: string;
  sourceId: string;
  parentId: string | null;
  title: string;
  sortOrder: number;
  /** FR-503 circumstance chip, e.g. `AFRAID`, when mapped. */
  circumstance: string | null;
}

/** FR-503 — one "Promises for when I'm…" choice, from the pack's owner-reviewed table. */
export interface SignalCircumstance {
  code: string;
  /** Completes "Promises for when I'm…", e.g. "afraid". */
  label: string;
  /** The FR-202 pool category a promise kept from here goes into. */
  poolCategory: PrayerCategory;
  sortOrder: number;
  /** Distinct promise passages under its headings. */
  promiseCount: number;
}

/** FR-503 — a promise listed under one of a circumstance's headings (the heading title is verbatim). */
export type CircumstancePromise = VerseSignal & { headingTitle: string };

export interface SignalCollection {
  collectionId: string;
  title: string;
  sourceId: string;
  itemCount: number;
}

export interface SignalCollectionItem {
  seq: number;
  startVerseId: number;
  endVerseId: number;
  passageReference: string;
  label: string | null;
}

/** FR-505 — today's promise (Faith's Checkbook). */
export interface DailyPromise {
  month: number;
  day: number;
  title: string;
  startVerseId: number;
  endVerseId: number;
  passageReference: string;
  reflection: string;
  source: SignalSourceInfo;
}

/** FR-508 — an era on the Unfolding Story's timeline. */
export interface StoryEra {
  readonly eraId: string;
  readonly title: string;
  readonly shortTitle: string;
  /** "approx. 1095–975 BC", from the earliest and latest dated passage; `null` when none is dated. */
  readonly years: string | null;
}

/**
 * STORY = the narrative; RETELLING = the passage above it told again (Chronicles, another Gospel);
 * PSALM = placed by its own title; WRITING = a prophet, psalm or wisdom book; LETTER.
 */
export type StoryItemKind = 'STORY' | 'RETELLING' | 'PSALM' | 'WRITING' | 'LETTER';

export interface StoryItem {
  readonly itemId: number;
  readonly eraId: string;
  readonly title: string;
  readonly kind: StoryItemKind;
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly passageReference: string;
  /** Always approximate ("approx. …"); `null` when the source dates no such event. */
  readonly years: string | null;
  /** The source's event the years come from. */
  readonly dateBasis: string | null;
  readonly place: { readonly entityId: string; readonly name: string } | null;
  /** PSALM: the psalm's own title, which is why it stands here. */
  readonly placedBy: string | null;
  /** Said where the placing is open. */
  readonly note: string | null;
}
