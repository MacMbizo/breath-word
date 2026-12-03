// D1 §4.2 / FR-101 — device-local appearance preferences (theme, word view, text size, panels).
//
// These are a reader's comfort settings for THIS device (a phone may read in Lamplight while the
// desktop stays in Parchment), so they live in `local_device.sqlite` (`workspace_state`, B4 §4.4)
// and are never synced. Per AGENTS.md rule 1 this is the ONLY place this `workspace_state` SQL lives.
//
// The theme is stored as a plain string: `packages/core` does not know the token palette. Apps
// validate it with the tokens' `isThemeName` and fall back to their default when it is unknown
// (an older install may hold a retired theme name such as `daylight`).

import type { LocalDeviceAdapter } from '../adapters';
import type { SignalsStyle } from '../signals/marks';

/** `workspace_state` key holding the appearance preferences. */
export const APPEARANCE_KEY = 'appearance';

/** FR-301 — what tapping an aligned English word opens. */
export type WordView = 'card' | 'interlinear';

/** Mobile floating pill presentation (D1 §4.6). */
export type NavPillStyle = 'labeled' | 'expanded' | 'icon';

/** Passage picker book list layout (Editorial 3-col grid vs. Calm list). */
export type BookPickerStyle = 'grid' | 'list';

/** Reader scripture layout (natural literary paragraphs vs. verse-by-verse rows). */
export type ReaderLayout = 'paragraph' | 'verse';

export interface RecentPassage extends LastPassage {
  readonly verse?: number;
}

export interface AppearancePreferences {
  /** Chosen theme name (or `'curated'`), or `null` for the app's default. */
  readonly theme: string | null;
  /** Switch to the dark theme while the device is in dark mode. */
  readonly followSystemDark: boolean;
  readonly wordView: WordView;
  /** Scripture font size in points/px (clamped to the token range by the app). */
  readonly scriptureSize: number | null;
  /** Desktop: the left navigation/passage panel is expanded. */
  readonly leftPanelOpen: boolean;
  /** Desktop: the floating study card is expanded. */
  readonly studyPanelOpen: boolean;
  /** Where the reader was last, so the app reopens there (device-local reading state). */
  readonly lastPassage: LastPassage | null;
  /** D1 §4.7 — how Scripture Signals are drawn on the page. */
  readonly signalsStyle: SignalsStyle;
  /** Mobile bottom floating pill presentation. */
  readonly navPillStyle: NavPillStyle;
  /** Book picker layout inside PassageSheet / PassagePopover. */
  readonly bookPickerStyle: BookPickerStyle;
  /** When true, picking a chapter jumps straight to verse 1 instead of opening the verse grid. */
  readonly skipVersePicker: boolean;
  /** Most recently visited passages for 1-tap quick return (max 6). */
  readonly recentPassages: readonly RecentPassage[];
  /** Natural paragraph flow vs. line-by-line verse blocks in the Reader. */
  readonly readerLayout: ReaderLayout;
  /** Gently auto-hide Reader chrome while scrolling down through a chapter. */
  readonly immersiveScroll: boolean;
}

export interface LastPassage {
  readonly packId: string;
  readonly translationCode: string;
  readonly bookNumber: number;
  readonly chapter: number;
}

