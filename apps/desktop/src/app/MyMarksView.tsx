// FR-506 — "Your marks", desktop: every verse the reader has marked, in Bible order, with their
// notes. Opens from Collections; choosing one opens the reader at that verse.
import { useEffect, useMemo, useState } from 'react';

import { filterPersonalMarks, PASSAGE_FILTER_MIN, personalMarkName } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { SECONDARY } from './promiseStyles';
import { Icon } from './shell/Icon';
import { PersonalSign } from './study/PersonalMarks';
import { useCoreStore } from './useCoreStore';

export function MyMarksView({ onBack, onRead }: { onBack: () => void; onRead: () => void }) {
  const { stores } = useCoreRuntime();
  const { status, marks, texts, error } = useCoreStore(stores.personalSignals);
  const { location, translations } = useCoreStore(stores.reader);
  const [query, setQuery] = useState('');

  const packId = location?.packId ?? translations[0]?.packId;
  const translationCode = location?.translationCode ?? translations[0]?.translationCode;

  useEffect(() => {
    if (stores.reader.getState().translations.length === 0) void stores.reader.getState().loadTranslations();
    void stores.personalSignals.getState().load();
  }, [stores]);
  useEffect(() => {
    if (packId !== undefined && translationCode !== undefined) void stores.personalSignals.getState().loadTexts({ packId, translationCode });
  }, [stores, marks, packId, translationCode]);

  const shown = useMemo(() => filterPersonalMarks(marks, texts, query), [marks, texts, query]);

  const read = (verseId: number) => {
    if (packId === undefined || translationCode === undefined) return;
    void stores.reader.getState().openVerse({ packId, translationCode }, verseId);
    onRead();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-lg pb-xxl">
        <button type="button" onClick={onBack} className={`${SECONDARY} flex items-center gap-xs self-start`}>
          <Icon name="back" size={16} />
          Collections
        </button>
        <h1 className="font-display text-[44px] font-semibold leading-tight text-ink-primary">Your marks</h1>
        {marks.length > PASSAGE_FILTER_MIN && (
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a word, name or reference"
            aria-label="Find in your marks"
            className="h-11 rounded-pill border border-hairline bg-surface px-lg font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
          />
        )}
        {error !== null && (
          <p role="alert" className="font-ui text-uiSm text-ink-primary">
            {error.userMessage}
          </p>
        )}
        {error === null && status === 'ready' && shown.length === 0 && (
          <p className="font-scripture text-uiMd italic text-ink-secondary">
            {query.trim() !== ''
              ? 'None of your marks has those words.'
              : 'You have not marked a verse yet. Point at a verse while reading and choose the + in its margin.'}
          </p>
        )}
        <ul className="flex flex-col gap-sm">
          {shown.map((mark) => (
            <li key={mark.id}>
              <button
                type="button"
                disabled={packId === undefined}
                onClick={() => read(mark.startVerseId)}
                aria-label={`${personalMarkName(mark)}, ${mark.passageReference}. Read`}
                className="flex w-full flex-col gap-sm rounded-lg border border-hairline bg-surface px-lg py-md text-left transition hover:bg-sunken"
              >
                <span className="flex w-full items-center gap-sm font-ui text-uiSm text-ink-primary">
                  <PersonalSign category={mark.category} size={22} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{personalMarkName(mark)}</span>
                  <span className="text-uiXs text-ink-secondary">{mark.passageReference}</span>
                </span>
                {texts.has(mark.id) && <span className="font-scripture text-uiMd leading-relaxed text-ink-primary">{texts.get(mark.id)}</span>}
                {mark.note !== null && <span className="whitespace-pre-wrap break-words font-ui text-uiSm leading-snug text-ink-secondary">{mark.note}</span>}
                {mark.locked && <span className="font-ui text-uiSm text-ink-secondary">Unlock your Private Vault to read this.</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
