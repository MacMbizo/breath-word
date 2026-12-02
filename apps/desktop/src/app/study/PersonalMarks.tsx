// FR-506 — the reader's own marks, desktop (D1 §4.7). A curated sign is an outline in the margin; the
// reader's own is the same sign cut out of a filled seal, so the two layers are told apart by shape
// as well as by label. A mark the reader names themselves carries a quill.
import { useEffect, useState } from 'react';

import {
  formatCanonicalRange,
  PERSONAL_MARK_NAME_MAX,
  PERSONAL_MARK_NOTE_MAX,
  personalMarkName,
  personalMarkNames,
  SIGNAL_CATEGORY_ORDER,
  type PersonalSignal,
  type PersonalSignalCategory,
  type PrayerSignal,
} from '@breath-and-word/core';

import { useCoreRuntime } from '../CoreRuntime';
import { CHIP, LABEL, PRIMARY, SECONDARY } from '../promiseStyles';
import { Icon } from '../shell/Icon';
import { useCoreStore } from '../useCoreStore';

import { SIGNAL_LABELS, SignalSign, signalColor } from './SignalSign';

const TEXT_BUTTON = 'min-h-[36px] self-center rounded-pill px-lg font-ui text-uiSm font-semibold text-accent transition hover:bg-sunken';

/** The filled seal that tells the reader's own mark from a curated sign. */
export function PersonalSign({ category, size = 20 }: { category: PersonalSignalCategory; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-pill"
      style={{ width: size, height: size, backgroundColor: signalColor(category) }}
    >
      <SignalSign category={category} size={Math.round(size * 0.68)} color="var(--bw-bg-surface)" />
    </span>
  );
}

/** What the mark dialog was opened for: a verse to mark, or a mark to change. */
export interface MarkTarget {
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly mark?: PersonalSignal;
}

export function markTarget(verseId: number): MarkTarget {
  return { startVerseId: verseId, endVerseId: verseId };
}

/** The reader's marks on one verse, each opening for change, and a way to add another. */
export function PersonalMarkList({
  marks,
  titled = false,
  onEdit,
  onAdd,
}: {
  marks: readonly PersonalSignal[];
  /** Name the list, where it stands below a curated card. */
  titled?: boolean;
  onEdit: (mark: PersonalSignal) => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex flex-col gap-xs">
      {titled && marks.length > 0 && <span className={`${LABEL} text-accent`}>{marks.length === 1 ? 'Your mark' : 'Your marks'}</span>}
      {marks.map((mark) => (
        <button
          key={mark.id}
          type="button"
          onClick={() => onEdit(mark)}
          aria-label={`Your mark: ${personalMarkName(mark)}. ${mark.note ?? ''} Change`}
          className="flex items-center gap-md rounded-md bg-sunken px-md py-sm text-left transition hover:bg-elevated"
        >
          <PersonalSign category={mark.category} size={26} />
          <span className="flex min-w-0 flex-1 flex-col gap-[2px] font-ui text-uiSm text-ink-primary">
            <span className="font-semibold">{personalMarkName(mark)}</span>
            {mark.note !== null && <span className="whitespace-pre-wrap break-words leading-snug">{mark.note}</span>}
            {mark.locked && <span className="text-ink-secondary">Unlock your Private Vault to read this.</span>}
          </span>
        </button>
      ))}
      <button type="button" onClick={onAdd} className={TEXT_BUTTON}>
        {marks.length === 0 ? 'Add your own mark' : 'Add another mark'}
      </button>
    </div>
  );
}

/** The card for a verse that only the reader has marked (or with the curated layer hidden). */
export function PersonalMarkCard({
  verseId,
  text,
  marks,
  onEdit,
  onAdd,
  onPray,
  onLinks,
  onClose,
}: {
  verseId: number;
  text: string;
  marks: readonly PersonalSignal[];
  onEdit: (mark: PersonalSignal) => void;
  onAdd: () => void;
  onPray: (reference: string, text: string, signal: PrayerSignal | undefined) => void;
  /** FR-507 — open the Truth Chain on this verse. */
  onLinks: () => void;
  onClose: () => void;
}) {
  const reference = formatCanonicalRange(verseId, verseId);
  const kind = marks.map((mark) => mark.category).find((category) => category !== 'CUSTOM');
  return (
    <aside className="flex w-full flex-col gap-md self-start rounded-lg border border-hairline bg-surface p-xl shadow-sm" aria-label={`Your marks, ${reference}`}>
      <div className="flex items-center gap-sm">
        <span className={`${LABEL} flex-1 text-accent`}>{marks.length === 1 ? 'Your mark' : 'Your marks'}</span>
        <span className="font-ui text-uiXs font-semibold text-ink-secondary">{reference}</span>
        <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-pill text-ink-secondary hover:bg-sunken" aria-label="Close">
          <Icon name="close" size={16} />
        </button>
      </div>
      <p className="font-scripture text-uiMd leading-relaxed text-ink-primary">{text}</p>
      <PersonalMarkList marks={marks} onEdit={onEdit} onAdd={onAdd} />
      <button type="button" onClick={() => onPray(reference, text, kind === undefined ? undefined : { category: kind, verse: text })} className={PRIMARY}>
        {kind === 'PROMISE' ? 'Pray this promise' : 'Pray this'}
      </button>
      <button type="button" onClick={onLinks} className={SECONDARY}>
        Linked passages
      </button>
    </aside>
  );
}

