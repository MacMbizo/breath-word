// D1 §4.7 — the four Scripture Signals signs as inline SVG (same paths as the mobile Skia signs):
// rainbow arc (promise), two tablets (command), shofar (warning), oil lamp (wisdom). Always shown
// with a label or accessible name, never colour alone.
import type { PersonalSignalCategory, SignalCategory } from '@breath-and-word/core';

const SIGNS: Record<PersonalSignalCategory, readonly string[]> = {
  PROMISE: ['M3 15a7 7 0 0 1 14 0', 'M6.5 15a3.5 3.5 0 0 1 7 0'],
  COMMAND: ['M3.5 16.5V7.5a2.75 2.75 0 0 1 5.5 0v9z', 'M11 16.5V7.5a2.75 2.75 0 0 1 5.5 0v9z'],
  WARNING: ['M2.5 10c3.8 1 8-0.2 12-5l2.5 1.8c-2.4 6-7.2 9.2-14.5 8.4z'],
  WISDOM: ['M2.5 12.5h11c0 2-2.5 3.5-5.5 3.5s-5.5-1.5-5.5-3.5z', 'M13.5 12.5l3.5-2', 'M8 9.5c1.2-1 1.2-3 0-4.5c-1.2 1.5-1.2 3.5 0 4.5z'],
  // A quill, for a mark the reader names themselves (FR-506).
  CUSTOM: ['M4 16.5c.8-6.5 5-11.5 12.5-13c0 6.5-3.8 10-9.8 10', 'M4 16.5l7.5-8'],
};

export const SIGNAL_LABELS: Record<SignalCategory, { one: string; many: string }> = {
  PROMISE: { one: 'Promise', many: 'Promises' },
  COMMAND: { one: 'Command', many: 'Commands' },
  WARNING: { one: 'Warning', many: 'Warnings' },
  WISDOM: { one: 'Wisdom', many: 'Wisdom' },
};

/** The token colour for a category (`--bw-signal-*`, set per theme). */
export function signalColor(category: PersonalSignalCategory): string {
  return category === 'CUSTOM' ? 'var(--bw-accent-primary)' : `var(--bw-signal-${category.toLowerCase()})`;
}

export function SignalSign({ category, size = 18, color }: { category: PersonalSignalCategory; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color ?? signalColor(category)} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SIGNS[category].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
