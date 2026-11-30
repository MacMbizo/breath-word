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
  for (const c of table.circumstances) {
    for (const id of c.headings) {
      const prior = owner.get(id);
      if (prior !== undefined) throw packSourceInvalid(`circumstances.json: heading ${id} is in both ${prior} and ${c.code}.`);
      owner.set(id, c.code);
    }
  }
  const known = new Set(source.headings.map((h) => h.headingId));
  const missing = [...owner.keys()].filter((id) => !known.has(id));
  if (missing.length > 0) throw packSourceInvalid(`circumstances.json: no such heading ${missing.join(', ')}.`);
  return {
    ...source,
    headings: source.headings.map((h) => ({ ...h, circumstance: owner.get(h.headingId) ?? null })),
    circumstances: table.circumstances.map((c, index) => ({
      code: c.code,
      label: c.label,
      poolCategory: c.pool,
      sortOrder: index + 1,
    })),
  };
}
