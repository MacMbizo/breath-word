// Raw open datasets → normalized pack sources (B4 §4.6 "parse" step; plan unit P3-09).
//
//   parse-datasets exegesis   --tagnt <file>… --tahot <file>… --tbesg <file> --tbesh <file> --out <json>
//   parse-datasets study-refs --openbible <cross_references.txt> --theographic <dir> --out <json>
//   parse-datasets signals    --clarke <clarke.html> --out <json>
//
// Then build with `pack-builder --source <json> --out <dir>`. Licence + attribution text is fixed
// here, per B5: STEPBible is CC BY 4.0 (credit "STEPBible.org / Tyndale House, Cambridge" + licence
// link); OpenBible.info is CC BY 4.0; Theographic is CC BY-SA 4.0, so the study_refs pack is BY-SA.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { parseOpenBibleCrossReferences } from './datasets/openbible';
import { chapterExtents, defaultReadingPlans } from './datasets/reading-plans';
import { parseStepLexicon, parseStepTaggedText } from './datasets/stepbible';
import { parseTheographic } from './datasets/theographic';
import { missingFromStory, parseUnfoldingStory, type StorySources } from './datasets/unfolding-story';
import { DatabaseSync } from './node-sqlite';
import { packSourceInvalid } from './pack-common';
import { EXEGESIS_PACK_ID, type ExegesisPackSource } from './exegesis-pack';
import { readingsCsv } from './datasets/signal-parts';
import { partsReviewCsv, studySignalsSourceFromFiles } from './signals-source';
import { STUDY_REFS_PACK_ID, type StudyRefsPackSource } from './study-refs-pack';

export const STEPBIBLE_ATTRIBUTION =
  'Original-language data from STEPBible.org / Tyndale House, Cambridge (TAGNT, TAHOT, TBESG, TBESH), ' +
  'licensed CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/';

export const STUDY_REFS_ATTRIBUTION =
  'Cross-references from OpenBible.info (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). ' +
  'People, places and story dates from Theographic Bible Metadata by Robert Rouse (CC BY-SA 4.0), with summaries ' +
  "from Easton's Bible Dictionary (public domain). This pack is shared under CC BY-SA 4.0 (ShareAlike) — " +
  'https://creativecommons.org/licenses/by-sa/4.0/';

const read = (path: string): string => readFileSync(path, 'utf8');

export interface ExegesisDatasetFiles {
  tagnt: string[];
  tahot: string[];
  tbesg?: string;
  tbesh?: string;
}

export function exegesisSourceFromFiles(
  files: ExegesisDatasetFiles,
  contentVersion: string,
  builtAt: string,
): { source: ExegesisPackSource; skippedVariantWords: number } {
  const parts = [
    ...files.tagnt.map((path) => parseStepTaggedText(read(path), 'greek')),
    ...files.tahot.map((path) => parseStepTaggedText(read(path), 'hebrew')),
  ];
  const lexicon = [
    ...(files.tbesg !== undefined ? parseStepLexicon(read(files.tbesg), 'greek') : []),
    ...(files.tbesh !== undefined ? parseStepLexicon(read(files.tbesh), 'hebrew') : []),
  ];
  return {
    source: {
      metadata: {
        packId: EXEGESIS_PACK_ID,
        packType: 'EXEGESIS',
        contentVersion,
        displayName: 'STEPBible Interlinear & Lexicons',
        licenseSpdx: 'CC-BY-4.0',
        attributionText: STEPBIBLE_ATTRIBUTION,
        builtAt,
      },
      versificationMaps: parts.flatMap((part) => part.versificationMaps),
      tokens: parts.flatMap((part) => part.tokens),
      lexicon,
    },
    skippedVariantWords: parts.reduce((sum, part) => sum + part.skippedVariantWords, 0),
  };
}

