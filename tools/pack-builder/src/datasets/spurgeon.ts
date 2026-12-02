// C. H. Spurgeon, "Faith's Checkbook" (1888/1889; public domain) → daily promises (A2 FR-505, SIG-SRC §1).
//
// Input is the CCEL plain-text edition: an "INDEX OF BIBLE VERSES USED" (`Gen. 3:15 -- Jan. 1`), then
// one entry per day:
//   Jan. 1 / TITLE IN CAPITALS / "quoted promise" Ref. / reflection paragraphs…
// The reflection is Spurgeon's own public-domain text and is kept verbatim (whitespace and the
// typewritten `--` dash normalized). CCEL's generated indexes after 31 December are not his text.
// The promise is kept as a REFERENCE; the reader shows it in the user's translation. The index is
// parsed too, so every entry's reference can be cross-checked against Spurgeon's own index.

import { packSourceInvalid } from '../pack-common';
import { parseReferenceList, type VerseRange } from './references';

export const SPURGEON_SOURCE_ID = 'spurgeon_checkbook';

export interface SpurgeonEntry {
  month: number;
  day: number;
  title: string;
  citation: string;
  ranges: VerseRange[];
  reflection: string;
}

export interface SpurgeonParseResult {
  entries: SpurgeonEntry[];
  /** `${month}-${day}` → citations Spurgeon's index lists for that day. */
  index: Map<string, string[]>;
  unresolved: { date: string; citation: string; reason: string }[];
}

const MONTHS: [RegExp, number][] = [
  [/^jan/i, 1],
  [/^feb/i, 2],
  [/^mar/i, 3],
  [/^apr/i, 4],
  [/^may/i, 5],
  [/^jun/i, 6],
  [/^jul/i, 7],
  [/^aug/i, 8],
  [/^sep/i, 9],
  [/^oct/i, 10],
  [/^nov/i, 11],
  [/^dec/i, 12],
];

function monthNumber(name: string): number | undefined {
  return MONTHS.find(([pattern]) => pattern.test(name))?.[1];
}

const DAY_HEADER = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})$/;
const INDEX_LINE = /^(.+?)\s+--\s+([A-Z][a-z]+)\.?\s+(\d{1,2})$/;

/** CCEL appends its own "Indexes" (scripture references and file links) after the last day. */
const BACK_MATTER = /^\s*(Indexes|References)\s*$/;

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** `charity; -- yes` → `charity; — yes`. */
const dashes = (text: string): string => text.replace(/--+/g, '—');

/** A reference at the very end of the paragraph: `… my name Ps. 91:14`. */
const TRAILING_REFERENCE = /((?:[1-3]|I{1,3})?\s?[A-Z][a-z]+\.?\s\d+:\d+(?:[-,]\s?\d+(?::\d+)?)*)\.?$/;

/**
 * Split a quoted promise paragraph into its citation: `"…heel." Gen. 3:15` → `Gen. 3:15`. A few
 * CCEL entries have an unbalanced quotation mark, so fall back to the reference that ends the line.
 */
function citationOf(paragraph: string): string | null {
  const text = squash(paragraph);
  const close = Math.max(text.lastIndexOf('"'), text.lastIndexOf('”'));
  const tail = close < 0 ? '' : text.slice(close + 1).trim().replace(/\.$/, '');
  if (tail.length > 0 && tail.length < 40) return tail;
  return TRAILING_REFERENCE.exec(text)?.[1]?.trim() ?? null;
}

function paragraphs(lines: string[]): string[] {
  const out: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.trim().length === 0) {
      if (current.length > 0) out.push(current.join(' '));
      current = [];
    } else {
      current.push(line.trim());
    }
  }
  if (current.length > 0) out.push(current.join(' '));
  return out;
}

export function parseFaithsCheckbook(text: string): SpurgeonParseResult {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const index = new Map<string, string[]>();
  const unresolved: SpurgeonParseResult['unresolved'] = [];

  const bodyStart = lines.findIndex((line) => /THE MONTH OF JANUARY/.test(line));
  if (bodyStart < 0) throw packSourceInvalid('Faith\'s Checkbook: "THE MONTH OF JANUARY" not found.');

  for (const raw of lines.slice(0, bodyStart)) {
    const match = INDEX_LINE.exec(raw.trim());
    if (match === null) continue;
    const month = monthNumber(match[2] ?? '');
    if (month === undefined) continue;
    const key = `${month}-${Number(match[3])}`;
    index.set(key, [...(index.get(key) ?? []), squash(match[1] ?? '')]);
  }

  const backMatter = lines.findIndex((line, at) => at > bodyStart && BACK_MATTER.test(line));
  const bodyEnd = backMatter < 0 ? lines.length : backMatter;

  const headers: { at: number; month: number; day: number }[] = [];
  lines.forEach((line, at) => {
    if (at <= bodyStart || at >= bodyEnd) return;
    const match = DAY_HEADER.exec(line.trim());
    const month = match === null ? undefined : monthNumber(match[1] ?? '');
    if (match !== null && month !== undefined) headers.push({ at, month, day: Number(match[2]) });
  });

  const entries: SpurgeonEntry[] = [];
  headers.forEach((header, i) => {
    const end = headers[i + 1]?.at ?? bodyEnd;
    const block = lines.slice(header.at + 1, end).filter((line) => !/^\s*_{10,}\s*$/.test(line) && !/THE MONTH OF/.test(line));
    const [title = '', promise = '', ...rest] = paragraphs(block);
    const date = `${header.month}/${header.day}`;
    const citation = citationOf(promise);
    if (citation === null) {
      unresolved.push({ date, citation: squash(promise).slice(0, 60), reason: 'no citation after the quotation' });
      return;
    }
    try {
      entries.push({
        month: header.month,
        day: header.day,
        title: squash(title).replace(/l(?=[A-Z])/g, 'I'), // one scanned "RlGHTEOUS"
        citation,
        ranges: parseReferenceList(citation),
        reflection: rest.map((p) => dashes(squash(p))).join('\n\n'),
      });
    } catch (error) {
      const reason = (error as { internalDetail?: string }).internalDetail ?? String(error);
      unresolved.push({ date, citation, reason });
    }
  });

  if (entries.length === 0) throw packSourceInvalid("Faith's Checkbook: no daily entries were found.");
  return { entries, index, unresolved };
}
