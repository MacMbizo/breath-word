// Purpose-drawn line icons (D1 §4.6: specific, meaningful glyphs — never generic stars or emoji),
// rendered with Skia, which the app already ships for the breath ring and ink canvas. Each glyph
// is a 24×24 SVG path, stroked in the caller's colour.
import { useMemo } from 'react';

import { Canvas, Group, Path, Skia } from '@shopify/react-native-skia';

export type IconName =
  | 'read'
  | 'pray'
  | 'journal'
  | 'library'
  | 'search'
  | 'compare'
  | 'back'
  | 'chevronRight'
  | 'close'
  | 'check'
  | 'place'
  | 'lock'
  | 'archive'
  | 'alert'
  | 'wifiOff'
  | 'sparkle'
  | 'headphones'
  | 'play'
  | 'pause'
  | 'bookmark'
  | 'chain'
  | 'focus';

/** Open book · breath rings · quill · shelf with a leaning volume · lens · twin columns · arrows. */
const GLYPHS: Record<IconName, readonly string[]> = {
  read: ['M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z', 'M12 6.5v13'],
  pray: [
    'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z',
    'M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13Z',
    'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20Z',
  ],
  journal: ['M19.5 3.5c-6 1-10.5 5.5-12.5 13', 'M19.5 3.5c.5 5-3 10-9 11.5', 'M7 16.5 4.5 20.5'],
  library: ['M4 4v15M8 6v13M12 4v15', 'M15.5 6.5l3.8-1 3 13-3.8 1Z', 'M2.5 19.5h19'],
  search: ['M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13Z', 'M20 20l-4.2-4.2'],
  compare: ['M5 4h4a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 9 20H5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 5 4Z', 'M15 4h4a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20h-4a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 15 4Z'],
  back: ['M15 5l-7 7 7 7'],
  chevronRight: ['M9 5l7 7-7 7'],
  close: ['M6 6l12 12M18 6 6 18'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  place: ['M12 21s-6.5-6-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 15 12 21 12 21Z', 'M12 7.6a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 1 0 0-4.6Z'],
  lock: ['M5.5 10.5h13a1.5 1.5 0 0 1 1.5 1.5v7.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V12a1.5 1.5 0 0 1 1.5-1.5Z', 'M8 10.5V7.8a4 4 0 0 1 8 0v2.7'],
  archive: ['M3.5 4.5h17a1 1 0 0 1 1 1V8a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z', 'M5 9v9.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9', 'M9.5 13.5h5'],
  alert: ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z', 'M12 8v5', 'M12 16v.5'],
  wifiOff: ['M4 9.2a11.5 11.5 0 0 1 16 0', 'M7.5 12.8a6.8 6.8 0 0 1 9 0', 'M12 17h.01', 'M4.5 4.5l15 15'],
  sparkle: ['M12 3l2.1 6.9L21 12l-6.9 2.1L12 21l-2.1-6.9L3 12l6.9-2.1Z'],
  headphones: ['M4 14v-2a8 8 0 0 1 16 0v2', 'M3 14.5h3.2v5H3.5a1 1 0 0 1-.5-.9Z', 'M17.8 14.5H21v4.1a1 1 0 0 1-.5.9h-2.7Z'],
  play: ['M8 5.5l10 6.5-10 6.5Z'],
  pause: ['M8.5 6v12', 'M15.5 6v12'],
  bookmark: ['M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-3.8L5.5 20V5.5a1 1 0 0 1 1-1Z'],
  chain: ['M10 13a4 4 0 0 0 5.6.4l2.5-2.5a4 4 0 0 0-5.7-5.6L11 6.7', 'M14 11a4 4 0 0 0-5.6-.4l-2.5 2.5a4 4 0 0 0 5.7 5.6L13 17.3'],
  focus: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
};

/** Outer rings of the breath glyph are drawn lighter, like breath fading outward. */
const RING_OPACITY = [1, 0.7, 0.4];

export function Icon({ name, size = 22, color, strokeWidth = 1.6 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  const paths = useMemo(
    () => GLYPHS[name].map((d) => Skia.Path.MakeFromSVGString(d)).filter((p) => p !== null),
    [name],
  );
  const scale = size / 24;
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Group transform={[{ scale }]}>
        {paths.map((path, index) => (
          <Path
            key={index}
            path={path}
            style="stroke"
            strokeWidth={strokeWidth}
            strokeCap="round"
            strokeJoin="round"
            color={color}
            opacity={name === 'pray' ? (RING_OPACITY[index] ?? 1) : 1}
          />
        ))}
      </Group>
    </Canvas>
  );
}