export function studyRefsSourceFromFiles(
  openBiblePath: string | undefined,
  theographicDir: string | undefined,
  contentVersion: string,
  builtAt: string,
  /** FR-508: the order (`data/unfolding-story.txt`) and a KJV translation pack for the psalm titles and quotations. */
  storyFiles?: { readonly list: string; readonly kjvPack: string },
): StudyRefsPackSource {
  const crossReferences = openBiblePath !== undefined ? parseOpenBibleCrossReferences(read(openBiblePath)) : [];
  let entities: StudyRefsPackSource['entities'] = [];
  let readingPlans: StudyRefsPackSource['readingPlans'] = [];
  let story: StudyRefsPackSource['story'] = [];
  if (theographicDir !== undefined) {
    const verses = JSON.parse(read(join(theographicDir, 'verses.json'))) as {
      id: string;
      fields: Record<string, unknown>;
    }[];
    entities = parseTheographic({
      people: JSON.parse(read(join(theographicDir, 'people.json'))),
      places: JSON.parse(read(join(theographicDir, 'places.json'))),
      verses,
    });
    // Chapter lengths for the FR-104 plans come from the same canonical verse list.
    readingPlans = defaultReadingPlans(
      chapterExtents(verses.map((verse) => Number(verse.fields.verseID)).filter((id) => Number.isFinite(id))),
    );
    if (storyFiles !== undefined) {
      story = parseUnfoldingStory(read(storyFiles.list), {
        events: JSON.parse(read(join(theographicDir, 'events.json'))),
        books: JSON.parse(read(join(theographicDir, 'books.json'))),
        verses,
        entities,
        crossReferences,
        ...kjvFromPack(storyFiles.kjvPack),
      });
      const missing = missingFromStory(story, verses.map((verse) => Number(verse.fields.verseID)).filter((id) => Number.isFinite(id)));
      if (missing.length > 0) {
        throw packSourceInvalid(`Not in the story: ${missing.map(({ start, end }) => `${start}-${end}`).join(', ')}`);
      }
    }
  }
  return {
    metadata: {
      packId: STUDY_REFS_PACK_ID,
      packType: 'STUDY_REFS',
      contentVersion,
      displayName: 'Passage Guide & Factbook',
      licenseSpdx: entities.length > 0 ? 'CC-BY-SA-4.0' : 'CC-BY-4.0',
      attributionText: STUDY_REFS_ATTRIBUTION,
      builtAt,
    },
    crossReferences,
    entities,
    readingPlans,
    story,
  };
}

/** The psalms' own titles, stored as a heading on verse 1 of each titled psalm. */
function kjvFromPack(path: string): Pick<StorySources, 'psalmTitles' | 'verseText'> {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = db.prepare('SELECT chapter, content_json FROM verses WHERE book_number = 19 AND verse = 1').all() as {
      chapter: number;
      content_json: string;
    }[];
    const psalmTitles = new Map(
      rows.flatMap((row) => {
        const heading = (JSON.parse(row.content_json) as { type: string; text?: string }[]).find((node) => node.type === 'heading');
        return heading?.text === undefined ? [] : [[row.chapter, heading.text.trim()] as const];
      }),
    );
    const text = db.prepare('SELECT canonical_verse_id AS id, plain_text AS words FROM verses').all() as { id: number; words: string }[];
    return { psalmTitles, verseText: new Map(text.map((row) => [row.id, row.words])) };
  } finally {
    db.close();
  }
}

const USAGE = `Usage:
  parse-datasets exegesis   --tagnt <file> [--tagnt <file>…] --tahot <file> [--tahot <file>…]
                            [--tbesg <file>] [--tbesh <file>] --out <source.json> [--content-version <v>]
  parse-datasets study-refs [--openbible <cross_references.txt>] [--theographic <dir>]
                            [--story <unfolding-story.txt> --kjv-pack <trans_kjv.sqlite>]
                            --out <source.json> [--content-version <v>]
  parse-datasets signals    --clarke <clarke.html> [--spurgeon <checkbook.txt>]
                            [--nave <NavesTopicalDictionary.csv> --verses <translation.json.gz>]
                            [--commandments <BibleData-Commandments.csv>] [--condition-pack <trans.sqlite>…]
                            [--contexts <passage-contexts.json>] [--overrides <signal-parts-overrides.json>]
                            [--readings <signal-readings.csv>  (read, then updated in place with new drafts)]
                            [--openings <opening-lines.csv>]
                            [--circumstances <circumstances.json>  (FR-503 "Promises for when I'm…")]
                            --out <source.json> [--content-version <v>]
`;

