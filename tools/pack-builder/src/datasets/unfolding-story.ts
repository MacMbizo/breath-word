// FR-508 Unfolding Story: `data/unfolding-story.txt` (the order) + Theographic events (the dates) +
// Factbook places + OpenBible cross-references → `StoryEraInput[]`.
//
// The list says only what comes after what. A date is never typed by hand: it is the Theographic event
// that best matches the passage. A place must be one the passage itself mentions. A psalm placed in the
// story ("+") must have a title in the KJV and a cross-reference to the passage it sits under.

import { packSourceInvalid } from '../pack-common';
import type { CrossReferenceInput, FactbookEntityInput, StoryEraInput, StoryItemInput, StoryItemKind } from '../study-refs-pack';

import { parseReferenceList } from './references';
import { historicalYear, type AirtableRecord } from './theographic';

const KINDS: Readonly<Record<string, StoryItemKind>> = { '+': 'PSALM', '*': 'WRITING', '~': 'LETTER' };
const PSALMS = 19;
/** A life span says when a person lived, not when the passage happened. */
const NOT_A_MOMENT = /^Lifetime of /;
/** An event dates a passage only when it covers at least this much of it. */
const MIN_COVER = 0.5;

export interface StorySources {
  readonly events: readonly AirtableRecord[];
  readonly books: readonly AirtableRecord[];
  readonly verses: readonly AirtableRecord[];
  readonly entities: readonly FactbookEntityInput[];
  readonly crossReferences: readonly CrossReferenceInput[];
  /** Psalm number → its title in the KJV ("Maschil of David; A Prayer when he was in the cave."). */
  readonly psalmTitles: ReadonlyMap<number, string>;
}

interface StoryEvent {
  readonly title: string;
  readonly verses: ReadonlySet<number>;
  readonly startYear: number;
  readonly endYear: number;
}

/** The list is typed with straight quotes; readers see “these” and ’. */
function typographic(text: string): string {
  return text.replace(/"([^"]*)"/g, '“$1”').replace(/'/g, '’');
}

/** Astronomical start year and end year ("40Y" from -1054 → -1054…-1014). */
function eventYears(fields: Record<string, unknown>): { start: number; end: number } | null {
  const start = /^-?\d+/.exec(String(fields.startDate ?? ''))?.[0];
  if (start === undefined) return null;
  const years = /^(\d+)Y$/.exec(String(fields.duration ?? ''))?.[1];
  return { start: Number(start), end: Number(start) + Number(years ?? 0) };
}

