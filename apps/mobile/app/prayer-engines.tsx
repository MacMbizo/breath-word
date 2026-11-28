// FR-205 guided prayer engines route (mobile) — renders the four engines over the booted core
// runtime (provided by app/_layout.tsx). Pure presentation: no store internals, repository, or SQL.
// `?reference=&text=&signal=&yourPart=&hisPromise=` opens already praying a Scripture Signal
// (FR-504 "Pray this promise").
import { useLocalSearchParams } from 'expo-router';

import type { PrayerSignal, SignalCategory } from '@breath-and-word/core';

import { EngineScreen } from '../src/app/EngineScreen';

const SIGNAL_CATEGORIES: readonly SignalCategory[] = ['PROMISE', 'COMMAND', 'WARNING', 'WISDOM'];

export default function PrayerEnginesRoute() {
  const params = useLocalSearchParams<{ reference?: string; text?: string; signal?: string; yourPart?: string; hisPromise?: string }>();
  const category = SIGNAL_CATEGORIES.find((c) => c === params.signal);
  const signal: PrayerSignal | undefined =
    category === undefined
      ? undefined
      : typeof params.yourPart === 'string' && typeof params.hisPromise === 'string' && params.yourPart !== '' && params.hisPromise !== ''
        ? { category, condition: { yourPart: params.yourPart, hisPromise: params.hisPromise } }
        : { category };
  return (
    <EngineScreen
      {...(typeof params.reference === 'string' && params.reference !== '' ? { initialReference: params.reference } : {})}
      {...(typeof params.text === 'string' && params.text !== '' ? { initialText: params.text } : {})}
      {...(signal !== undefined ? { signal } : {})}
    />
  );
}
