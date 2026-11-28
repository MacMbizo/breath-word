// Orville J. Nave, "Nave's Topical Bible" (public domain) via BibleData (Brady Stephenson, CC BY 4.0)
// → Scripture Signals commands, warnings and wisdom (SIG-SRC; owner-approved topic list 2026-11-29).
//
// `NavesTopicalDictionary.csv` rows are `section, subject, entry`; an entry is an outline:
//   -LABEL REFS             (top level)
//        -LABEL REFS        (each 5-space indent is one level deeper)
// with references in USFM book codes ("EXO 6:16-20; 1CH 6:3; 24"), where a bare number after ";"
// is a whole chapter. Only the owner-approved subtopics below become signals; Nave's wording is kept
// for the audit trail and the friendlier title is shown in the app.

import type { SignalCategory } from '@breath-and-word/core';

import { packSourceInvalid } from '../pack-common';
import { parseCsv } from './csv';
import { parseReferenceList, type VerseRange } from './references';

export const NAVE_SOURCE_ID = 'nave';

export interface NaveSelection {
  subject: string;
  /** Label prefixes from the top of the outline down, e.g. `['OTHER APOSTLES', 'PRECEPTS OF']`. */
  path: string[];
  category: SignalCategory;
  /** What the app shows for this group. */
  title: string;
}

/** The topics the owner approved on 2026-11-29 (SIG-SRC §2). */
export const APPROVED_NAVE_TOPICS: readonly NaveSelection[] = [
  { subject: 'COMMANDMENTS', path: ['PRECEPTS OF JESUS'], category: 'COMMAND', title: 'Commands of Jesus' },
  { subject: 'COMMANDMENTS', path: ['PRECEPTS OF PAUL'], category: 'COMMAND', title: 'Commands in the letters of Paul' },
  { subject: 'COMMANDMENTS', path: ['OTHER APOSTLES', 'PRECEPTS OF'], category: 'COMMAND', title: 'Commands in the letters of the other apostles' },
  { subject: 'OBEDIENCE', path: ['ENJOINED'], category: 'COMMAND', title: 'Calls to obey' },
  { subject: 'DUTY', path: ['OF MAN TO GOD'], category: 'COMMAND', title: 'Our duty to God' },
  { subject: 'DUTY', path: ['OF MAN TO MAN'], category: 'COMMAND', title: 'Our duty to others' },
  { subject: 'WICKED (PEOPLE)', path: ['WARNED'], category: 'WARNING', title: 'The wicked warned' },
  { subject: 'WICKED (PEOPLE)', path: ['PUNISHMENT OF'], category: 'WARNING', title: 'The punishment of the wicked' },
  { subject: 'DISOBEDIENCE TO GOD', path: ['DENUNCIATIONS AGAINST'], category: 'WARNING', title: 'Warnings against disobedience' },
  { subject: 'WISDOM', path: ['SPIRITUAL', 'UNCLASSIFIED SCRIPTURES RELATING TO'], category: 'WISDOM', title: 'Spiritual wisdom' },
  { subject: 'WISDOM', path: ['SPIRITUAL, FROM GOD'], category: 'WISDOM', title: 'Wisdom from God' },
];

interface OutlineNode {
  label: string;
  refs: string;
  children: OutlineNode[];
}

/** Where the reference list starts: the first USFM book code followed by a chapter number. */
const REFS_START = /\s((?:[1-3])?[A-Z]{2,3} \d[\s\S]*)$/;

function parseOutline(entry: string): OutlineNode[] {
  const root: OutlineNode = { label: '', refs: '', children: [] };
  const stack: { depth: number; node: OutlineNode }[] = [{ depth: -1, node: root }];
  for (const raw of entry.split(/\r?\n/)) {
    if (raw.trim().length === 0) continue;
    const depth = Math.floor((raw.length - raw.trimStart().length) / 5);
    const body = raw.trim().replace(/^-\s*/, '');
    const split = REFS_START.exec(body);
    const node: OutlineNode = {
      label: (split === null ? body : body.slice(0, split.index)).trim(),
      refs: split === null ? '' : (split[1] ?? '').trim(),
      children: [],
    };
    while ((stack[stack.length - 1]?.depth ?? -1) >= depth) stack.pop();
    stack[stack.length - 1]?.node.children.push(node);
    stack.push({ depth, node });
  }
  return root.children;
}

function labelMatches(label: string, prefix: string): boolean {
  const upper = label.toUpperCase().replace(/[.\s]+$/, '');
  return upper === prefix || [' ', '.', ','].some((follower) => upper.startsWith(prefix + follower));
}

export interface NaveGroup {
  selection: NaveSelection;
  /** Nave's own label path, for the audit trail. */
  naveLabel: string;
  ranges: VerseRange[];
}

export interface NaveParseResult {
  groups: NaveGroup[];
  unresolved: { topic: string; reference: string; reason: string }[];
}

/** Split "EXO 6:16-20; JOS 21:4,10; 24" into parts that each name their book. */
function referenceParts(refs: string): string[] {
  const parts: string[] = [];
  let book = '';
  for (const raw of refs.split(';')) {
    const part = raw.trim();
    if (part.length === 0) continue;
    // Usually a USFM code ("1CO"), but the data also writes some names out ("Jude 1:3").
    const named = /^((?:[1-3])?[A-Za-z]{2,})\s+\d/.exec(part);
    if (named !== null) book = named[1] ?? '';
    parts.push(named === null && book.length > 0 ? `${book} ${part}` : part);
  }
  return parts;
}

export function parseNaveSignals(
  csvText: string,
  chapterExtents: ReadonlyMap<string, number>,
  selections: readonly NaveSelection[] = APPROVED_NAVE_TOPICS,
): NaveParseResult {
  const subjects = new Map(parseCsv(csvText).map((row) => [row.subject?.trim() ?? '', row.entry ?? '']));
  const groups: NaveGroup[] = [];
  const unresolved: NaveParseResult['unresolved'] = [];

  for (const selection of selections) {
    const entry = subjects.get(selection.subject);
    if (entry === undefined) throw packSourceInvalid(`Nave: subject "${selection.subject}" not found.`);
    let nodes = parseOutline(entry);
    let node: OutlineNode | undefined;
    const labels: string[] = [];
    for (const segment of selection.path) {
      node = nodes.find((candidate) => labelMatches(candidate.label, segment));
      if (node === undefined) throw packSourceInvalid(`Nave: "${selection.subject} › ${selection.path.join(' › ')}" not found.`);
      labels.push(node.label);
      nodes = node.children;
    }
    if (node === undefined || node.refs.length === 0) {
      throw packSourceInvalid(`Nave: "${selection.subject} › ${selection.path.join(' › ')}" has no references.`);
    }

    const ranges: VerseRange[] = [];
    for (const part of referenceParts(node.refs)) {
      try {
        ranges.push(...parseReferenceList(part, { bareNumbersAfterSemicolon: 'chapters', chapterExtents }));
      } catch (error) {
        const reason = (error as { internalDetail?: string }).internalDetail ?? String(error);
        unresolved.push({ topic: selection.title, reference: part, reason });
      }
    }
    groups.push({ selection, naveLabel: `${selection.subject} › ${labels.join(' › ')}`, ranges });
  }
  return { groups, unresolved };
}
