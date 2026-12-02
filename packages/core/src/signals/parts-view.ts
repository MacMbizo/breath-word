// Scripture Signals — what the card shows for a split verse (D1 §4.7, canvas "Relevance").
//
//   1 · It says   each part under its party: the human party by name ("You", "His people",
//                 "A nation"), God always as "God"; a role word beneath; the specific asks and
//                 acts as chips when the part lists several.
//   2 · Then      the passage context line: who spoke, through whom, to whom.
//   3 · For me    the owner-approved reading, turned toward the reader (not Scripture text).
//
// Pure and shared by both apps, so mobile and desktop label every part the same way.

import type { SignalCard, SignalPartRole, SignalParty } from '../domain/types';
import { withPrayerFocus, type PrayerSignal } from '../prayer/prompt-templates';

export const SIGNAL_ROLE_LABELS: Record<SignalPartRole, string> = {
  DO: 'to do',
  SAY: 'to say',
  TRUST: 'to trust',
  BELIEVE: 'to believe',
  WHEN: 'when',
  WILL_DO: 'will do',
  HAS_DONE: 'has done',
  HAS_SAID: 'has said',
};

/** Shown under every "For me" line: the reading is the app's, the verse is Scripture. */
export const SIGNAL_READING_NOTE = 'A Breath & Word reading of the verse, not Scripture text.';

export interface SignalPartView {
  party: SignalParty;
  role: SignalPartRole;
  /** "God", or the human party's name ("You", "His people"); "When" for a circumstance. */
  label: string;
  /** "to trust", "will do"…; empty for a circumstance. */
  roleLabel: string;
  /** The part, exactly as the reader's translation has it. */
  text: string;
  /** The specific asks or acts when the part lists three or more ("humble themselves", "pray"…). */
  chips: string[];
}

/** The KJV's paragraph marks (¶) are typesetting, not words to read or pray. Split a verse first: offsets count them. */
export const withoutPilcrow = (words: string): string => words.replace(/¶\s*/g, '').trim();

/**
 * The parts of a card's verse in one translation, labelled for display; empty when shown whole.
 * `verseText` is the verse as the pack stores it (`¶` included), because the split's offsets count from there.
 */
export function signalPartsView(card: SignalCard, verseText: string, translationCode: string): SignalPartView[] {
  const parts = card.parts.filter((p) => p.translationCode === translationCode).sort((a, b) => a.seq - b.seq);
  if (parts.length < 2) return [];
  const humanLabel = card.context?.humanLabel ?? 'You';
  return parts.map((p) => {
    const text = withoutPilcrow(verseText.slice(p.startChar, p.endChar ?? verseText.length));
    const when = p.role === 'WHEN';
    return {
      party: p.party,
      role: p.role,
      label: p.party === 'GOD' ? 'God' : when ? 'When' : humanLabel,
      roleLabel: when ? '' : SIGNAL_ROLE_LABELS[p.role],
      text,
      chips: partChips(text),
    };
  });
}

const LEAD = /^[\s¶]*(?:(?:if|when|then|and|but|so|for|that)\s+)+/i;
const MODAL = /^(?:shall|will|shalt|wilt|may)\s+(?:(?:I|he|she|ye|you|they|we|thou)\s+)?/i;
/** A bare subject left over from the split ("my people", "ye", "the LORD"): not an ask or an act. */
const SUBJECT_ONLY = /^(?:(?:my|our|your|thy|his|their|the)\s+\w+|we|you|ye|they|he|she|I|thou)$/i;
const RELATIVE = /^(?:which|who|whom|that|whose)\b/i;

/**
 * "If my people, which are called by my name, shall humble themselves, and pray, and seek my face,
 * and turn from their wicked ways;" → humble themselves · pray · seek my face · turn from their
 * wicked ways. Words are kept as the translation has them. Too few or too long clauses → none.
 */
export function partChips(text: string): string[] {
  const clauses = text
    .replace(/[;:.,]+\s*$/, '')
    .split(/,\s*(?:and\s+)?|\s+and\s+/i)
    .map((c) => c.trim().replace(LEAD, '').replace(MODAL, '').trim())
    .filter((c) => c !== '' && !RELATIVE.test(c) && !SUBJECT_ONLY.test(c));
  if (clauses.length < 3 || clauses.some((c) => c.split(/\s+/).length > 6)) return [];
  return clauses;
}

const CATEGORIES: readonly string[] = ['PROMISE', 'COMMAND', 'WARNING', 'WISDOM'];
const ROLES = Object.keys(SIGNAL_ROLE_LABELS);

/**
 * A prayer signal passed through a route parameter (mobile "Pray this promise"), checked field by
 * field; anything malformed becomes `undefined` so the session opens as an ordinary prayer.
 */
export function parsePrayerSignal(json: string | undefined): PrayerSignal | undefined {
  if (json === undefined || json === '') return undefined;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as { category?: unknown; parts?: unknown; reading?: unknown; opening?: unknown; closing?: unknown; verse?: unknown; focus?: unknown };
  if (typeof v.category !== 'string' || !CATEGORIES.includes(v.category)) return undefined;
  const category = v.category as SignalCard['category'];
  const parts = Array.isArray(v.parts)
    ? v.parts.filter(
        (p): p is { party: SignalParty; role: SignalPartRole; label: string; text: string } =>
          typeof p === 'object' &&
          p !== null &&
          ((p as { party?: unknown }).party === 'HUMAN' || (p as { party?: unknown }).party === 'GOD') &&
          ROLES.includes(String((p as { role?: unknown }).role)) &&
          typeof (p as { label?: unknown }).label === 'string' &&
          typeof (p as { text?: unknown }).text === 'string',
      )
    : [];
  const signal: PrayerSignal = {
    category,
    ...(parts.length >= 2 ? { parts: parts.map((p) => ({ party: p.party, role: p.role, label: p.label, text: p.text })) } : {}),
    ...(typeof v.reading === 'string' && v.reading.trim() !== '' ? { reading: v.reading } : {}),
    ...(typeof v.opening === 'string' && v.opening.trim() !== '' ? { opening: v.opening } : {}),
    ...(typeof v.closing === 'string' && v.closing.trim() !== '' ? { closing: v.closing } : {}),
    ...(typeof v.verse === 'string' && v.verse.trim() !== '' ? { verse: v.verse } : {}),
  };
  return withPrayerFocus(signal, typeof v.focus === 'string' ? v.focus : undefined);
}

/** What "Pray this promise" carries from a card: its kind, its words, its labelled parts and what was written for it. */
export function prayerSignalFromCard(card: SignalCard, verseText: string, translationCode: string): PrayerSignal {
  const parts = signalPartsView(card, verseText, translationCode);
  const verse = withoutPilcrow(verseText);
  return {
    category: card.category,
    ...(parts.length > 0 ? { parts: parts.map((p) => ({ party: p.party, role: p.role, label: p.label, text: p.text })) } : {}),
    ...(card.reading !== null ? { reading: card.reading.reading } : {}),
    ...(card.opening !== null ? { opening: card.opening.opening } : {}),
    ...(card.opening !== null && card.opening.closing !== null ? { closing: card.opening.closing } : {}),
    ...(verse !== '' ? { verse } : {}),
  };
}
