// The desktop side panel (design round 2026-11-28, from "Vellum"): the "Breath & Word" wordmark,
// grouped navigation, the passage controls (translation · compare · focus) and a collapsible
// Appearance drawer (Parchment · Selah · Lamplight · Curated, Signals, and Book picker).
import { useState } from 'react';

import {
  COLORS,
  CURATED_SURFACE_THEMES,
  THEME_CHOICES,
  THEME_CHOICE_LABELS,
  type ThemeChoice,
} from '@breath-and-word/tokens';

import { useCoreRuntime } from '../CoreRuntime';
import { useCoreStoreSelector } from '../useCoreStore';

import { Icon, type IconName } from './Icon';
import type { DesktopTheme } from './useDesktopTheme';

export type Tab =
  | 'read'
  | 'search'
  | 'compare'
  | 'collections'
  | 'story'
  | 'library'
  | 'breathe'
  | 'pools'
  | 'today'
  | 'promises'
  | 'deck'
  | 'pray'
  | 'vault'
  | 'habits'
  | 'account';

interface NavGroup {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly items: readonly { readonly tab: Tab; readonly label: string }[];
}

const GROUPS: readonly NavGroup[] = [
  {
    id: 'read',
    label: 'Read',
    icon: 'read',
    items: [
      { tab: 'read', label: 'Read' },
      { tab: 'compare', label: 'Compare' },
      { tab: 'search', label: 'Search' },
      { tab: 'collections', label: 'Collections' },
      { tab: 'story', label: 'Unfolding Story' },
    ],
  },
  {
    id: 'pray',
    label: 'Pray',
    icon: 'pray',
    items: [
      { tab: 'today', label: 'Today’s promise' },
      { tab: 'promises', label: 'Promises for when I’m…' },
      { tab: 'breathe', label: 'Breath prayer' },
      { tab: 'deck', label: 'Prayer session' },
      { tab: 'pray', label: 'Guided prayer' },
      { tab: 'pools', label: 'Prayer pools' },
    ],
  },
  {
    id: 'journal',
    label: 'Journal',
    icon: 'journal',
    items: [
      { tab: 'habits', label: 'Rhythms & reminders' },
      { tab: 'vault', label: 'Private vault' },
    ],
  },
  {
    id: 'library',
    label: 'Library',
    icon: 'library',
    items: [
      { tab: 'library', label: 'Library' },
      { tab: 'account', label: 'Account & sync' },
    ],
  },
];

const ROW = 'flex h-9 w-full items-center gap-md rounded-pill px-md text-left font-ui text-uiSm transition';
const ROW_IDLE = 'text-ink-secondary hover:bg-sunken hover:text-ink-primary';
const ROW_ACTIVE = 'bg-sunken font-semibold text-accent';
const RAIL_BUTTON = 'flex h-11 w-12 items-center justify-center rounded-pill transition';
const SECTION = 'px-md font-ui text-uiXs font-semibold uppercase tracking-[0.14em] text-ink-secondary';

export interface SidePanelProps {
  readonly tab: Tab;
  readonly onSelect: (tab: Tab) => void;
  readonly onFocus: () => void;
  readonly theme: DesktopTheme;
}

