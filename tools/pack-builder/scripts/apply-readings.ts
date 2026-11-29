// Apply a set of written "For me" readings to `data/signal-readings.csv` (owner decision 2026-11-29:
// Claude may write readings for review). Each listed verse gets the new wording with status `draft`
// and its author, unless the owner has already approved or written that row. Nothing ships until
// the owner sets status to `approved`.
//
//   pnpm exec tsx scripts/apply-readings.ts data/claude-readings-2026-11-29.json data/signal-readings.csv claude

import { readFileSync, writeFileSync } from 'node:fs';

import { parseReadingsCsv, readingsCsv, type ReadingAuthor } from '../src/datasets/signal-parts';

const [jsonPath, csvPath, author = 'claude'] = process.argv.slice(2);
if (jsonPath === undefined || csvPath === undefined) {
  process.stdout.write('Usage: apply-readings.ts <readings.json> <signal-readings.csv> [claude|owner]\n');
  process.exit(1);
}
const { readings } = JSON.parse(readFileSync(jsonPath, 'utf8')) as { readings: Record<string, { reading: string; basedOn?: string }> };
const rows = parseReadingsCsv(readFileSync(csvPath, 'utf8'));
let applied = 0;
const skipped: string[] = [];
const missing = new Set(Object.keys(readings));
const next = rows.map((row) => {
  const entry = readings[String(row.startVerseId)];
  if (entry === undefined || row.startVerseId !== row.endVerseId) return row;
  missing.delete(String(row.startVerseId));
  if (row.status === 'approved' || row.draftedBy === 'owner') {
    skipped.push(row.reference);
    return row;
  }
  applied += 1;
  return { ...row, reading: entry.reading.trim(), status: 'draft' as const, draftedBy: author as ReadingAuthor, basedOn: entry.basedOn ?? '' };
});
writeFileSync(csvPath, readingsCsv(next));
process.stdout.write(`apply-readings: ${applied} applied, ${skipped.length} kept (approved or the owner's): ${skipped.join(', ') || '-'}\n`);
if (missing.size > 0) process.stdout.write(`apply-readings: no row for ${[...missing].join(', ')}\n`);
