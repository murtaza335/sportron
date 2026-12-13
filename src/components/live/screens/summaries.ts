// One-line summaries for the Screens page cards and the manage-screen row.
// PURE TypeScript: no React / React Native imports (types only), so it can be unit-tested with plain node.
import type { LiveDisplaySettings, LiveWelcomeSettings } from '@/lib/live';

const LAYOUT_LABEL = { auto: 'Auto', row: 'Side by side', grid: 'Grid' } as const;

export function holdLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = seconds / 60;
  return `${Number.isInteger(m) ? m : m.toFixed(1)} min`;
}

/** "What the screen shows": the switches that are on, joined with " · ". `fieldLabels` = labels of the extra public fields that are on. */
export function contentSummary(d: LiveDisplaySettings, opts: { fieldLabels?: string[]; promoLocked?: boolean } = {}): string {
  const on: string[] = [];
  if (d.show_school) on.push('School');
  for (const l of opts.fieldLabels ?? []) on.push(l);
  if (d.show_module) on.push('Sport');
  if (d.show_court) on.push('Court');
  if (d.show_up_next) on.push('Up next');
  if (d.show_recent) on.push('Recent');
  if (opts.promoLocked || d.show_app_promo) on.push('Footer');
  return on.length ? on.join(' · ') : 'Names and scores only';
}

/** "Courts & layout": `3 courts · Auto · 4 per screen · final 1 min`. */
export function courtsSummary(d: LiveDisplaySettings): string {
  const layout = LAYOUT_LABEL[d.layout] ?? 'Auto';
  if (!d.courts.length) return `No courts pinned · ${layout}`;
  const n = d.courts.length;
  return `${n} court${n === 1 ? '' : 's'} · ${layout} · ${d.max_per_page} per screen · final ${holdLabel(d.final_hold_seconds)}`;
}

/** "Scoreboard look": Standard when nothing is customised, otherwise Custom (+ "· per sport"). */
export function lookSummary(board: { modules?: Record<string, unknown> } | null | undefined): string {
  if (!board) return 'Standard';
  const { modules, ...rest } = board as { modules?: Record<string, unknown> } & Record<string, unknown>;
  const perSport = !!modules && Object.keys(modules).length > 0;
  const custom = Object.keys(rest).length > 0;
  if (!custom && !perSport) return 'Standard';
  return perSport ? 'Custom · per sport' : 'Custom';
}

/** "Welcome screen": On / Off, plus the guest count. */
export function welcomeSummary(w: LiveWelcomeSettings | null | undefined): string {
  const guests = (w?.guests ?? []).filter((g) => g.name.trim()).length;
  const base = w?.enabled ? 'On' : 'Off';
  return guests ? `${base} · ${guests} guest${guests === 1 ? '' : 's'}` : base;
}

/** The "Screens & projector" row on the manage screen. */
export function manageRowSummary(opts: { liveEnabled: boolean; livePublic?: boolean; liveCode?: string; hasVenueTvs?: boolean }): string | null {
  if (opts.liveEnabled && opts.livePublic !== undefined) return opts.livePublic ? `Projector link on${opts.liveCode ? ` · ${opts.liveCode}` : ''}` : 'Projector link off';
  if (opts.hasVenueTvs) return 'Venue TVs';
  return null;
}
