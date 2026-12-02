// Signal parts, passage contexts and "For me" readings (D1 §4.7; owner decisions 2026-11-29).
//
// After a verse is split (`conditions.ts`), each part is classified by PARTY and ROLE:
//   HUMAN — what the one addressed is asked: DO · SAY · TRUST · BELIEVE, or WHEN (a circumstance)
//   GOD   — WILL_DO (the promise) · HAS_DONE (His finished work) · HAS_SAID (what He spoke)
// A curated passage table says who spoke, through whom and to whom (the card's context line), what
// to call the human party ("You", "His people", "A nation") and how far the promise reaches:
//   DIRECT — spoken to every reader; SHARED — to His people then, prayed by His people now;
//   TRUTH  — spoken about others; what it shows of God is what reaches the reader.
// "For me" readings turn a verse toward the reader. Rules DRAFT them; only lines the owner has
// approved in `data/signal-readings.csv` ship in the pack. No AI is involved anywhere.

import type { ConditionSplit } from './conditions';
import { parseCsv } from './csv';

export type SignalParty = 'HUMAN' | 'GOD';
export type SignalPartRole = 'DO' | 'SAY' | 'TRUST' | 'BELIEVE' | 'WHEN' | 'WILL_DO' | 'HAS_DONE' | 'HAS_SAID';
export type SignalReach = 'DIRECT' | 'SHARED' | 'TRUTH';

export const HUMAN_ROLES: readonly SignalPartRole[] = ['DO', 'SAY', 'TRUST', 'BELIEVE', 'WHEN'];
export const GOD_ROLES: readonly SignalPartRole[] = ['WILL_DO', 'HAS_DONE', 'HAS_SAID'];
export const REACHES: readonly SignalReach[] = ['DIRECT', 'SHARED', 'TRUTH'];

export function partyOf(role: SignalPartRole): SignalParty {
  return GOD_ROLES.includes(role) ? 'GOD' : 'HUMAN';
}

export interface ClassifiedPart {
  /** The part is `text.slice(previous endChar ?? 0, endChar ?? text.length)`. */
  endChar: number | null;
  party: SignalParty;
  role: SignalPartRole;
}

/** Per-verse corrections the owner has reviewed: drop a mis-split, or set the roles by hand. */
export interface PartOverride {
  exclude?: boolean;
  /** One role per part, in order (two parts for every current split). */
  roles?: SignalPartRole[];
  reason: string;
}

const SAY = /\b(?:confess|call|calleth|pray|prayeth|ask|asketh|cry|cried|say|speak)\b/i;
const TRUST = /\b(?:trust|wait|commit|delight|cast|rest|hope|courage|fear not|be still|draw nigh|draw near|lean)\b/i;
const BELIEVE = /\b(?:believe|believeth|receive|abide|abideth|hold fast|confess(?:eth)? that)\b/i;
const WHEN = /^[\s¶]*(?:(?:and|but|for)\s+)?when\b/i;
/** "we were reconciled to God by the death of his Son": God's act, told in the passive. */
const GOD_DONE = /\b(?:were|was|are|been|is)\s+\w+(?:ed|en)\b[^.;]*\bby\s+(?:the\s+)?(?:death|blood|grace|God|Christ|his Son|the Lord)\b/i;
/** God recalling what He spoke ("this thing commanded I them"), not a command given now ("saith the LORD"). */
const GOD_SAID = /\b(?:commanded I|I commanded)\b/i;
const PAST_GOD = /\b(?:hath|has|have)\s+(?:given|made|done|loved|redeemed|chosen|forgiven|blessed)\b/i;

/** Party and role of each part of a split verse, by rule, unless the owner has overridden it. */
export function classifyParts(text: string, split: ConditionSplit, override?: PartOverride): ClassifiedPart[] | null {
  if (override?.exclude === true) return null;
  const condition = text.slice(0, split.endChar);
  const promise = text.slice(split.endChar);
  const roles = override?.roles ?? [conditionRole(condition), promiseRole(promise)];
  if (roles.length !== 2) throw new Error(`signal-parts: an override must give 2 roles, got ${roles.length}.`);
  return [
    { endChar: split.endChar, party: partyOf(roles[0]!), role: roles[0]! },
    { endChar: null, party: partyOf(roles[1]!), role: roles[1]! },
  ];
}