export function SidePanel({ tab, onSelect, onFocus, theme }: SidePanelProps) {
  const { stores } = useCoreRuntime();
  const translations = useCoreStoreSelector(stores.reader, (state) => state.translations);
  const location = useCoreStoreSelector(stores.reader, (state) => state.location);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const open = theme.prefs.leftPanelOpen;
  const activeGroup = GROUPS.find((group) => group.items.some((item) => item.tab === tab)) ?? GROUPS[0]!;
  const translationKey = location === null ? '' : `${location.packId}|${location.translationCode}`;

  function selectTranslation(key: string) {
    const target = translations.find((t) => `${t.packId}|${t.translationCode}` === key);
    if (target === undefined || location === null) return;
    const next = { ...location, packId: target.packId, translationCode: target.translationCode };
    void stores.reader.getState().openChapter(next);
    void stores.reader.getState().loadBooks(next.packId, next.translationCode);
  }

  if (!open) {
    return (
      <nav aria-label="Main" className="flex w-[76px] shrink-0 flex-col items-center gap-xs border-r border-hairline py-lg">
        <button
          type="button"
          onClick={() => theme.update({ leftPanelOpen: true })}
          aria-label="Expand side panel"
          aria-expanded={false}
          className={`${RAIL_BUTTON} text-ink-secondary hover:text-ink-primary`}
        >
          <Icon name="panelLeftOpen" />
        </button>
        <span aria-hidden="true" className="mb-md mt-xs font-display text-[22px] font-semibold text-ink-primary">
          B<span className="text-accent-rubric">&amp;</span>W
        </span>
        {GROUPS.map((group) => {
          const active = group.id === activeGroup.id;
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => onSelect(group.items[0]!.tab)}
              aria-label={group.label}
              aria-current={active ? 'page' : undefined}
              title={group.label}
              className={`${RAIL_BUTTON} ${active ? 'bg-sunken text-accent' : 'text-ink-secondary hover:text-ink-primary'}`}
            >
              <Icon name={group.icon} />
            </button>
          );
        })}
        {tab === 'read' && (
          <>
            <div aria-hidden="true" className="my-md h-px w-7 bg-hairline" />
            <span
              className="flex h-9 w-12 items-center justify-center rounded-pill border border-hairline font-ui text-[11px] font-semibold tracking-wide text-ink-primary"
              title="Translation"
            >
              {location?.translationCode ?? '—'}
            </span>
            <button type="button" onClick={() => onSelect('compare')} aria-label="Compare translations" title="Compare" className={`${RAIL_BUTTON} text-ink-secondary hover:text-ink-primary`}>
              <Icon name="compare" size={18} />
            </button>
            <button type="button" onClick={onFocus} aria-label="Focus mode" title="Focus mode" className={`${RAIL_BUTTON} text-ink-secondary hover:text-ink-primary`}>
              <Icon name="focus" size={18} />
            </button>
          </>
        )}
      </nav>
    );
  }

  return (
    <nav aria-label="Main" className="flex w-[248px] shrink-0 flex-col gap-lg overflow-y-auto border-r border-hairline px-md py-lg">
      <div className="flex items-center justify-between gap-xs pl-sm">
        <span className="whitespace-nowrap font-display text-[25px] font-semibold leading-tight text-ink-primary">
          Breath <span className="text-accent-rubric">&amp;</span> Word
        </span>
        <button
          type="button"
          onClick={() => theme.update({ leftPanelOpen: false })}
          aria-label="Collapse side panel"
          aria-expanded
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-pill text-ink-secondary transition hover:bg-sunken hover:text-ink-primary"
        >
          <Icon name="panelLeftClose" />
        </button>
      </div>

      <div className="flex flex-col gap-md">
        {GROUPS.map((group) => (
          <div key={group.id} className="flex flex-col gap-[2px]">
            <span className={`${SECTION} mb-xxs`}>{group.label}</span>
            {group.items.map((item) => {
              const active = item.tab === tab;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onSelect(item.tab)}
                  aria-current={active ? 'page' : undefined}
                  className={`${ROW} ${active ? ROW_ACTIVE : ROW_IDLE}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {tab === 'read' && (
        <div className="flex flex-col gap-sm border-t border-hairline pt-lg">
          <span className={SECTION}>This passage</span>
          <label className="flex flex-col gap-xxs px-md font-ui text-uiXs text-ink-secondary">
            Translation
            <select
              value={translationKey}
              onChange={(event) => selectTranslation(event.target.value)}
              className="h-10 rounded-md border border-hairline bg-surface px-sm font-ui text-uiSm text-ink-primary outline-none focus:border-accent"
            >
              {translations.length === 0 && <option value="">No Bible installed</option>}
              {translations.map((t) => (
                <option key={`${t.packId}|${t.translationCode}`} value={`${t.packId}|${t.translationCode}`}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => onSelect('compare')} className={`${ROW} ${ROW_IDLE}`}>
            <Icon name="compare" size={18} />
            Compare with…
          </button>
          <button type="button" onClick={onFocus} className={`${ROW} ${ROW_IDLE}`}>
            <Icon name="focus" size={18} />
            Focus mode
          </button>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-sm border-t border-hairline pt-lg">
        <button
          type="button"
          onClick={() => setAppearanceOpen((prev) => !prev)}
          aria-expanded={appearanceOpen}
          className="flex items-center justify-between rounded-pill bg-elevated px-md py-sm font-ui text-uiXs font-semibold uppercase tracking-[0.12em] text-ink-primary transition hover:bg-sunken"
        >
          <span>Appearance</span>
          <span className="text-ink-secondary">{appearanceOpen ? '▾' : '▸'}</span>
        </button>

        {appearanceOpen && (
          <div className="flex flex-col gap-sm pt-xs">
            <span className={SECTION}>Theme</span>
            <div className="grid grid-cols-2 gap-xs px-xs" role="radiogroup" aria-label="Theme">
              {THEME_CHOICES.map((choice: ThemeChoice) => {
                const selected = theme.chosen === choice;
                const overridden = theme.chosen !== 'curated' && theme.name !== theme.chosen;
                return (
                  <button
                    key={choice}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() =>
                      theme.update(
                        overridden && choice !== theme.name
                          ? { theme: choice, followSystemDark: false }
                          : { theme: choice },
                      )
                    }
                    className={`flex flex-col items-center gap-xxs rounded-md border p-xs font-ui text-[11px] transition ${
                      selected ? 'border-accent font-semibold text-accent' : 'border-hairline text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {choice === 'curated' ? (
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-full overflow-hidden rounded-sm border"
                        style={{ borderColor: COLORS.selah.border.subtle }}
                      >
                        <span className="flex-1" style={{ backgroundColor: COLORS[CURATED_SURFACE_THEMES.read].bg.canvas }} />
                        <span className="flex-1" style={{ backgroundColor: COLORS[CURATED_SURFACE_THEMES.pray].bg.canvas }} />
                        <span className="flex-1" style={{ backgroundColor: COLORS[CURATED_SURFACE_THEMES.sanctuary].bg.canvas }} />
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-full items-center justify-center rounded-sm border font-display text-uiMd font-semibold [font-variant-numeric:lining-nums]"
                        style={{
                          backgroundColor: COLORS[choice].bg.canvas,
                          borderColor: COLORS[choice].border.subtle,
                          color: COLORS[choice].accent.rubric,
                        }}
                      >
                        3
                      </span>
                    )}
                    {THEME_CHOICE_LABELS[choice]}
                  </button>
                );
              })}
            </div>
            <label className="flex items-center justify-between gap-sm px-md font-ui text-uiXs text-ink-secondary">
              Lamplight when my device is dark
              <input
                type="checkbox"
                checked={theme.prefs.followSystemDark}
                onChange={(event) => theme.update({ followSystemDark: event.target.checked })}
                className="h-4 w-4 accent-[var(--bw-accent-primary)]"
              />
            </label>
            <span className={SECTION}>Typesetting</span>
            <div className="mx-xs grid grid-cols-2 gap-xxs rounded-pill bg-sunken p-xxs" role="radiogroup" aria-label="Typesetting">
              {(
                [
                  ['paragraph', 'Paragraph Flow'],
                  ['verse', 'Verse-by-verse'],
                ] as const
              ).map(([value, label]) => {
                const selected = theme.prefs.readerLayout === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => theme.update({ readerLayout: value })}
                    className={`rounded-pill py-xxs font-ui text-[11px] transition ${
                      selected ? 'bg-surface font-semibold text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <span className={SECTION}>Signals</span>
            <div className="mx-xs grid grid-cols-3 gap-xxs rounded-pill bg-sunken p-xxs" role="radiogroup" aria-label="How signals show on the page">
              {(
                [
                  ['quiet', 'Quiet'],
                  ['labelled', 'Editorial'],
                  ['off', 'Pure'],
                ] as const
              ).map(([value, label]) => {
                const selected = theme.prefs.signalsStyle === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => theme.update({ signalsStyle: value })}
                    className={`rounded-pill py-xxs font-ui text-[11px] transition ${
                      selected ? 'bg-surface font-semibold text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <span className={SECTION}>Reading chrome</span>
            <div className="mx-xs grid grid-cols-3 gap-xxs rounded-pill bg-sunken p-xxs" role="radiogroup" aria-label="Reading chrome">
              {(
                [
                  ['standard', 'Standard'],
                  ['immersive', 'Immersive'],
                  ['focus', 'Focus'],
                ] as const
              ).map(([value, label]) => {
                const selected =
                  (value === 'standard' && !theme.prefs.immersiveScroll) ||
                  (value === 'immersive' && theme.prefs.immersiveScroll);
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      if (value === 'focus') onFocus();
                      else theme.update({ immersiveScroll: value === 'immersive' });
                    }}
                    className={`rounded-pill py-xxs font-ui text-[11px] transition ${
                      selected ? 'bg-surface font-semibold text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <span className={SECTION}>Original words</span>
            <div className="mx-xs grid grid-cols-2 gap-xxs rounded-pill bg-sunken p-xxs" role="radiogroup" aria-label="Original words view">
              {(
                [
                  ['card', 'Card'],
                  ['interlinear', 'Interlinear'],
                ] as const
              ).map(([value, label]) => {
                const selected = theme.prefs.wordView === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => theme.update({ wordView: value })}
                    className={`rounded-pill py-xxs font-ui text-[11px] transition ${
                      selected ? 'bg-surface font-semibold text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <span className={SECTION}>Book picker</span>
            <div className="mx-xs grid grid-cols-2 gap-xxs rounded-pill bg-sunken p-xxs" role="radiogroup" aria-label="Book picker style">
              {(
                [
                  ['grid', 'Editorial'],
                  ['list', 'Calm list'],
                ] as const
              ).map(([value, label]) => {
                const selected = theme.prefs.bookPickerStyle === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => theme.update({ bookPickerStyle: value })}
                    className={`rounded-pill py-xxs font-ui text-[11px] transition ${
                      selected ? 'bg-surface font-semibold text-ink-primary shadow-sm' : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
