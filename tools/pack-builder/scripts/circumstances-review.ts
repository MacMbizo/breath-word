// FR-503 — print the circumstance table for owner review: each circumstance, its Clarke headings
// (verbatim) and how many promises they hold, checked against a parsed signals source.
//
//   pnpm exec tsx scripts/circumstances-review.ts data/circumstances.json <signals-source.json> > review.md

import { readFileSync } from 'node:fs';

interface Circumstance {
  code: string;
  label: string;
  pool: string;
  headings: string[];
}

const [tablePath, sourcePath] = process.argv.slice(2);
if (tablePath === undefined || sourcePath === undefined) {
  process.stdout.write('Usage: circumstances-review.ts <circumstances.json> <signals-source.json>\n');
  process.exit(1);
}
const table = JSON.parse(readFileSync(tablePath, 'utf8')) as { circumstances: Circumstance[] };
const source = JSON.parse(readFileSync(sourcePath, 'utf8')) as {
  headings: { headingId: string; title: string; sourceId: string }[];
  signals: { headingId?: string | null; category: string }[];
};
const titles = new Map(source.headings.map((h) => [h.headingId, h.title]));
const counts = new Map<string, number>();
for (const s of source.signals) if (s.headingId && s.category === 'PROMISE') counts.set(s.headingId, (counts.get(s.headingId) ?? 0) + 1);

const seen = new Map<string, string>();
const problems: string[] = [];
const lines = ['| When I\'m… | Prayer pool | Clarke\'s headings (promises) | Total |', '| --- | --- | --- | ---: |'];
for (const c of table.circumstances) {
  let total = 0;
  const parts = c.headings.map((id) => {
    const title = titles.get(id);
    if (title === undefined) problems.push(`${c.code}: no heading ${id}`);
    const prior = seen.get(id);
    if (prior !== undefined) problems.push(`${id} is in both ${prior} and ${c.code}`);
    seen.set(id, c.code);
    const n = counts.get(id) ?? 0;
    total += n;
    return `${title ?? id} (${n})`;
  });
  lines.push(`| **${c.label}** \`${c.code}\` | ${c.pool} | ${parts.join('; ')} | ${total} |`);
}
process.stdout.write(`${lines.join('\n')}\n`);
if (problems.length > 0) {
  process.stderr.write(`${problems.join('\n')}\n`);
  process.exitCode = 1;
}
