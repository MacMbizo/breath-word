// D1 §4.7 — the four Scripture Signals signs, purpose-drawn (never generic stars):
//   Promise  — a rainbow arc, the covenant sign      Command — two stone tablets
//   Warning  — a shofar, the watchman's horn          Wisdom  — an oil lamp
// Each is a 20×20 stroked path set, always shown with its colour AND shape (never colour alone).
import { useMemo } from 'react';

import { Canvas, Group, Path, Skia } from '@shopify/react-native-skia';

import type { PersonalSignalCategory, SignalCategory } from '@breath-and-word/core';

import { useTheme } from '../../theme/ThemeProvider';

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

/** The token colour for a category in the current theme. */
export function useSignalColor(category: PersonalSignalCategory): string {
  const { colors } = useTheme();
  return category === 'CUSTOM' ? colors.accent.primary : colors.signal[category.toLowerCase() as Lowercase<SignalCategory>];
}

export function SignalSign({ category, size = 18, color }: { category: PersonalSignalCategory; size?: number; color?: string }) {
  const themeColor = useSignalColor(category);
  const paths = useMemo(
    () => SIGNS[category].map((d) => Skia.Path.MakeFromSVGString(d)).filter((p) => p !== null),
    [category],
  );
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Group transform={[{ scale: size / 20 }]}>
        {paths.map((path, index) => (
          <Path key={index} path={path} style="stroke" strokeWidth={1.8} strokeCap="round" strokeJoin="round" color={color ?? themeColor} />
        ))}
      </Group>
    </Canvas>
  );
}
