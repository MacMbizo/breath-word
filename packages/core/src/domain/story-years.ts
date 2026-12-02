// FR-508 — how the Unfolding Story's years read. They are always approximate and say so.

/** The date line of a passage; it always names its source: "approx. 1095–1055 BC (Theographic: Reign of Saul)". */
export function storyDateLine(years: string, dateBasis: string | null): string {
  return `${years} (Theographic${dateBasis === null ? '' : `: ${dateBasis}`})`;
}

/** Ordinary years (negative = BC, no year 0): "approx. 1095–1055 BC", "approx. 4 BC – AD 30", "approx. AD 49". */
export function formatStoryYears(startYear: number, endYear: number): string {
  if (startYear === endYear) return `approx. ${startYear < 0 ? `${-startYear} BC` : `AD ${startYear}`}`;
  if (endYear < 0) return `approx. ${-startYear}–${-endYear} BC`;
  return startYear < 0 ? `approx. ${-startYear} BC – AD ${endYear}` : `approx. AD ${startYear}–${endYear}`;
}