function conditionRole(condition: string): SignalPartRole {
  if (WHEN.test(condition)) return 'WHEN';
  if (GOD_SAID.test(condition)) return 'HAS_SAID';
  if (GOD_DONE.test(condition)) return 'HAS_DONE';
  if (BELIEVE.test(condition)) return 'BELIEVE';
  if (TRUST.test(condition)) return 'TRUST';
  if (SAY.test(condition)) return 'SAY';
  return 'DO';
}

function promiseRole(promise: string): SignalPartRole {
  if (!/\b(?:will|shall|shalt|wilt)\b/i.test(promise) && PAST_GOD.test(promise)) return 'HAS_DONE';
  return 'WILL_DO';
}

// ---------------------------------------------------------------------------------------------
// Passage contexts (curated, `data/passage-contexts.json`)

export interface PassageContextInput {
  startVerseId: number;
  endVerseId: number;
  /** "God, through Jeremiah, to Israel, about any nation". */
  contextLine: string;
  /** What the card calls the human party: "You", "His people", "A nation". Never used for God. */
  humanLabel: string;
  reach: SignalReach;
}

/** The most specific (shortest) curated range that holds the verse. */
export function contextFor(verseId: number, contexts: readonly PassageContextInput[]): PassageContextInput | null {
  let best: PassageContextInput | null = null;
  for (const c of contexts) {
    if (verseId < c.startVerseId || verseId > c.endVerseId) continue;
    if (best === null || c.endVerseId - c.startVerseId < best.endVerseId - best.startVerseId) best = c;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// "For me" drafts

const KJV_TO_MODERN: [RegExp, string][] = [
  [/\bthou\b/gi, 'you'],
  [/\bthee\b/gi, 'you'],
  [/\bthine\b/gi, 'your'],
  [/\bthy\b/gi, 'your'],
  [/\bye\b/gi, 'you'],
  [/\bthyself\b/gi, 'yourself'],
  [/\bshalt\b/gi, 'will'],
  [/\bwilt\b/gi, 'will'],
  [/\bshall\b/gi, 'will'],
  [/\bhath\b/gi, 'has'],
  [/\bdoth\b/gi, 'does'],
  [/\bunto\b/gi, 'to'],
];

/** Who the reading speaks for: DIRECT → I/my, SHARED → we/our. */
function readerPronouns(text: string, reach: 'DIRECT' | 'SHARED'): string {
  const singular = reach === 'DIRECT';
  const subject = singular ? 'I' : 'we';
  const object = singular ? 'me' : 'us';
  const possessive = singular ? 'my' : 'our';
  const reflexive = singular ? 'myself' : 'ourselves';
  let out = text
    .replace(/\byourselves\b/gi, reflexive)
    .replace(/\byourself\b/gi, reflexive)
    .replace(/\byours\b/gi, singular ? 'mine' : 'ours')
    .replace(/\byour\b/gi, possessive)
    .replace(/\byou\b/gi, (_m, offset: number, whole: string) => (isSubjectSlot(whole, offset) ? subject : object));
  if (!singular) {
    out = out
      .replace(/\bthemselves\b/gi, 'ourselves')
      .replace(/\btheir\b/gi, 'our')
      .replace(/\bthem\b/gi, 'us')
      .replace(/\bthey\b/gi, (_m, offset: number, whole: string) => (isSubjectSlot(whole, offset) ? 'we' : 'us'));
  }
  // Agreement after the change of person.
  return out
    .replace(/\bI are\b/g, 'I am')
    .replace(/\bI were\b/g, 'I was')
    .replace(/\bI be\b/g, 'I am')
    .replace(/\bwe be\b/g, 'we are');
}

/** A pronoun is a subject at the start of a clause, an object after a verb or preposition. */
function isSubjectSlot(whole: string, offset: number): boolean {
  const before = whole.slice(0, offset).trimEnd();
  if (before === '' || /[,;:.!?—(“‘"]$/.test(before)) return true;
  const word = /(\w+)$/.exec(before)?.[1]?.toLowerCase() ?? '';
  return ['if', 'when', 'and', 'that', 'as', 'then', 'because', 'so', 'but', 'lest', 'though', 'whether', 'until', 'while', 'where', 'who', 'whatever', 'which', 'what'].includes(word);
}

/** God speaks in the first person in the verse ("I will…"): in the reading He is He. */
function godThirdPerson(text: string): string {
  return text
    .replace(/\bmy people\b/gi, 'we')
    .replace(/\bmine\b/g, 'His')
    .replace(/\bmy\b/gi, 'His')
    .replace(/\bme\b/g, 'Him')
    .replace(/\bmyself\b/g, 'Himself')
    .replace(/\bI\b/g, 'He')
    .replace(/\bHe am\b/g, 'He is')
    .replace(/\bHe have\b/g, 'He has')
    .replace(/\bHe go\b/g, 'He goes')
    .replace(/\bHe (come|speak|stand|say|know|love|give)\b/g, 'He $1s');
}

/**
 * Shapes the rules cannot turn into a clear sentence go to a person ("write"): more than one
 * sentence, quoted speech, a second condition inside the promise, a promise whose subject is not
 * God or the reader (wisdom as "she"), commands to a third party ("let the wicked…").
 */
function needsPerson(condition: string, promise: string): boolean {
  const both = `${condition} ${promise}`;
  if (/[.!?]\s+\S/.test(both.trim().replace(/[.!?]+$/, ''))) return true;
  if (/[“”‘’"]/.test(both)) return true;
  if (/\bif\b/i.test(promise)) return true;
  if ((condition.match(/\bif\b/gi) ?? []).length > 1 || /\bI say\b/.test(both)) return true;
  if (/^(?:she|it|they|these|both|there)\b/i.test(promise)) return true;
  if (/\blet (?:him|the|her|them)\b/i.test(condition) || /\bO\s+[A-Z]/.test(both)) return true;
  if (/\b(?:saith|says) the LORD\b|\bsays Yahweh\b/i.test(both)) return true;
  return false;
}

function capitaliseGod(text: string): string {
  return text.replace(/\bYahweh\b/g, 'the Lord').replace(/\bthe LORD\b/g, 'the Lord');
}

const LEADING_JOIN = /^[\s¶]*(?:and|then|so|but|for)\s+/i;
const GOD_WILL = /^(?:I|he|He|the LORD|Yahweh|God|the Lord)\s+(?:will|shall)\s+/;

/**
 * A first-draft "For me" line for a split with a human condition and God's promise, or null when
 * the shape needs a person to write it (God's finished work, a truth about God, other forms).
 */
export function draftReading(
  text: string,
  parts: readonly ClassifiedPart[],
  context: PassageContextInput | null,
  options: { godVoice: boolean },
): string | null {
  if (context === null || context.reach === 'TRUTH') return null;
  const [first, second] = parts;
  if (first === undefined || second === undefined || first.party !== 'HUMAN' || second.role !== 'WILL_DO') return null;
  const reach = context.reach;
  const modern = (value: string): string => KJV_TO_MODERN.reduce((acc, [re, to]) => acc.replace(re, to), value);
  const voice = (value: string): string => (options.godVoice ? godThirdPerson(value) : value);
  const tidy = (value: string): string =>
    value
      .replace(/[\s¶]+/g, ' ')
      .replace(/[;:,.]+\s*$/, '')
      .trim();

  let condition = tidy(modern(text.slice(0, first.endChar ?? 0)));
  let promise = tidy(modern(text.slice(first.endChar ?? 0)));
  promise = promise.replace(LEADING_JOIN, '');
  if (needsPerson(condition, promise)) return null;
  condition = voice(condition);
  promise = voice(promise);

  // The promise: "He will hear…, will forgive…, and will heal…" → "to hear…, forgive…, and heal…".
  let lead: string;
  if (GOD_WILL.test(promise)) {
    promise = promise.replace(GOD_WILL, '').replace(/,(\s+and)?\s+will\s+/g, ',$1 ').replace(/\s+and\s+will\s+/g, ' and ');
    lead = 'God promises to ';
  } else if (/^he is\s+/i.test(promise)) {
    promise = promise.replace(/^he is\s+/i, '');
    lead = 'God is ';
  } else {
    lead = 'God promises that ';
  }
  promise = readerPronouns(promise, reach);

  // The condition: "If we confess…" → "if we confess…"; an imperative gains its subject.
  let join: string;
  if (first.role === 'WHEN') {
    join = ', when ';
    condition = condition.replace(/^(?:(?:and|but|for)\s+)?when\s+/i, '');
  } else if (/^(?:(?:and|but|for|now|therefore|yea)\s+)?if\b/i.test(condition)) {
    join = ', if ';
    condition = condition.replace(/^(?:(?:and|but|for|now|therefore|yea)\s+)?if\s+/i, '');
    condition = condition.replace(/\bwill\s+(?=\w)/, '');
  } else {
    join = ', as ';
    condition = `${reach === 'DIRECT' ? 'I' : 'we'} ${condition.charAt(0).toLowerCase()}${condition.slice(1)}`;
  }
  condition = readerPronouns(condition, reach);
  if (!options.godVoice) condition = condition.replace(/\b(acknowledge|trust|seek|serve|follow|love|fear|delight in|wait on|wait for|call on|call upon)\s+him\b/gi, '$1 Him');
  if (!options.godVoice) promise = promise.replace(/^he\b/, 'He');

  return capitaliseGod(`${lead}${promise}${join}${condition}.`).replace(/\bI\s+I\b/g, 'I').replace(/\s+,/g, ',');
}

// ---------------------------------------------------------------------------------------------
// The owner's readings file (`data/signal-readings.csv`)

export type ReadingStatus = 'approved' | 'draft' | 'write';
/** Who wrote the current `reading`: the rules, Claude (in a working session), or the owner. */
export type ReadingAuthor = 'rule' | 'claude' | 'owner';
const AUTHORS: readonly ReadingAuthor[] = ['rule', 'claude', 'owner'];

export interface ReadingRow {
  startVerseId: number;
  endVerseId: number;
  reference: string;
  reach: SignalReach;
  status: ReadingStatus;
  reading: string;
  /** The rule draft when the row was last generated, kept beside any wording chosen instead. */
  draft: string;
  draftedBy: ReadingAuthor;
  /** The verses the reading rests on when wider than the verse itself, e.g. "Deuteronomy 4:29-31". */
  basedOn: string;
}

const READING_HEADER = 'start_verse_id,end_verse_id,reference,reach,status,reading,draft,drafted_by,based_on';

export function parseReadingsCsv(csv: string): ReadingRow[] {
  const firstLine = (csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv).split(/\r?\n/, 1)[0] ?? '';
  if (firstLine.trim() !== READING_HEADER) throw new Error(`signal-readings: the header must be "${READING_HEADER}".`);
  return parseCsv(csv).map((r, i) => {
    const { start_verse_id: start, end_verse_id: end, reference, reach, status, reading, draft, drafted_by: by, based_on: basedOn } = r;
    const where = `signal-readings row ${i + 2}`;
    if (!REACHES.includes(reach as SignalReach)) throw new Error(`${where}: reach "${reach}" must be DIRECT, SHARED or TRUTH.`);
    if (status !== 'approved' && status !== 'draft' && status !== 'write') {
      throw new Error(`${where}: status "${status}" must be approved, draft or write.`);
    }
    if (status === 'approved' && (reading ?? '').trim() === '') throw new Error(`${where}: an approved row needs a reading.`);
    const draftedBy = ((by ?? '').trim() || 'rule') as ReadingAuthor;
    if (!AUTHORS.includes(draftedBy)) throw new Error(`${where}: drafted_by "${by}" must be rule, claude or owner.`);
    return {
      startVerseId: Number(start),
      endVerseId: Number(end),
      reference: reference ?? '',
      reach: reach as SignalReach,
      status,
      reading: (reading ?? '').trim(),
      draft: (draft ?? '').trim(),
      draftedBy,
      basedOn: (basedOn ?? '').trim(),
    };
  });
}

export function readingsCsv(rows: readonly ReadingRow[]): string {
  const cell = (value: string): string => `"${value.replace(/"/g, '""')}"`;
  const lines = [...rows]
    .sort((a, b) => a.startVerseId - b.startVerseId || a.endVerseId - b.endVerseId)
    .map((r) =>
      [String(r.startVerseId), String(r.endVerseId), r.reference, r.reach, r.status, r.reading, r.draft, r.draftedBy, r.basedOn]
        .map(cell)
        .join(','),
    );
  return [READING_HEADER, ...lines].join('\n') + '\n';
}

/**
 * Merge fresh rule drafts into the owner's file. Approved rows and rows written by Claude or the
 * owner keep their wording; only the `draft` column is refreshed. New verses arrive as `draft`
 * (rules wrote one) or `write` (a person must).
 */
export function mergeReadings(existing: readonly ReadingRow[], drafts: readonly ReadingRow[]): ReadingRow[] {
  const key = (r: { startVerseId: number; endVerseId: number }): string => `${r.startVerseId}-${r.endVerseId}`;
  const byKey = new Map(existing.map((r) => [key(r), r]));
  for (const d of drafts) {
    const current = byKey.get(key(d));
    if (current === undefined) {
      byKey.set(key(d), d);
    } else if (current.status === 'approved' || current.draftedBy !== 'rule') {
      byKey.set(key(d), { ...current, draft: d.draft });
    } else {
      // A rule row the owner has started editing keeps their wording; otherwise take the fresh draft.
      const edited = current.reading !== '' && current.reading !== current.draft;
      byKey.set(key(d), {
        ...current,
        draft: d.draft,
        reading: edited ? current.reading : d.draft,
        status: edited ? current.status : d.status,
        draftedBy: edited ? 'owner' : 'rule',
      });
    }
  }
  return [...byKey.values()];
}

// ---------------------------------------------------------------------------
// First lines for "A prayer to begin" (`data/opening-lines.csv`, owner decision 2026-12-02): written by
// Claude or the owner for one passage each; only approved rows ship.

export interface OpeningRow {
  startVerseId: number;
  endVerseId: number;
  reference: string;
  status: 'approved' | 'draft';
  opening: string;
  /** The prayer's own last sentence; empty for the shared ending. */
  closing: string;
}

const OPENING_HEADER = 'start_verse_id,end_verse_id,reference,status,opening,closing';

export function parseOpeningsCsv(csv: string): OpeningRow[] {
  const firstLine = (csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv).split(/\r?\n/, 1)[0] ?? '';
  if (firstLine.trim() !== OPENING_HEADER) throw new Error(`opening-lines: the header must be "${OPENING_HEADER}".`);
  return parseCsv(csv).map((r, i) => {
    const where = `opening-lines row ${i + 2}`;
    const { status } = r;
    const opening = (r.opening ?? '').trim();
    const closing = (r.closing ?? '').trim();
    if (status !== 'approved' && status !== 'draft') throw new Error(`${where}: status "${status}" must be approved or draft.`);
    // The app goes straight on with "I bring You …", so the line must be whole sentences.
    if (!/[.?!]["'”’]?$/.test(opening)) throw new Error(`${where}: the opening must end a sentence.`);
    if (closing !== '' && !/[.?!]$/.test(closing)) throw new Error(`${where}: the closing must end a sentence.`);
    return { startVerseId: Number(r.start_verse_id), endVerseId: Number(r.end_verse_id), reference: r.reference ?? '', status, opening, closing };
  });
}
