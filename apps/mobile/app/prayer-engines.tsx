// FR-205 guided prayer engines route (mobile) — renders the four engines over the booted core
// runtime (provided by app/_layout.tsx). Pure presentation: no store internals, repository, or SQL.
// `?reference=&text=` opens already praying a passage (FR-504 "Pray this promise").
import { useLocalSearchParams } from 'expo-router';

import { EngineScreen } from '../src/app/EngineScreen';

export default function PrayerEnginesRoute() {
  const params = useLocalSearchParams<{ reference?: string; text?: string }>();
  return (
    <EngineScreen
      {...(typeof params.reference === 'string' && params.reference !== '' ? { initialReference: params.reference } : {})}
      {...(typeof params.text === 'string' && params.text !== '' ? { initialText: params.text } : {})}
    />
  );
}
