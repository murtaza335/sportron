/**
 * Scoreboard look, set by the organiser (`tournaments.live_display.board`, migration 147). Pure: the projector site
 * and the app resolve it the same way. Defaults live here, the server only stores what the organiser changed.
 */

export type BoardTheme = 'led' | 'modern' | 'light';
export type NameStyle = 'full' | 'short';
export type Swatch = 'red' | 'blue' | 'orange' | 'green' | 'yellow' | 'white' | 'purple' | 'teal';

export const SWATCHES: Record<Swatch, string> = {
  red: '#FF2A2A',
  blue: '#3B82F6',
  orange: '#F97316',
  green: '#22C55E',
  yellow: '#FFD400',
  white: '#FFFFFF',
  purple: '#A855F7',
  teal: '#14B8A6',
};

export const BOARD_PARTS = ['serve', 'timeouts', 'fouls', 'sets', 'shot_clock', 'possession', 'clock', 'countdown', 'players'] as const;
export type BoardPart = (typeof BOARD_PARTS)[number];

/** Allowed size ranges in percent (the server enforces the same). */
export const SCALE_LIMITS = { name_scale: [70, 160], score_scale: [70, 140], clock_scale: [70, 140] } as const;
export type ScaleKey = keyof typeof SCALE_LIMITS;
export const SCALE_STEP = 10;

/** What the server stores: everything optional. `modules` overrides the tournament-wide values for one sport. */
export interface BoardOverrides {
  theme?: BoardTheme;
  name_scale?: number;
  score_scale?: number;
  clock_scale?: number;
  name_style?: NameStyle;
  uppercase?: boolean;
  colors?: { a?: Swatch | null; b?: Swatch | null };
  show?: Partial<Record<BoardPart, boolean>>;
}

export interface BoardSettings extends BoardOverrides {
  modules?: Record<string, BoardOverrides>;
}

export interface BoardStyle {
  theme: BoardTheme;
  name_scale: number;
  score_scale: number;
  clock_scale: number;
  name_style: NameStyle;
  uppercase: boolean;
  colors: { a: Swatch | null; b: Swatch | null };
  /** `players` undefined = the sport's default (on for racket doubles, off for basketball rosters). */
  show: Record<Exclude<BoardPart, 'players'>, boolean> & { players?: boolean };
}

export const DEFAULT_BOARD_STYLE: BoardStyle = {
  theme: 'led',
  name_scale: 100,
  score_scale: 100,
  clock_scale: 100,
  name_style: 'full',
  uppercase: true,
  colors: { a: null, b: null },
  show: { serve: true, timeouts: true, fouls: true, sets: true, shot_clock: true, possession: true, clock: true, countdown: true },
};

const clampScale = (v: unknown, key: ScaleKey, fallback: number): number => {
  const [lo, hi] = SCALE_LIMITS[key];
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
};

function merge(base: BoardStyle, o: BoardOverrides | undefined): BoardStyle {
  if (!o || typeof o !== 'object') return base;
  const swatch = (v: Swatch | null | undefined, fallback: Swatch | null) => (v === undefined ? fallback : v && v in SWATCHES ? v : null);
  return {
    theme: o.theme === 'led' || o.theme === 'modern' || o.theme === 'light' ? o.theme : base.theme,
    name_scale: clampScale(o.name_scale, 'name_scale', base.name_scale),
    score_scale: clampScale(o.score_scale, 'score_scale', base.score_scale),
    clock_scale: clampScale(o.clock_scale, 'clock_scale', base.clock_scale),
    name_style: o.name_style === 'full' || o.name_style === 'short' ? o.name_style : base.name_style,
    uppercase: typeof o.uppercase === 'boolean' ? o.uppercase : base.uppercase,
    colors: { a: swatch(o.colors?.a, base.colors.a), b: swatch(o.colors?.b, base.colors.b) },
    show: { ...base.show, ...(o.show ?? {}) },
  };
}

/** Defaults → tournament settings → the sport's own settings. */
export function resolveBoardStyle(settings: BoardSettings | null | undefined, moduleId?: string | null): BoardStyle {
  const all = merge(DEFAULT_BOARD_STYLE, settings ?? undefined);
  return moduleId ? merge(all, settings?.modules?.[moduleId]) : all;
}

// ─── Editing (organiser's phone) ─────────────────────────────────────────────

/** Sports that have a professional board. */
export type BoardSport = 'volleyball' | 'basketball' | 'badminton' | 'table_tennis';

export function boardSportOf(sport: string, sportKey?: string | null): BoardSport | null {
  const key = sport === 'other' && sportKey ? sportKey : sport;
  if (key === 'beach_volleyball') return 'volleyball';
  return key === 'volleyball' || key === 'basketball' || key === 'badminton' || key === 'table_tennis' ? key : null;
}

const RACKET_PARTS: [BoardPart, string][] = [
  ['serve', 'Who is serving'], ['timeouts', 'Used timeout (T)'], ['sets', 'Game scores'], ['clock', 'Match time'],
  ['countdown', 'Interval countdown'], ['players', 'Both players’ names in doubles'],
];

