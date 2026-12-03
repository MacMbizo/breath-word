// Pure-TS literary paragraph grouping for the Scripture Reader (mobile & desktop).
// Zero platform or DOM imports (AGENTS.md rule 1).

import type { Verse } from './types';

export interface VerseParagraph {
  readonly verses: readonly Verse[];
  readonly isPoetry: boolean;
}

const FALLBACK_PROSE_CHUNK = 4;

function isVersePredominantlyPoetry(verse: Verse): boolean {
  let poetryChars = 0;
  let proseChars = 0;
  for (const span of verse.spans) {
    if (span.type === 'footnote' || span.type === 'heading' || span.type === 'paragraph_break') {
      continue;
    }
    if (span.type === 'poetry') poetryChars += span.text.length;
    else proseChars += span.text.length;
  }
  return poetryChars > proseChars;
}

function hasExplicitBreak(verse: Verse): boolean {
  if (/^\s*¶/.test(verse.plainText)) return true;
  return verse.spans.some((span) => span.type === 'heading' || span.type === 'paragraph_break');
}

/**
 * Group consecutive verses into natural paragraphs:
 * - Breaks at headings, `paragraph_break` spans, pilcrows (`¶`), or prose/poetry transitions.
 * - If a prose chapter carries zero explicit paragraph markers, gently groups every 4 verses so
 *   long narrative chapters still breathe cleanly on screen.
 */
export function groupVersesIntoParagraphs(verses: readonly Verse[]): VerseParagraph[] {
  if (verses.length === 0) return [];

  const anyExplicitBreak = verses.some((verse, idx) => idx > 0 && hasExplicitBreak(verse));
  const paragraphs: Array<{ verses: Verse[]; isPoetry: boolean }> = [];

  for (const verse of verses) {
    const poetry = isVersePredominantlyPoetry(verse);
    const current = paragraphs[paragraphs.length - 1];

    const startNew =
      current === undefined ||
      hasExplicitBreak(verse) ||
      current.isPoetry !== poetry ||
      (!anyExplicitBreak && !poetry && current.verses.length >= FALLBACK_PROSE_CHUNK);

    if (startNew) {
      paragraphs.push({ verses: [verse], isPoetry: poetry });
    } else {
      current.verses.push(verse);
    }
  }

  return paragraphs;
}
