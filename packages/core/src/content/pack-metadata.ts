// Human-friendly metadata for downloadable content packs (FR-105 Library UX redesign).
// Pure TypeScript helper — no platform or UI framework imports (AGENTS.md rule 1).

import type { PackType } from '../domain/types';

export type PackDisplayGroup = 'Translations' | 'Study & Signals';

export interface PackDisplayInfo {
  readonly title: string;
  readonly badge: string;
  readonly description: string;
  readonly group: PackDisplayGroup;
}

const KNOWN_PACKS: Readonly<Record<string, PackDisplayInfo>> = {
  core_bsb: {
    title: 'Berean Standard Bible',
    badge: 'BSB',
    description: 'Clear, modern public-domain English translation',
    group: 'Translations',
  },
  trans_kjv: {
    title: 'King James Version',
    badge: 'KJV',
    description: '1769 Oxford standard with Strong’s word links',
    group: 'Translations',
  },
  trans_web: {
    title: 'World English Bible',
    badge: 'WEB',
    description: 'Modern public-domain English with word links',
    group: 'Translations',
  },
  trans_asv: {
    title: 'American Standard Version',
    badge: 'ASV',
    description: 'Classic literal 1901 public-domain translation',
    group: 'Translations',
  },
  trans_ylt: {
    title: 'Young’s Literal Translation',
    badge: 'YLT',
    description: 'Word-for-word English rendering of Hebrew and Greek',
    group: 'Translations',
  },
  study_signals: {
    title: 'Scripture Signals',
    badge: 'SIGNALS',
    description: 'Curated promises, commands, warnings & Faith’s Checkbook',
    group: 'Study & Signals',
  },
  exegesis_step: {
    title: 'Original Languages & Lexicons',
    badge: 'GREEK / HEBREW',
    description: 'STEPBible interlinear, morphology & BDB/Abbott-Smith',
    group: 'Study & Signals',
  },
  study_refs: {
    title: 'Passage Guide & Factbook',
    badge: 'STUDY',
    description: 'Cross-references, biblical places, people & Unfolding Story',
    group: 'Study & Signals',
  },
};

const TYPE_DESCRIPTIONS: Record<PackType, { readonly badge: string; readonly description: string }> = {
  TRANSLATION: { badge: 'BIBLE', description: 'Offline Scripture translation pack' },
  EXEGESIS: { badge: 'EXEGESIS', description: 'Original-language alignments and lexicons' },
  STUDY_REFS: { badge: 'STUDY', description: 'Cross-references, places, people & study guides' },
  COMMENTARY: { badge: 'COMMENTARY', description: 'Historical and devotional study notes' },
  STUDY_SIGNALS: { badge: 'SIGNALS', description: 'Promises, commands, warnings & prayer prompts' },
};

function humanizePackId(packId: string): string {
  const stripped = packId.replace(/^(core|trans|study|exegesis|commentary)_/i, '');
  const parts = stripped.split(/[_-]+/).filter((part) => part.length > 0);
  if (parts.length === 0) return packId;
  return parts
    .map((part) => (part.length <= 4 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1)))
    .join(' ');
}

/** Resolve a human title, short badge, plain description, and group for a pack ID. */
export function describePack(packId: string, packType: PackType): PackDisplayInfo {
  const known = KNOWN_PACKS[packId];
  if (known !== undefined) return known;
  const fallback = TYPE_DESCRIPTIONS[packType];
  const title = humanizePackId(packId);
  return {
    title,
    badge: packType === 'TRANSLATION' && title.length <= 6 ? title.toUpperCase() : fallback.badge,
    description: fallback.description,
    group: packType === 'TRANSLATION' ? 'Translations' : 'Study & Signals',
  };
}

/** Format a byte count for human-readable offline storage summaries. */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 && value >= 10 ? `${value.toFixed(0)} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`;
}
