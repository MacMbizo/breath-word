// FR-106 — Ambient Audio Mini-Player (desktop): supports an unobtrusive on-demand popover
// toggled by the subtle header trigger so reading stays distraction-free while keeping chapter
// audio metadata and ambient sound active across open/close states. Zero SQL (AGENTS.md rule 1).

import { useEffect } from 'react';

import { MAX_PLAYBACK_RATE, MIN_PLAYBACK_RATE, type AmbientTrackId } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './shell/Icon';
import { FIELD } from './study/styles';
import { useCoreStore } from './useCoreStore';

const AMBIENT: readonly { readonly id: AmbientTrackId; readonly label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'rain', label: 'Rain' },
  { id: 'piano', label: 'Piano' },
  { id: 'pad', label: 'Pad' },
];
const RATES = [0.8, 1, 1.25, 1.5, 1.75, 2].filter((r) => r >= MIN_PLAYBACK_RATE && r <= MAX_PLAYBACK_RATE);
const SLEEP_MINUTES = [5, 15, 30, 60] as const;
const SELECT = `${FIELD} w-auto`;

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export interface AudioMiniPlayerProps {
  readonly packId: string;
  readonly translationCode: string;
  readonly bookNumber: number;
  readonly chapter: number;
  readonly reference: string;
  readonly popover?: boolean;
  readonly open?: boolean;
  readonly onClose?: () => void;
}