export function parseUnfoldingStory(list: string, sources: StorySources): StoryEraInput[] {
  const verseIdByRecord = new Map<string, number>();
  const chapterExtents = new Map<string, number>();
  for (const record of sources.verses) {
    const id = Number(record.fields.verseID);
    if (!Number.isFinite(id)) continue;
    verseIdByRecord.set(record.id, id);
    const key = `${Math.floor(id / 1e6)}:${Math.floor(id / 1e3) % 1e3}`;
    chapterExtents.set(key, Math.max(chapterExtents.get(key) ?? 0, id % 1e3));
  }
  const allVerses = [...verseIdByRecord.values()].sort((a, b) => a - b);

  const events: StoryEvent[] = sources.events.flatMap((record) => {
    const years = eventYears(record.fields);
    const links = Array.isArray(record.fields.verses) ? (record.fields.verses as string[]) : [];
    const title = String(record.fields.title ?? '');
    if (years === null || NOT_A_MOMENT.test(title)) return [];
    const verses = new Set(links.flatMap((link) => verseIdByRecord.get(link) ?? []));
    return [{ title, verses, startYear: years.start, endYear: years.end }];
  });
  const writtenIn = new Map<number, number>();
  for (const { fields } of sources.books) {
    if (fields.yearWritten !== undefined) writtenIn.set(Number(fields.bookOrder), Number(fields.yearWritten));
  }

  const eras: (StoryEraInput & { items: StoryItemInput[] })[] = [];
  const used = new Map<number, string>();
  /** Everything wrong with the list, reported together so it can be corrected in one go. */
  const problems: string[] = [];
  let anchor: StoryItemInput | null = null;

  list.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const at = `unfolding-story line ${index + 1}`;
    if (line.startsWith('@')) {
      const [eraId, title, shortTitle] = line.slice(1).split('|').map((part) => part.trim());
      if (!eraId || !title || !shortTitle) throw packSourceInvalid(`${at}: an era needs an id, a title and a short label.`);
      eras.push({ eraId, title, shortTitle, items: [] });
      anchor = null;
      return;
    }
    const era = eras.at(-1);
    if (era === undefined) throw packSourceInvalid(`${at}: a passage comes before the first era.`);

    const kind = KINDS[line[0]!] ?? 'STORY';
    const [ref = '', title = '', ...rest] = (kind === 'STORY' ? line : line.slice(1)).split('|').map((part) => part.trim());
    const rawNote = rest.find((part) => part.startsWith('!'))?.slice(1).trim();
    const note = rawNote === undefined ? undefined : typographic(rawNote);
    const namedEvent = rest.find((part) => part.startsWith('='))?.slice(1).trim();
    const placeName = rest.find((part) => part !== '' && !/^[!=]/.test(part));
    const ranges = parseReferenceList(ref, { chapterExtents });
    const start = ranges[0]?.start;
    const end = ranges.at(-1)?.end;
    if (start === undefined || end === undefined || title === '') throw packSourceInvalid(`${at}: "${line}" needs a passage and a title.`);

    const passage = allVerses.filter((id) => id >= start && id <= end);
    if (passage[0] !== start || passage.at(-1) !== end) problems.push(`${at}: "${ref}" is not a passage of the Bible.`);
    for (const id of passage) {
      const earlier = used.get(id);
      if (earlier !== undefined && earlier !== ref) {
        problems.push(`${at}: "${ref}" repeats verses of "${earlier}".`);
        break;
      }
      used.set(id, ref);
    }

    const place =
      placeName === undefined
        ? undefined
        : sources.entities
            .filter((e) => e.entityType === 'place' && e.latitude !== undefined && [e.name, ...(e.aliases ?? [])].includes(placeName))
            .map((e) => ({ id: e.entityId, hits: e.verseIds.filter((id) => id >= start && id <= end).length }))
            .sort((a, b) => b.hits - a.hits)[0];
    if (placeName !== undefined && (place === undefined || place.hits === 0)) {
      const named = sources.entities
        .filter((e) => e.entityType === 'place' && e.latitude !== undefined && e.verseIds.some((id) => id >= start && id <= end))
        .map((e) => e.name);
      problems.push(`${at}: "${ref}" does not mention a located place "${placeName}"; it mentions: ${named.join(', ') || 'none'}.`);
    }

    const item: StoryItemInput = {
      title: typographic(title),
      kind,
      startVerseId: start,
      endVerseId: end,
      ...(place !== undefined && place.hits > 0 ? { placeEntityId: place.id } : {}),
      ...(note !== undefined ? { note } : {}),
    };

    if (kind === 'PSALM') {
      const psalm = Math.floor(start / 1e3) % 1e3;
      const psalmTitle = Math.floor(start / 1e6) === PSALMS ? sources.psalmTitles.get(psalm) : undefined;
      if (psalmTitle === undefined) problems.push(`${at}: "${ref}" has no title of its own, so nothing places it here.`);
      const under = anchor;
      const linked =
        under !== null &&
        sources.crossReferences.some(
          (x) => x.fromVerseId === start && (x.votes ?? 0) > 0 && x.toStartVerseId <= under.endVerseId && (x.toEndVerseId ?? x.toStartVerseId) >= under.startVerseId,
        );
      if (under === null || !linked) {
        problems.push(`${at}: no cross-reference ties "${ref}" to the passage above it.`);
        return;
      }
      if (psalmTitle !== undefined) item.placedBy = psalmTitle;
      // A psalm happens where and when the moment it belongs to happens.
      if (under.startYear !== undefined) Object.assign(item, { startYear: under.startYear, endYear: under.endYear, dateBasis: under.dateBasis });
      if (under.placeEntityId !== undefined) item.placeEntityId = under.placeEntityId;
    } else if (namedEvent !== undefined) {
      const event = events.find((e) => e.title === namedEvent);
      if (event !== undefined) Object.assign(item, { startYear: historicalYear(event.startYear), endYear: historicalYear(event.endYear), dateBasis: event.title });
      else if (namedEvent !== 'none') problems.push(`${at}: Theographic has no event "${namedEvent}".`);
    } else if (kind === 'LETTER') {
      const year = writtenIn.get(Math.floor(start / 1e6));
      if (year !== undefined) Object.assign(item, { startYear: year, endYear: year, dateBasis: 'Year written' });
    } else {
      const best = bestEvent(events, passage);
      if (best !== null) {
        Object.assign(item, { startYear: historicalYear(best.startYear), endYear: historicalYear(best.endYear), dateBasis: best.title });
        const parallels = parallelAccounts(best, passage);
        if (parallels.length > 0) item.parallels = parallels;
      }
    }
    if (kind === 'STORY') anchor = item;
    era.items.push(item);
  });
  if (problems.length > 0) throw packSourceInvalid(problems.join('\n'));
  return eras;
}

/** The event whose verses match the passage most closely (shared verses over all verses of both). */
function bestEvent(events: readonly StoryEvent[], passage: readonly number[]): StoryEvent | null {
  let best: StoryEvent | null = null;
  let bestScore = 0;
  for (const event of events) {
    const shared = passage.reduce((n, id) => n + (event.verses.has(id) ? 1 : 0), 0);
    const score = shared / (event.verses.size + passage.length - shared);
    if (shared / passage.length >= MIN_COVER && score > bestScore) {
      best = event;
      bestScore = score;
    }
  }
  return best;
}

/** The other Gospels' accounts of the same event, when the passage is most of one Gospel's account. */
function parallelAccounts(event: StoryEvent, passage: readonly number[]): { startVerseId: number; endVerseId: number }[] {
  const book = Math.floor(passage[0]! / 1e6);
  if (book < 40 || book > 43) return [];
  const own = [...event.verses].filter((id) => Math.floor(id / 1e6) === book);
  const within = new Set(passage);
  if (own.length === 0 || own.filter((id) => within.has(id)).length / Math.max(own.length, passage.length) < 0.6) return [];
  const out: { startVerseId: number; endVerseId: number }[] = [];
  for (const id of [...event.verses].sort((a, b) => a - b)) {
    const other = Math.floor(id / 1e6);
    if (other === book || other < 40 || other > 43) continue;
    const last = out.at(-1);
    const continues =
      last !== undefined &&
      (id === last.endVerseId + 1 || (id % 1e3 === 1 && Math.floor(id / 1e3) === Math.floor(last.endVerseId / 1e3) + 1));
    if (continues) last.endVerseId = id;
    else out.push({ startVerseId: id, endVerseId: id });
  }
  return out;
}
