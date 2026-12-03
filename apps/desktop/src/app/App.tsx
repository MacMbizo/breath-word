// Desktop shell (B3 §4.1, design round 2026-11-28): the collapsible side panel and the active screen.
// Screens read the headless core stores through React (see `useCoreStore`); this component owns
// only view state. The theme (Parchment · Selah · Lamplight) is applied by `useDesktopTheme`.
import { useEffect, useState } from 'react';

import type { ThemeSurface } from '@breath-and-word/tokens';
import { motion, useReducedMotion } from 'framer-motion';


import { AccountView } from './AccountView';
import { BreathRing } from './BreathRing';
import { CollectionsView, type OpenCollection } from './CollectionsView';
import { StoryView } from './StoryView';
import { CompareView } from './CompareView';
import { EngineView } from './EngineView';
import { HabitsView } from './HabitsView';
import { LibraryView } from './LibraryView';
import { PoolsView } from './PoolsView';
import { PrayerSessionView, type PromiseSession } from './PrayerSessionView';
import { PromisesView } from './PromisesView';
import { ReaderView, type PrayRequest } from './ReaderView';
import { SearchView } from './SearchView';
import { SidePanel, type Tab } from './shell/SidePanel';
import { useDesktopTheme } from './shell/useDesktopTheme';
import { TodayView } from './TodayView';
import { VaultView } from './VaultView';

function surfaceForTab(tab: Tab): ThemeSurface {
  if (tab === 'breathe' || tab === 'deck' || tab === 'pray') return 'sanctuary';
  if (tab === 'today' || tab === 'promises' || tab === 'pools' || tab === 'habits' || tab === 'vault' || tab === 'account') {
    return 'pray';
  }
  return 'read';
}

export function App() {
  const [tab, setTab] = useState<Tab>('read');
  const theme = useDesktopTheme(surfaceForTab(tab));
  const [focusMode, setFocusMode] = useState(false);
  /** FR-504 — a passage the reader asked to pray ("Pray this promise"); opens guided prayer on it. */
  const [prayRequest, setPrayRequest] = useState<PrayRequest | null>(null);
  /** FR-505 — set while the prayer session runs over the kept promises rather than one pool. */
  const [promiseSession, setPromiseSession] = useState<PromiseSession | null>(null);
  /** FR-502 — the open passage list in Collections (`null` = the overview). */
  const [passageList, setPassageList] = useState<OpenCollection | null>(null);
  const reduceMotion = useReducedMotion();

  // FR-104 — Escape is the subtle exit gesture from Focus Mode (the discoverable control
  // lives in the reader itself); the listener only exists while Focus Mode is active.
  useEffect(() => {
    if (!focusMode) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setFocusMode(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode]);

  if (focusMode) {
    return (
      <div className="flex h-full flex-col bg-canvas text-ink-primary">
        <motion.main
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduceMotion === true ? 0 : 0.3 }}
          className="flex-1 overflow-hidden"
        >
          <ReaderView focusMode onExitFocus={() => setFocusMode(false)} />
        </motion.main>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-canvas text-ink-primary">
      <SidePanel
        tab={tab}
        onSelect={(next) => {
          if (next !== 'pray') setPrayRequest(null);
          setPromiseSession(null);
          setPassageList(null);
          setTab(next);
        }}
        onFocus={() => {
          setTab('read');
          setFocusMode(true);
        }}
        theme={theme}
      />
      <main className={`min-w-0 flex-1 overflow-hidden ${tab === 'read' ? '' : 'px-xl py-lg'}`}>
        <motion.div
          key={tab}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduceMotion === true ? 0 : 0.25 }}
          className="h-full"
        >
          {tab === 'read' && (
            <ReaderView
              onPray={(request) => {
                setPrayRequest(request);
                setTab('pray');
              }}
              onBrowse={(list) => {
                setPassageList(list);
                setTab('collections');
              }}
              onOpenLibrary={() => setTab('library')}
            />
          )}
          {tab === 'collections' && <CollectionsView list={passageList} onOpenList={setPassageList} onRead={() => setTab('read')} />}
          {tab === 'story' && <StoryView onRead={() => setTab('read')} onOpenLibrary={() => setTab('library')} />}
          {tab === 'search' && (
            <SearchView
              onRead={() => setTab('read')}
              onOpenLibrary={() => setTab('library')}
            />
          )}
          {tab === 'compare' && <CompareView onOpenLibrary={() => setTab('library')} />}
          {tab === 'library' && <LibraryView />}
          {tab === 'breathe' && <BreathRing />}
          {tab === 'pools' && <PoolsView />}
          {tab === 'today' && (
            <TodayView
              onPray={(request) => {
                setPrayRequest(request);
                setTab('pray');
              }}
              onPrayPromises={(firstItemId) => {
                setPromiseSession(firstItemId === undefined ? {} : { firstItemId });
                setTab('deck');
              }}
              onOpenLibrary={() => setTab('library')}
            />
          )}
          {tab === 'promises' && (
            <PromisesView
              onPray={(request) => {
                setPrayRequest(request);
                setTab('pray');
              }}
              onRead={() => setTab('read')}
              onOpenLibrary={() => setTab('library')}
            />
          )}
          {tab === 'deck' && (
            <PrayerSessionView
              key={promiseSession === null ? 'pools' : 'promises'}
              {...(promiseSession === null
                ? {}
                : {
                    promises: promiseSession,
                    onDone: () => {
                      setPromiseSession(null);
                      setTab('today');
                    },
                  })}
            />
          )}
          {tab === 'pray' && (
            <EngineView
              key={prayRequest !== null ? `${prayRequest.reference}:${prayRequest.text.slice(0, 24)}` : 'default'}
              onExplorePromises={() => setTab('promises')}
              {...(prayRequest !== null
                ? { initialReference: prayRequest.reference, initialText: prayRequest.text, ...(prayRequest.signal === undefined ? {} : { signal: prayRequest.signal }) }
                : {})}
            />
          )}
          {tab === 'vault' && <VaultView />}
          {tab === 'habits' && <HabitsView />}
          {tab === 'account' && <AccountView />}
        </motion.div>
      </main>
    </div>
  );
}