export function AudioMiniPlayer({
  packId,
  translationCode,
  bookNumber,
  chapter,
  reference,
  popover = false,
  open = true,
  onClose,
}: AudioMiniPlayerProps) {
  const { stores } = useCoreRuntime();
  const audio = useCoreStore(stores.audio);
  const { activeEdition, activeChapter, isPlaying, positionMs, durationMs, playbackRate, narrationVolume } = audio;

  useEffect(() => {
    let live = true;
    void (async () => {
      await stores.audio.getState().loadEditions(packId, translationCode);
      const edition = stores.audio.getState().activeEdition;
      if (!live || edition === null) return;
      await stores.audio.getState().loadChapter({
        translationPackId: packId,
        editionId: edition.editionId,
        bookNumber,
        chapter,
        title: reference,
        subtitle: edition.narratorName,
      });
    })();
    return () => {
      live = false;
    };
  }, [stores, packId, translationCode, bookNumber, chapter, reference]);

  if (popover && !open) return null;

  const hasNarration = activeChapter !== null;
  const canPlay = hasNarration || audio.ambientTrack !== 'none';
  const toggle = () => void (isPlaying ? stores.audio.getState().pause() : stores.audio.getState().play());

  async function chooseAmbience(track: AmbientTrackId) {
    const store = stores.audio.getState();
    await store.setAmbientTrack(track);
    if (track !== 'none' && !store.isPlaying) await stores.audio.getState().play();
    if (track === 'none' && !hasNarration && stores.audio.getState().isPlaying) await stores.audio.getState().pause();
  }

  if (popover) {
    return (
      <section
        aria-label="Listen and ambience"
        className="flex w-80 flex-col gap-md rounded-2xl border border-hairline-strong bg-surface p-md shadow-2xl"
      >
        <div className="flex items-center justify-between gap-sm">
          <div className="flex items-center gap-sm">
            <button
              type="button"
              disabled={!canPlay}
              onClick={toggle}
              className="inline-flex items-center gap-xs rounded-pill bg-accent px-md py-xs font-ui text-uiXs font-semibold text-ink-on-accent transition hover:opacity-90 disabled:opacity-40"
            >
              <Icon name={isPlaying ? 'pause' : 'play'} size={12} />
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <div className="min-w-0">
              <p className="truncate font-ui text-uiXs font-semibold text-ink-primary">
                {hasNarration ? `${reference} Audio` : 'Reading ambience'}
              </p>
              <p className="truncate font-ui text-[11px] text-ink-secondary">
                {hasNarration
                  ? activeEdition?.narratorName ?? 'Narration ready'
                  : audio.ambientTrack === 'none'
                    ? 'Subtle background sound'
                    : `${AMBIENT.find((a) => a.id === audio.ambientTrack)?.label ?? ''} playing`}
              </p>
            </div>
          </div>
          {onClose !== undefined && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ambience controls"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-ink-secondary hover:text-ink-primary"
            >
              <Icon name="close" size={13} />
            </button>
          )}
        </div>

        {hasNarration && (
          <div className="flex flex-col gap-xs border-t border-hairline pt-sm">
            <input
              type="range"
              min={0}
              max={Math.max(durationMs, 1)}
              value={positionMs}
              onChange={(e) => void stores.audio.getState().seekTo(Number(e.target.value))}
              aria-label="Position"
              aria-valuetext={`${clock(positionMs)} of ${clock(durationMs)}`}
              className="w-full accent-[var(--bw-accent-primary)]"
            />
            <div className="flex items-center justify-between gap-sm font-ui text-[11px] text-ink-secondary">
              <label className="flex items-center gap-xs">
                Speed
                <select
                  className="rounded-md border border-hairline bg-canvas px-xs py-xxs text-ink-primary outline-none focus:border-accent"
                  value={playbackRate}
                  onChange={(e) => void stores.audio.getState().setPlaybackRate(Number(e.target.value))}
                >
                  {RATES.map((rate) => (
                    <option key={rate} value={rate}>{`${rate}×`}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-xs">
                Voice
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={narrationVolume}
                  onChange={(e) => void stores.audio.getState().setNarrationVolume(Number(e.target.value))}
                  aria-label="Narration volume"
                  className="w-20 accent-[var(--bw-accent-primary)]"
                />
              </label>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-xs border-t border-hairline pt-sm">
          <div className="flex items-center justify-between">
            <span className="font-ui text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              Ambience bed
            </span>
            {audio.ambientTrack !== 'none' && (
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.ambientVolume}
                onChange={(e) => void stores.audio.getState().setAmbientTrack(audio.ambientTrack, Number(e.target.value))}
                aria-label="Ambience volume"
                className="w-20 accent-[var(--bw-accent-primary)]"
              />
            )}
          </div>
          <div className="grid grid-cols-4 gap-xs">
            {AMBIENT.map((track) => {
              const active = audio.ambientTrack === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void chooseAmbience(track.id)}
                  className={`rounded-pill border py-xxs font-ui text-[11px] font-medium transition ${
                    active
                      ? 'border-accent bg-accent-wash text-accent-on-wash'
                      : 'border-hairline bg-canvas text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {track.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-xs border-t border-hairline pt-sm">
          <span className="font-ui text-[11px] text-ink-secondary">Sleep fade</span>
          <div className="flex items-center gap-xxs">
            {[null, 15, 30, 60].map((minutes) => {
              const active = audio.sleepTimerMinutes === minutes;
              return (
                <button
                  key={minutes ?? 'off'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void stores.audio.getState().setSleepTimer(minutes)}
                  className={`rounded-pill px-xs py-xxs font-ui text-[11px] transition ${
                    active ? 'bg-elevated font-semibold text-ink-primary' : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {minutes === null ? 'Off' : `${minutes}m`}
                </button>
              );
            })}
          </div>
        </div>

        {audio.error !== null && (
          <p className="font-ui text-uiXs text-ink-red" role="alert">
            {audio.error.userMessage}
          </p>
        )}
      </section>
    );
  }

  return (
    <section
      className="flex flex-wrap items-center gap-sm rounded-md border border-hairline bg-surface px-md py-sm"
      aria-label="Audio player"
    >
      <button
        type="button"
        disabled={!canPlay}
        onClick={toggle}
        className="rounded-pill bg-accent px-lg py-xs font-ui text-uiSm font-medium text-ink-on-accent transition hover:opacity-90 disabled:opacity-40"
      >
        {isPlaying ? 'Pause' : 'Play'}
      </button>

      <div className="flex min-w-40 flex-1 flex-col">
        <span className="font-ui text-uiSm text-ink-primary">
          {hasNarration ? `${reference} · ${activeEdition?.narratorName ?? ''}` : 'No narration in this pack — ambience only'}
        </span>
        {hasNarration && (
          <input
            type="range"
            min={0}
            max={Math.max(durationMs, 1)}
            value={positionMs}
            onChange={(e) => void stores.audio.getState().seekTo(Number(e.target.value))}
            aria-label="Position"
            aria-valuetext={`${clock(positionMs)} of ${clock(durationMs)}`}
            className="accent-[var(--bw-accent-primary)]"
          />
        )}
      </div>

      {hasNarration && (
        <>
          <label className="flex items-center gap-xxs font-ui text-uiXs text-ink-secondary">
            Speed
            <select
              className={SELECT}
              value={playbackRate}
              onChange={(e) => void stores.audio.getState().setPlaybackRate(Number(e.target.value))}
            >
              {RATES.map((rate) => (
                <option key={rate} value={rate}>{`${rate}×`}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-xxs font-ui text-uiXs text-ink-secondary">
            Voice
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={narrationVolume}
              onChange={(e) => void stores.audio.getState().setNarrationVolume(Number(e.target.value))}
              aria-label="Narration volume"
              className="w-20 accent-[var(--bw-accent-primary)]"
            />
          </label>
        </>
      )}

      <label className="flex items-center gap-xxs font-ui text-uiXs text-ink-secondary">
        Ambience
        <select
          className={SELECT}
          value={audio.ambientTrack}
          onChange={(e) => void chooseAmbience(e.target.value as AmbientTrackId)}
        >
          {AMBIENT.map((track) => (
            <option key={track.id} value={track.id}>
              {track.label}
            </option>
          ))}
        </select>
      </label>
      {audio.ambientTrack !== 'none' && (
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={audio.ambientVolume}
          onChange={(e) => void stores.audio.getState().setAmbientTrack(audio.ambientTrack, Number(e.target.value))}
          aria-label="Ambience volume"
          className="w-20 accent-[var(--bw-accent-primary)]"
        />
      )}

      <label className="flex items-center gap-xxs font-ui text-uiXs text-ink-secondary">
        Sleep
        <select
          className={SELECT}
          value={audio.sleepTimerMinutes ?? 0}
          onChange={(e) => {
            const minutes = Number(e.target.value);
            void stores.audio.getState().setSleepTimer(minutes > 0 ? minutes : null);
          }}
        >
          <option value={0}>Off</option>
          {SLEEP_MINUTES.map((minutes) => (
            <option key={minutes} value={minutes}>{`${minutes} min`}</option>
          ))}
        </select>
      </label>

      {audio.error !== null && (
        <p className="w-full font-ui text-uiXs text-ink-red" role="alert">
          {audio.error.userMessage}
        </p>
      )}
    </section>
  );
}
