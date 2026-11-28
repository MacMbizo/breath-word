// The 613 commandments of the Torah in Maimonides' enumeration, via BibleData (Brady Stephenson,
// CC BY 4.0) → a browsable collection (owner decision 2026-11-29: a collection, not on-page marks;
// a fuller "before and after the cross" study tool is a later candidate, EXTRAS-FEAT).

import { packSourceInvalid } from '../pack-common';
import { parseCsv } from './csv';
import { parseReferenceList, type VerseRange } from './references';

export const COMMANDMENTS_613_SOURCE_ID = 'bibledata_613';

export interface Commandment {
  number: number;
  concept: string;
  positive: boolean;
  citation: string;
  range: VerseRange;
}

export function parseCommandments613(csvText: string): Commandment[] {
  const commandments = parseCsv(csvText)
    .filter((row) => (row.commandment_number ?? '').trim().length > 0)
    .map((row) => {
      const number = Number(row.commandment_number);
      const citation = (row.reference_id ?? '').trim();
      const [range] = parseReferenceList(citation);
      if (!Number.isInteger(number) || range === undefined) {
        throw packSourceInvalid(`613 commandments: row ${row.commandment_number} ("${citation}") cannot be read.`);
      }
      return {
        number,
        concept: (row.commandment_concept ?? '').replace(/\s+/g, ' ').trim(),
        positive: (row.commandment_polarity ?? '').trim() === 'P',
        citation,
        range,
      };
    });
  const numbers = new Set(commandments.map((c) => c.number));
  if (commandments.length !== 613 || numbers.size !== 613) {
    throw packSourceInvalid(`613 commandments: expected 613 distinct rows, found ${commandments.length} (${numbers.size} distinct).`);
  }
  return commandments.sort((a, b) => a.number - b.number);
}