export function main(argv: readonly string[]): void {
  const [command, ...rest] = argv;
  const multi = new Map<string, string[]>();
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i];
    const value = rest[i + 1];
    if (flag?.startsWith('--') === true && value !== undefined) {
      multi.set(flag, [...(multi.get(flag) ?? []), value]);
    }
  }
  const one = (flag: string): string | undefined => multi.get(flag)?.[0];
  const out = one('--out');
  const contentVersion = one('--content-version') ?? '1.0.0';
  const builtAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  if (out === undefined || (command !== 'exegesis' && command !== 'study-refs' && command !== 'signals')) {
    process.stdout.write(USAGE);
    process.exitCode = 1;
    return;
  }

  if (command === 'exegesis') {
    const { source, skippedVariantWords } = exegesisSourceFromFiles(
      {
        tagnt: multi.get('--tagnt') ?? [],
        tahot: multi.get('--tahot') ?? [],
        ...(one('--tbesg') !== undefined ? { tbesg: one('--tbesg')! } : {}),
        ...(one('--tbesh') !== undefined ? { tbesh: one('--tbesh')! } : {}),
      },
      contentVersion,
      builtAt,
    );
    writeFileSync(out, JSON.stringify(source));
    process.stdout.write(
      `parse-datasets: ${source.tokens.length} tokens, ${source.lexicon.length} lexicon entries, ` +
        `${source.versificationMaps.length} versification maps (${skippedVariantWords} non-NA variant words skipped) -> ${out}\n`,
    );
    return;
  }

  if (command === 'signals') {
    const clarke = one('--clarke');
    if (clarke === undefined) {
      process.stdout.write(USAGE);
      process.exitCode = 1;
      return;
    }
    const spurgeon = one('--spurgeon');
    const readingsPath = one('--readings');
    const { source, unresolved, partRows, readings, circumstanceStatus } = studySignalsSourceFromFiles(
      {
        clarkeHtml: clarke,
        ...(spurgeon !== undefined ? { spurgeonText: spurgeon } : {}),
        ...(one('--nave') !== undefined ? { naveCsv: one('--nave')! } : {}),
        ...(one('--verses') !== undefined ? { versesJson: one('--verses')! } : {}),
        ...(one('--commandments') !== undefined ? { commandmentsCsv: one('--commandments')! } : {}),
        conditionPacks: multi.get('--condition-pack') ?? [],
        ...(one('--contexts') !== undefined ? { contextsJson: one('--contexts')! } : {}),
        ...(one('--overrides') !== undefined ? { overridesJson: one('--overrides')! } : {}),
        ...(readingsPath !== undefined && existsSync(readingsPath) ? { readingsCsv: readingsPath } : {}),
        ...(one('--openings') !== undefined ? { openingsCsv: one('--openings')! } : {}),
        ...(one('--circumstances') !== undefined ? { circumstancesJson: one('--circumstances')! } : {}),
      },
      contentVersion,
      builtAt,
    );
    writeFileSync(out, JSON.stringify(source));
    process.stdout.write(
      `parse-datasets: ${source.headings.length} headings, ${source.signals.length} signals, ` +
        `${source.collections?.length ?? 0} collections, ${source.dailyPromises?.length ?? 0} daily promises -> ${out}\n`,
    );
    for (const miss of unresolved) process.stdout.write(`  check: ${miss}\n`);
    if (source.openings !== undefined) process.stdout.write(`parse-datasets: ${source.openings.length} approved opening lines (FR-504)\n`);
    if (circumstanceStatus !== null) {
      process.stdout.write(
        `parse-datasets: ${source.circumstances?.length ?? 0} circumstances (FR-503)` +
          (circumstanceStatus === 'approved' ? '\n' : ` — table status "${circumstanceStatus}", not yet approved by the owner\n`),
      );
    }
    if (partRows.length > 0) {
      const review = `${out}.parts-review.csv`;
      writeFileSync(review, partsReviewCsv(partRows));
      process.stdout.write(`parse-datasets: ${partRows.length} split verses (parts, roles, context) to review -> ${review}\n`);
    }
    if (readingsPath !== undefined && readings.length > 0) {
      writeFileSync(readingsPath, readingsCsv(readings));
      const count = (status: string): number => readings.filter((r) => r.status === status).length;
      process.stdout.write(
        `parse-datasets: "For me" readings ${count('approved')} approved, ${count('draft')} drafts, ${count('write')} to write -> ${readingsPath}\n`,
      );
    }
    return;
  }

  const storyList = one('--story');
  const kjvPack = one('--kjv-pack');
  const source = studyRefsSourceFromFiles(
    one('--openbible'),
    one('--theographic'),
    contentVersion,
    builtAt,
    storyList !== undefined && kjvPack !== undefined ? { list: storyList, kjvPack } : undefined,
  );
  writeFileSync(out, JSON.stringify(source));
  process.stdout.write(
    `parse-datasets: ${source.crossReferences.length} cross-references, ${source.entities.length} factbook entities, ` +
      `${source.readingPlans?.length ?? 0} reading plans, ` +
      `${(source.story ?? []).reduce((n, era) => n + era.items.length, 0)} story passages -> ${out}\n`,
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
