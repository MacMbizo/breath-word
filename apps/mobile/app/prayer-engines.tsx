// FR-205 guided prayer engines route (mobile) — renders the four engines over the booted core
// runtime (provided by app/_layout.tsx). Pure presentation: no store internals, repository, or SQL.
// `?reference=&text=&signal=<json>` opens already praying a Scripture Signal (FR-504 "Pray this
// promise"): its kind, the labelled parts the card showed and the approved "For me" reading.
import { useLocalSearchParams } from 'expo-router';

import { parsePrayerSignal } from '@breath-and-word/core';

import { EngineScreen } from '../src/app/EngineScreen';

export default function PrayerEnginesRoute() {
  const params = useLocalSearchParams<{ reference?: string; text?: string; signal?: string }>();
  const signal = parsePrayerSignal(typeof params.signal === 'string' ? params.signal : undefined);
  return (
    <EngineScreen
      {...(typeof params.reference === 'string' && params.reference !== '' ? { initialReference: params.reference } : {})}
      {...(typeof params.text === 'string' && params.text !== '' ? { initialText: params.text } : {})}
      {...(signal !== undefined ? { signal } : {})}
    />
  );
}
