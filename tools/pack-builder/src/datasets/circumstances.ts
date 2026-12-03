// FR-503 — "Promises for when I'm…": the owner-reviewed circumstance table
// (`data/circumstances.json`). Each circumstance gathers a source's own headings (verbatim, by
// heading id) and names the FR-202 prayer-pool category a promise kept from it goes into. A
// heading belongs to at most one circumstance. Applying the table writes the circumstance onto
// its headings and the circumstance rows into the pack.

import { packSourceInvalid } from '../pack-common';
import type { StudySignalsPackSource } from '../study-signals-pack';

export interface CircumstanceTableRow {
  code: string;
  label: string;
  pool: string;
  headings: string[];
  /** Passages under those headings to leave out of this list, as `start-end` verse ids. */
  omit?: string[];
}

export interface CircumstanceTable {
  /** `draft` until the owner approves the table; `approved` afterwards. */
  status: string;
  circumstances: CircumstanceTableRow[];
}

export function parseCircumstanceTable(json: string): CircumstanceTable {
  const value = JSON.parse(json) as Partial<CircumstanceTable>;
  if (!Array.isArray(value.circumstances)) throw packSourceInvalid('circumstances.json: "circumstances" must be an array.');
  return { status: typeof value.status === 'string' ? value.status : 'draft', circumstances: value.circumstances };
}

/** Write each circumstance onto its headings and declare the circumstances; any unknown or repeated heading fails. */
export function withCircumstances(source: StudySignalsPackSource, table: CircumstanceTable): StudySignalsPackSource {
  const owner = new Map<string, string>();
  const order = new Map<string, number>();
  for (const c of table.circumstances) {
    for (const [index, id] of c.headings.entries()) {
      const prior = owner.get(id);
      if (prior !== undefined) throw packSourceInvalid(`circumstances.json: heading ${id} is in both ${prior} and ${c.code}.`);
      owner.set(id, c.code);
      order.set(id, index + 1);
    }
  }
  const known = new Set(source.headings.map((h) => h.headingId));
  const missing = [...owner.keys()].filter((id) => !known.has(id));
  if (missing.length > 0) throw packSourceInvalid(`circumstances.json: no such heading ${missing.join(', ')}.`);
  const omitted = table.circumstances.flatMap((c) =>
    (c.omit ?? []).map((key) => {
      const signal = source.signals.find(
        (s) => `${s.startVerseId}-${s.endVerseId}` === key && typeof s.headingId === 'string' && owner.get(s.headingId) === c.code,
      );
      if (signal === undefined) throw packSourceInvalid(`circumstances.json: ${c.code} does not list ${key}, so it cannot be omitted.`);
      return { code: c.code, startVerseId: signal.startVerseId, endVerseId: signal.endVerseId };
    }),
  );
  return {
    ...source,
    circumstanceOmissions: omitted,
    headings: source.headings.map((h) => {
      const place = order.get(h.headingId);
      return { ...h, circumstance: owner.get(h.headingId) ?? null, ...(place === undefined ? {} : { circumstanceOrder: place }) };
    }),
    circumstances: table.circumstances.map((c, index) => ({
      code: c.code,
      label: c.label,
      poolCategory: c.pool,
      sortOrder: index + 1,
    })),
  };
}
