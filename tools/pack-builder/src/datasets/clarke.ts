// Samuel Clarke, "A Collection of the Promises of Scripture, under their Proper Heads" → Scripture
// Signals headings + promise references (SIG-SRC §1; A2 FR-501 / FR-503).
//
// Input is the reformatted HTML edition ("Precious Bible Promises", Tom Stewart, 2009, from the
// public-domain text; whatsaiththescripture.com), whose structure is:
//   PART ONE … / CHAPTER n TITLE / "n. SECTION TITLE" / SUB-HEADING (capitals) / "quote" (Ref).
// Only the HEADINGS and the REFERENCES are kept: the reader shows each verse in the user's own
// translation. Everything Clarke lists is a promise (Part Two lists promises attached to duties).

import { packSourceInvalid } from '../pack-common';
import { parseReferenceList, type VerseRange } from './references';

export const CLARKE_SOURCE_ID = 'clarke';

export interface ClarkeHeading {
  headingId: string;
  parentId: string | null;
  title: string;
  sortOrder: number;
}

export interface ClarkeEntry {
  headingId: string;
  /** 1-based order of the entry within the whole book. */
  entrySeq: number;
  ranges: VerseRange[];
  /** The citation as printed, for the audit trail. */
  citation: string;
}

export interface ClarkeParseResult {
  headings: ClarkeHeading[];
  entries: ClarkeEntry[];
  /** Citations that could not be read with certainty (reported, never guessed). */
  unresolved: { citation: string; heading: string; reason: string }[];
}

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ', apos: "'", '#39': "'" };

function htmlToLines(html: string): string[] {
  const text = html
    .replace(/\r\n?|\n/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/\(Table\s+of\s+Contents\)/gi, ' ');
  return text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim());
}

const ORDINALS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4 };

function titleCase(upper: string): string {
  const small = new Set(['and', 'of', 'the', 'to', 'in', 'on', 'for', 'from', 'with', 'upon', 'a', 'an', 'that', 'unto', 'at', 'by']);
  return upper
    .toLowerCase()
    .split(' ')
    .map((word, i) => (i > 0 && small.has(word) ? word : word.replace(/^[a-z]/, (c) => c.toUpperCase())))
    .join(' ')
    .replace(/\bGod's\b/gi, "God's")
    .replace(/\b(lord|christ|god|holy ghost|spirit|israel|sabbath)\b/gi, (w) => w.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase()));
}

function isCapitals(line: string): boolean {
  return /[A-Z]/.test(line) && !/[a-z]/.test(line) && !line.startsWith('"');
}

/** Parse the reformatted Clarke HTML. Throws if the book's skeleton is not found. */
export function parseClarkePromises(html: string): ClarkeParseResult {
  const lines = htmlToLines(html);
  // "PART ONE" also opens the two tables of contents; the body starts at the last one.
  let startAt = -1;
  lines.forEach((line, index) => {
    if (/^PART ONE\b/.test(line)) startAt = index;
  });
  if (startAt < 0) throw packSourceInvalid('Clarke: "PART ONE" not found.');

  const headings: ClarkeHeading[] = [];
  const entries: ClarkeEntry[] = [];
  const unresolved: ClarkeParseResult['unresolved'] = [];
  const childCount = new Map<string | null, number>();

  let part: ClarkeHeading | null = null;
  let chapter: ClarkeHeading | null = null;
  let section: ClarkeHeading | null = null;
  let sub: ClarkeHeading | null = null;
  let entrySeq = 0;
  let pendingSectionNumber: string | null = null;

  const add = (parent: ClarkeHeading | null, idSuffix: string, title: string): ClarkeHeading => {
    const parentId = parent?.headingId ?? null;
    const order = (childCount.get(parentId) ?? 0) + 1;
    childCount.set(parentId, order);
    const heading: ClarkeHeading = {
      headingId: parent === null ? `${CLARKE_SOURCE_ID}:${idSuffix}` : `${parent.headingId}.${idSuffix}`,
      parentId,
      title: titleCase(title),
      sortOrder: order,
    };
    headings.push(heading);
    return heading;
  };

  for (let i = startAt; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.length === 0) continue;
    if (/^APPENDIX\b/i.test(line)) break;

    const partMatch = /^PART (ONE|TWO|THREE|FOUR)\b\s*(.*)$/.exec(line);
    if (partMatch !== null) {
      const number = ORDINALS[partMatch[1] ?? ''] ?? 0;
      let title = partMatch[2] ?? '';
      // "PART ONE BLESSINGS … CHAPTER 1 …" can share a line: split the chapter off.
      const chapterInside = /^(.*?)\s*\bCHAPTER\s+\d+\b/i.exec(title);
      if (chapterInside !== null) {
        lines.splice(i + 1, 0, title.slice((chapterInside[1] ?? '').length).trim());
        title = chapterInside[1] ?? '';
      }
      if (title.length === 0 && isCapitals(lines[i + 1] ?? '')) {
        title = lines[i + 1] ?? '';
        i += 1;
      }
      part = add(null, `p${number}`, title.length > 0 ? title : `Part ${partMatch[1]}`);
      chapter = section = sub = null;
      continue;
    }

    const chapterMatch = /^CHAPTER\s+(\d+)\s*(.*)$/i.exec(line);
    if (chapterMatch !== null) {
      if (part === null) throw packSourceInvalid(`Clarke: chapter before any part ("${line}").`);
      let rest = chapterMatch[2] ?? '';
      const sectionInside = /^(.*?)\s+(\d+\.\s+[A-Z].*)$/.exec(rest);
      if (sectionInside !== null) {
        lines.splice(i + 1, 0, sectionInside[2] ?? '');
        rest = sectionInside[1] ?? '';
      }
      if (rest.length === 0) {
        rest = lines[i + 1] ?? '';
        i += 1;
      }
      chapter = add(part, `c${chapterMatch[1]}`, rest);
      section = sub = null;
      continue;
    }

    const numbered = /^(\d+)\.\s*(.*)$/.exec(line);
    if (numbered !== null && (numbered[2] === '' || isCapitals(numbered[2] ?? ''))) {
      if ((numbered[2] ?? '') === '') {
        pendingSectionNumber = numbered[1] ?? null;
        continue;
      }
      const parent = chapter ?? part;
      section = add(parent, `s${numbered[1]}`, numbered[2] ?? '');
      sub = null;
      continue;
    }
    if (pendingSectionNumber !== null && isCapitals(line)) {
      section = add(chapter ?? part, `s${pendingSectionNumber}`, line);
      pendingSectionNumber = null;
      sub = null;
      continue;
    }

    if (isCapitals(line) && line.length < 90) {
      const parent = section ?? chapter ?? part;
      sub = add(parent, `u${(childCount.get(parent?.headingId ?? null) ?? 0) + 1}`, line);
      continue;
    }

    const cite = /^["“].*\(([^()]+)\)\.?$/.exec(line);
    if (cite !== null) {
      const heading = sub ?? section ?? chapter ?? part;
      if (heading === null) continue;
      const citation = (cite[1] ?? '').trim();
      entrySeq += 1;
      try {
        entries.push({ headingId: heading.headingId, entrySeq, ranges: parseReferenceList(citation), citation });
      } catch (error) {
        const reason = error instanceof Error && 'internalDetail' in error ? String((error as { internalDetail: unknown }).internalDetail) : String(error);
        unresolved.push({ citation, heading: heading.title, reason });
      }
    }
  }

  if (entries.length === 0) throw packSourceInvalid('Clarke: no promise entries were found.');
  return { headings, entries, unresolved };
}