/** Add or change a mark: what it is to the reader, and a note if they want one. */
export function PersonalMarkDialog({ target, text, onClose }: { target: MarkTarget; text: string; onClose: () => void }) {
  const { stores } = useCoreRuntime();
  const { marks, error } = useCoreStore(stores.personalSignals);
  const { mark } = target;
  const [category, setCategory] = useState<PersonalSignalCategory | null>(mark?.category ?? null);
  const [name, setName] = useState(mark?.label ?? '');
  const [naming, setNaming] = useState(false);
  const [note, setNote] = useState(mark?.note ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  useEffect(() => () => stores.personalSignals.getState().clearError(), [stores]);

  const reference = formatCanonicalRange(target.startVerseId, target.endVerseId);
  const used = personalMarkNames(marks);
  const locked = mark?.locked === true;
  const typing = naming || (category === 'CUSTOM' && !used.includes(name));
  const ready = !saving && !locked && category !== null && (category !== 'CUSTOM' || name.trim() !== '');

  const run = async (action: () => Promise<boolean>) => {
    setSaving(true);
    const done = await action();
    setSaving(false);
    if (done) onClose();
  };
  const save = () => {
    if (!ready || category === null) return;
    void run(() =>
      stores.personalSignals
        .getState()
        .save({ startVerseId: target.startVerseId, endVerseId: target.endVerseId, category, label: name, note }, mark?.id),
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Mark ${reference}`}
        className="flex max-h-[90vh] w-[480px] flex-col gap-md overflow-y-auto rounded-lg border border-hairline bg-surface p-xl shadow-sm"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-sm">
          <h2 className="font-display text-[26px] font-semibold leading-tight text-ink-primary [font-variant-numeric:lining-nums]">{mark === undefined ? `Mark ${reference}` : reference}</h2>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-pill text-ink-secondary hover:bg-sunken" aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <p className="line-clamp-3 shrink-0 font-scripture text-uiSm leading-relaxed text-ink-secondary">{text}</p>
        {locked ? (
          <p className="font-ui text-uiSm text-ink-primary">Unlock your Private Vault to read or change this mark.</p>
        ) : (
          <>
            <span className="font-ui text-uiSm font-medium text-ink-primary">What is this verse to you?</span>
            <div className="flex flex-wrap gap-sm" role="radiogroup" aria-label="What is this verse to you?">
              {SIGNAL_CATEGORY_ORDER.map((kind) => (
                <MarkChip
                  key={kind}
                  label={SIGNAL_LABELS[kind].one}
                  category={kind}
                  on={category === kind}
                  onClick={() => {
                    setCategory(kind);
                    setNaming(false);
                  }}
                />
              ))}
              {used.map((own) => (
                <MarkChip
                  key={own}
                  label={own}
                  category="CUSTOM"
                  on={category === 'CUSTOM' && !naming && name === own}
                  onClick={() => {
                    setCategory('CUSTOM');
                    setName(own);
                    setNaming(false);
                  }}
                />
              ))}
              <MarkChip
                label="Name your own"
                category="CUSTOM"
                on={category === 'CUSTOM' && typing}
                onClick={() => {
                  if (!typing) setName('');
                  setCategory('CUSTOM');
                  setNaming(true);
                }}
              />
            </div>
            {category === 'CUSTOM' && typing && (
              <input
                autoFocus={naming}
                value={name}
                maxLength={PERSONAL_MARK_NAME_MAX}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') save();
                }}
                placeholder="Courage"
                aria-label="Name of your mark"
                className="h-11 rounded-pill border border-hairline bg-canvas px-lg font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
              />
            )}
            <textarea
              value={note}
              maxLength={PERSONAL_MARK_NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
              placeholder="A note, if you like"
              aria-label="Note"
              className="min-h-24 resize-y rounded-md border border-hairline bg-canvas px-lg py-sm font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
            />
            {error !== null && (
              <p role="alert" className="font-ui text-uiSm text-ink-primary">
                {error.userMessage}
              </p>
            )}
            <button type="button" onClick={save} disabled={!ready} className={PRIMARY}>
              {mark === undefined ? 'Mark this verse' : 'Save'}
            </button>
          </>
        )}
        {mark !== undefined && (
          <button type="button" disabled={saving} onClick={() => void run(() => stores.personalSignals.getState().remove(mark.id))} className={TEXT_BUTTON}>
            Remove this mark
          </button>
        )}
      </div>
    </div>
  );
}

function MarkChip({ label, category, on, onClick }: { label: string; category: PersonalSignalCategory; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`${CHIP} flex items-center gap-sm !pl-md text-ink-primary ${on ? 'border-ink-primary bg-sunken font-semibold' : 'border-hairline bg-surface hover:bg-sunken'}`}
    >
      <PersonalSign category={category} size={20} />
      {label}
    </button>
  );
}