/** The parts a sport's board has, with the organiser-facing label. */
export const PARTS_BY_SPORT: Record<BoardSport, [BoardPart, string][]> = {
  volleyball: [['serve', 'Serve lights'], ['timeouts', 'Timeouts left'], ['sets', 'Set scores and sets won'], ['clock', 'Set time'], ['countdown', 'Timeout countdown']],
  basketball: [
    ['fouls', 'Team fouls'], ['timeouts', 'Timeouts'], ['shot_clock', 'Shot clock'], ['possession', 'Possession arrow'], ['sets', 'Score by quarter'],
    ['clock', 'Game clock'], ['countdown', 'Timeout and break countdown'], ['players', 'Player names, fouls and points'],
  ],
  badminton: RACKET_PARTS.filter(([part]) => part !== 'timeouts'), // badminton has no timeouts
  table_tennis: RACKET_PARTS,
};

/** Whether a part shows for a sport with this style (player lists are off by default for basketball only). */
export const partShown = (style: BoardStyle, part: BoardPart, sport: BoardSport): boolean =>
  part === 'players' ? (style.show.players ?? sport !== 'basketball') : style.show[part];

const mergeOverrides = (base: BoardOverrides, patch: BoardOverrides): BoardOverrides => ({
  ...base,
  ...patch,
  ...(patch.colors ? { colors: { ...base.colors, ...patch.colors } } : {}),
  ...(patch.show ? { show: { ...base.show, ...patch.show } } : {}),
});

/** The new settings after the organiser changes something, for the whole tournament or one sport. */
export function changeBoard(settings: BoardSettings, moduleId: string | null, patch: BoardOverrides): BoardSettings {
  if (!moduleId) return mergeOverrides(settings, patch);
  const modules = { ...(settings.modules ?? {}) };
  modules[moduleId] = mergeOverrides(modules[moduleId] ?? {}, patch);
  return { ...settings, modules };
}

/** Back to the defaults: one sport follows the tournament again, or the tournament-wide look is cleared. */
export function resetBoard(settings: BoardSettings, moduleId: string | null): BoardSettings {
  if (!moduleId) return settings.modules ? { modules: settings.modules } : {};
  const modules = { ...(settings.modules ?? {}) };
  delete modules[moduleId];
  const { modules: _drop, ...rest } = settings;
  return Object.keys(modules).length ? { ...rest, modules } : rest;
}

export interface Palette {
  bg: string;
  panel: string;
  line: string;
  text: string;
  muted: string;
  clock: string;
  counter: string;
  alert: string;
  off: string;
  score: { a: string; b: string };
  accent: { a: string | null; b: string | null };
}

const THEMES: Record<BoardTheme, Omit<Palette, 'score' | 'accent'> & { score: { a: string; b: string }; accent: { a: string | null; b: string | null } }> = {
  led: {
    bg: '#000000', panel: '#000000', line: '#FFFFFF', text: '#FFFFFF', muted: '#C7CBD1', clock: '#FFD400', counter: '#6CD13A', alert: '#FF2A2A', off: '#26282C',
    score: { a: '#FF2A2A', b: '#FF2A2A' }, accent: { a: null, b: null },
  },
  modern: {
    bg: '#0B0D12', panel: '#151922', line: '#2F3646', text: '#F1F5F9', muted: '#94A3B8', clock: '#F8FAFC', counter: '#22C55E', alert: '#EF4444', off: '#262B38',
    score: { a: '#FFFFFF', b: '#FFFFFF' }, accent: { a: '#3B82F6', b: '#F97316' },
  },
  light: {
    bg: '#F1F5F9', panel: '#FFFFFF', line: '#94A3B8', text: '#0F172A', muted: '#475569', clock: '#9A3412', counter: '#15803D', alert: '#B91C1C', off: '#E2E8F0',
    score: { a: '#0F172A', b: '#0F172A' }, accent: { a: '#2563EB', b: '#EA580C' },
  },
};

/** White (and pale yellow) would vanish on the light theme: use readable stand-ins there. */
const LIGHT_SWAPS: Partial<Record<Swatch, string>> = { white: '#0F172A', yellow: '#A16207', green: '#15803D', teal: '#0F766E' };

export function boardPalette(style: BoardStyle): Palette {
  const t = THEMES[style.theme];
  const colour = (s: Swatch) => (style.theme === 'light' ? (LIGHT_SWAPS[s] ?? SWATCHES[s]) : SWATCHES[s]);
  const side = (k: 'a' | 'b') => {
    const c = style.colors[k];
    return c ? { score: colour(c), accent: colour(c) } : { score: t.score[k], accent: t.accent[k] };
  };
  const a = side('a');
  const b = side('b');
  return { ...t, score: { a: a.score, b: b.score }, accent: { a: a.accent, b: b.accent } };
}
