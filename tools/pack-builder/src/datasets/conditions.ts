// "Your part" / "His promise" (D1 §4.7; rule approved by the owner 2026-11-28, SIG-SRC gap 4).
//
// The compilations list whole verses. A verse is split ONLY where the sentence itself is
// conditional, by a deterministic rule applied to the exact text a translation pack shows:
//   IF_CLAUSE              "If we confess our sins, | he is faithful and just to forgive us…"
//                          "If my people … turn from their wicked ways; | then will I hear…"
//   IMPERATIVE_AND_PROMISE "In all thy ways acknowledge him, | and he shall direct thy paths."
// Anything else stays a whole verse. Every split is listed for a person to review before release,
// and the app labels it as shown by the sentence.

export type ConditionRule = 'IF_CLAUSE' | 'IMPERATIVE_AND_PROMISE';

export interface ConditionSplit {
  /** The condition is `text.slice(0, endChar)`; the promise is the rest. */
  endChar: number;
  rule: ConditionRule;
}

const SUBJECT = String.raw`(?:I|he|she|ye|you|thou|they|we|it|the LORD|God|his|thy|your|there|so|all)`;
const MODAL = /\b(?:shall|will|wilt|shalt|is|are|hath|has|may|can|be)\b/i;
const IF_START = /^(?:(?:and|but|for|now|therefore|yea)\s+)?if\b/i;
/** After the if-clause: "then …", or a subject that a modal verb follows. */
const MAIN_CLAUSE = new RegExp(String.raw`^\s*(?:then\b|${SUBJECT}\b)`, 'i');
// The promise follows straight on: "…, and he shall…" within the same clause (no comma in between).
const AND_PROMISE = new RegExp(String.raw`[,;:]\s+(?:and|so|then)\s+(?:${SUBJECT})\b[^.?!;:,]{0,40}?\b(?:shall|will|wilt|shalt)\b`, 'i');

/** Split a single verse's text, or return null when the sentence is not plainly conditional. */
export function splitCondition(text: string): ConditionSplit | null {
  const trimmed = text.trimEnd();
  if (IF_START.test(trimmed)) {
    for (let i = 0; i < trimmed.length; i += 1) {
      const char = trimmed[i];
      if (char !== ',' && char !== ';' && char !== ':') continue;
      const rest = trimmed.slice(i + 1);
      if (MAIN_CLAUSE.test(rest) && (/^\s*then\b/i.test(rest) || MODAL.test(rest.slice(0, 60)))) {
        return i + 1 >= 8 && rest.trim().length >= 8 ? { endChar: i + 1, rule: 'IF_CLAUSE' } : null;
      }
    }
    return null;
  }
  const match = AND_PROMISE.exec(trimmed);
  if (match === null || match.index < 10) return null;
  // The first half must be a command, not itself a promise or a statement ("And I will make…",
  // "He that overcometh shall…", "it is…"): reject it when it already carries such a verb.
  const condition = trimmed.slice(0, match.index);
  if (STATEMENT_VERB.test(condition) || condition.includes('?') || STATEMENT_START.test(condition)) return null;
  return { endChar: match.index + 1, rule: 'IMPERATIVE_AND_PROMISE' };
}

const STATEMENT_VERB = /\b(?:shall|will|wilt|shalt|am|is|are|art|was|wast|were|hath|hast|has|have|loved|said)\b/i;
/** A command does not open with a subject ("For I the LORD love…", "The fear of the LORD…"). */
const STATEMENT_START = /^[\s¶]*(?:(?:and|but|for|or|now|then|even)\s+)?(?:I|he|she|thou|they|we|it|there|the|a|an|that|since|though|as|like|made)\b/i;

export interface ConditionRow {
  translationCode: string;
  verseId: number;
  text: string;
  split: ConditionSplit;
}

/** One line per split for the owner's review (CSV: translation, reference id, rule, your part, his promise). */
export function conditionReviewCsv(rows: readonly ConditionRow[]): string {
  const cell = (value: string): string => `"${value.replace(/"/g, '""')}"`;
  const lines = rows.map((row) =>
    [row.translationCode, String(row.verseId), row.split.rule, row.text.slice(0, row.split.endChar).trim(), row.text.slice(row.split.endChar).trim()]
      .map(cell)
      .join(','),
  );
  return ['translation,verse_id,rule,your_part,his_promise', ...lines].join('\n') + '\n';
}