function normalizeLastPassage(raw: unknown): LastPassage | null {
  if (raw === null || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  const { packId, translationCode, bookNumber, chapter } = v;
  if (typeof packId !== 'string' || !/^[a-z][a-z0-9_]*$/.test(packId)) return null;
  if (typeof translationCode !== 'string' || !/^[A-Z0-9]{2,12}$/.test(translationCode)) return null;
  if (typeof bookNumber !== 'number' || !Number.isInteger(bookNumber) || bookNumber < 1 || bookNumber > 66) return null;
  if (typeof chapter !== 'number' || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) return null;
  return { packId, translationCode, bookNumber, chapter };
}

function normalizeRecentPassages(raw: unknown): RecentPassage[] {
  if (!Array.isArray(raw)) return [];
  const items: RecentPassage[] = [];
  for (const entry of raw) {
    const base = normalizeLastPassage(entry);
    if (base === null) continue;
    const rawVerse = (entry as Record<string, unknown>).verse;
    if (typeof rawVerse === 'number' && Number.isInteger(rawVerse) && rawVerse >= 1 && rawVerse <= 176) {
      items.push({ ...base, verse: rawVerse });
    } else {
      items.push(base);
    }
    if (items.length >= 6) break;
  }
  return items;
}

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  theme: null,
  followSystemDark: true,
  wordView: 'card',
  scriptureSize: null,
  leftPanelOpen: true,
  studyPanelOpen: true,
  lastPassage: null,
  signalsStyle: 'quiet',
  navPillStyle: 'labeled',
  bookPickerStyle: 'grid',
  skipVersePicker: false,
  recentPassages: [],
  readerLayout: 'paragraph',
  immersiveScroll: true,
};

/** Coerce anything read from storage (or passed by a caller) into valid preferences. */
export function normalizeAppearance(raw: unknown): AppearancePreferences {
  const value = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const bool = (key: keyof AppearancePreferences): boolean =>
    typeof value[key] === 'boolean' ? (value[key] as boolean) : (DEFAULT_APPEARANCE[key] as boolean);
  const size = value.scriptureSize;
  return {
    theme: typeof value.theme === 'string' && value.theme.length > 0 && value.theme.length <= 32 ? value.theme : null,
    followSystemDark: bool('followSystemDark'),
    wordView: value.wordView === 'interlinear' ? 'interlinear' : 'card',
    scriptureSize: typeof size === 'number' && Number.isFinite(size) && size >= 8 && size <= 64 ? size : null,
    leftPanelOpen: bool('leftPanelOpen'),
    studyPanelOpen: bool('studyPanelOpen'),
    lastPassage: normalizeLastPassage(value.lastPassage),
    signalsStyle: value.signalsStyle === 'labelled' || value.signalsStyle === 'off' ? value.signalsStyle : 'quiet',
    navPillStyle: value.navPillStyle === 'expanded' || value.navPillStyle === 'icon' ? value.navPillStyle : 'labeled',
    bookPickerStyle: value.bookPickerStyle === 'list' ? 'list' : 'grid',
    skipVersePicker: bool('skipVersePicker'),
    recentPassages: normalizeRecentPassages(value.recentPassages),
    readerLayout: value.readerLayout === 'verse' ? 'verse' : 'paragraph',
    immersiveScroll: bool('immersiveScroll'),
  };
}

export interface AppearanceRepositoryOptions {
  readonly localDevice: LocalDeviceAdapter;
  readonly now?: () => number;
}

export class AppearanceRepository {
  private readonly localDevice: LocalDeviceAdapter;
  private readonly now: () => number;

  constructor(options: AppearanceRepositoryOptions) {
    this.localDevice = options.localDevice;
    this.now = options.now ?? Date.now;
  }

  async get(): Promise<AppearancePreferences> {
    const { rows } = await this.localDevice.query<{ value_json: string }>(
      'SELECT value_json FROM workspace_state WHERE key = ?',
      [APPEARANCE_KEY],
    );
    const row = rows[0];
    if (row === undefined) return DEFAULT_APPEARANCE;
    try {
      return normalizeAppearance(JSON.parse(row.value_json));
    } catch {
      return DEFAULT_APPEARANCE;
    }
  }

  /** Merge `patch` into the stored preferences and return the result. */
  async update(patch: Partial<AppearancePreferences>): Promise<AppearancePreferences> {
    const next = normalizeAppearance({ ...(await this.get()), ...patch });
    await this.localDevice.execute(
      `INSERT INTO workspace_state (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      [APPEARANCE_KEY, JSON.stringify(next), new Date(this.now()).toISOString()],
    );
    return next;
  }
}
