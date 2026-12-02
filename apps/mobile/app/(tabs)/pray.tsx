// Pray tab — today's promise and the promises you kept (FR-505), then every prayer surface (FR-201..205).
import { useCoreRuntime } from '../../src/app/CoreRuntime';
import { HubScreen } from '../../src/app/nav/Hub';
import { TodaysPromise } from '../../src/app/TodaysPromise';
import { useCoreStore } from '../../src/app/useCoreStore';

export default function PrayRoute() {
  const { dailyPromise, dailyPromiseStatus } = useCoreStore(useCoreRuntime().stores.signals);
  const noPromise = dailyPromiseStatus === 'ready' && dailyPromise === null;
  return (
    <HubScreen
      {...(noPromise
        ? { title: 'Pray', lede: 'Be still, and pray the Word back to God.' }
        : {
            title: 'Today’s promise',
            eyebrow: new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
          })}
      links={[
        { href: '/promises', title: 'Promises for when I’m…', detail: 'Afraid, grieving, waiting, unsure of the way' },
        { href: '/breath', title: 'Breath prayer', detail: 'A slow, paced breath with a line of Scripture' },
        { href: '/prayer-session', title: 'Prayer session', detail: 'Move through your prayer list one card at a time' },
        { href: '/prayer-engines', title: 'Guided prayer', detail: 'ACTS, the Lord’s Prayer and other patterns' },
        { href: '/pools', title: 'Prayer pools', detail: 'Pray with friends from a shared list' },
      ]}
    >
      <TodaysPromise />
    </HubScreen>
  );
}
