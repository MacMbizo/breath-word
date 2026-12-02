// FR-203 prayer rotation session route (mobile) — renders the swipe deck over the booted core
// runtime (provided by app/_layout.tsx). Pure presentation: no store internals, repository, or SQL.
// `?source=promises&first=<itemId>` prays through every promise the user kept (FR-505).
import { useMemo } from 'react';

import { useLocalSearchParams, useRouter } from 'expo-router';

import { PrayerSessionScreen } from '../src/app/PrayerSessionScreen';

export default function PrayerSessionRoute() {
  const router = useRouter();
  const { source, first } = useLocalSearchParams<{ source?: string; first?: string }>();
  const promises = useMemo(() => (typeof first === 'string' && first !== '' ? { firstItemId: first } : {}), [first]);
  return source === 'promises' ? (
    <PrayerSessionScreen promises={promises} onDone={() => (router.canGoBack() ? router.back() : router.replace('/pray'))} />
  ) : (
    <PrayerSessionScreen />
  );
}
