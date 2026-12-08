/**
 * What a scoreboard shows right now: a live match + the viewer's clock → names, scores, timers and counters.
 * Pure. Timers are worked out from the pushed summary (time left at push + time since), never from the scorer's
 * own clock, so a phone with a wrong clock cannot skew the hall screen.
 */
import type { LiveMatch, LivePlayer } from '../boardTypes';
import { formatClock, viewerElapsed } from '../clock';
import { isDecidingGame, isGamePoint, isMatchPoint, memberIndex, serviceCall, setsNotices, gameTarget } from '../families/sets';
import { periodLimitMs, timeoutLimit, timeoutsLeft } from '../families/timed';
import { gameWord } from '../presets';
import type { LiveRules, SetsRules, SetsSnapshot, Side, TimedRules, TimedSnapshot } from '../types';

export type BoardKind = 'volleyball' | 'basketball' | 'racket';

export interface BoardPlayerRow {
  number: string;
  name: string;
  fouls: number;
  points: number;
  out: boolean;
}

export interface BoardSide {
  key: Side;
  name: string;
  short: string;
  score: string;
  winner: boolean;
  // sets sports
  setsWon: number;
  serving: boolean;
  timeoutsLeft: number | null;
  /** How many timeout slots the current set / half has. */
  timeoutSlots: number | null;
  /** Doubles: both players, with the one serving marked. */
  pair: { name: string; serving: boolean }[] | null;
  // basketball
  fouls: number | null;
  /** The side has reached the team-foul penalty (red square). */
  penalty: boolean;
  possession: boolean;
  players: BoardPlayerRow[] | null;
}

export interface BoardModel {
  kind: BoardKind;
  state: 'live' | 'break' | 'final';
  stateLabel: string;
  court: string | null;
  context: string;
  sides: { a: BoardSide; b: BoardSide };
  /** Set / quarter number ("4", "O", "O2"). */
  period: string;
  periodTitle: string;
  maxPlayerFouls: number;
  clock: { text: string; label: string } | null;
  pause: { kind: 'timeout' | 'interval'; side: Side | null; text: string; label: string } | null;
  shot: { text: string; urgent: boolean } | null;
  /** Sets / games: one box per possible set, filled when finished. */
  games: ({ a: number; b: number } | null)[];
  banner: string;
}

/** Which professional board suits this match; null = use the general tile. */
export function boardKind(m: Pick<LiveMatch, 'rules' | 'snapshot'>): BoardKind | null {
  const r = m.rules;
  const s = m.snapshot;
  if (!r || !s || r.family !== s.family) return null;
  if (r.family === 'timed') return r.preset.startsWith('basketball') ? 'basketball' : null;
  if (r.family === 'sets') {
    if (r.preset.includes('volleyball')) return 'volleyball';
    if (r.preset.startsWith('badminton') || r.preset.startsWith('table_tennis')) return 'racket';
  }
  return null;
}

/**
 * A scoreboard-length name: "NUST Eagles Volleyball Club" → "NEVC", "Ali Raza / Hamza Khan" → "Raza/Khan",
 * and for a person (`person`) "Muhammad Abdullah Siddiqui" → "M. Siddiqui".
 */
export function autoShortName(name: string, person = false): string {
  const full = name.trim().replace(/\s+/g, ' ');
  if (full.length <= 12) return full;
  if (full.includes('/')) {
    const parts = full.split('/').map((p) => p.trim().split(' ').pop() ?? '').filter(Boolean);
    return parts.map((p) => p.slice(0, Math.floor(12 / parts.length) + 1)).join('/').slice(0, 14);
  }
  const words = full.split(' ');
  if (person && words.length >= 2) return `${words[0][0]}. ${words[words.length - 1]}`.slice(0, 14);
  if (words.length >= 3) return words.map((w) => w[0]).join('').toUpperCase().slice(0, 6);
  if (words.length === 2) return `${words[0][0]}. ${words[1]}`.slice(0, 12);
  return full.slice(0, 12);
}

const countdownText = (ms: number): string => formatClock(0, 'down', Math.max(0, ms));

interface Timing {
  /** ms since the shown state was pushed. */
  since: number;
}

function pauseOf(m: LiveMatch, t: Timing, names: { a: string; b: string }): BoardModel['pause'] {
  const p = m.summary?.pause;
  if (!p || m.state === 'finished') return null;
  const left = p.remaining_ms - t.since;
  if (left <= 0) return null;
  const label = p.kind === 'timeout' ? `TIMEOUT${p.side ? ` ${names[p.side]}` : ''}` : 'INTERVAL';
  return { kind: p.kind, side: p.side, text: countdownText(left), label };
}

const emptySide = (key: Side, m: LiveMatch): BoardSide => {
  const e = key === 'a' ? m.a : m.b;
  const name = e?.name ?? (key === 'a' ? 'Side A' : 'Side B');
  return {
    key,
    name,
    short: e?.short?.trim() || autoShortName(name, m.sport === 'badminton' || m.sport === 'table_tennis'),
    score: '0',
    winner: false,
    setsWon: 0,
    serving: false,
    timeoutsLeft: null,
    timeoutSlots: null,
    pair: null,
    fouls: null,
    penalty: false,
    possession: false,
    players: null,
  };
};

function setsModel(m: LiveMatch, kind: BoardKind, s: SetsSnapshot, r: SetsRules, t: Timing, serverNow: number, updated: number): Omit<BoardModel, 'kind' | 'court' | 'context'> {
  const decided = s.state === 'decided' || m.state === 'finished';
  const word = gameWord(r);
  const side = (key: Side): BoardSide => {
    const base = emptySide(key, m);
    const members: LivePlayer[] = (key === 'a' ? m.a : m.b)?.players ?? [];
    let pair: BoardSide['pair'] = null;
    if (kind === 'racket' && r.doubles && members.length === 2) {
      const call = serviceCall(s, r);
      const serving = !decided && call && call.side === key && call.server ? memberIndex(s, key, call.server) : null;
      pair = members.map((p, i) => ({ name: p.name, serving: serving === i }));
    }
    const max = r.timeoutsPerSet ?? null;
    return {
      ...base,
      score: String(decided ? s.setsWon[key] : s.cur[key]),
      winner: decided && s.winner === key,
      setsWon: s.setsWon[key],
      serving: !decided && s.state === 'live' && r.serve !== 'none' && s.server === key,
      timeoutSlots: max,
      timeoutsLeft: max == null ? null : Math.max(0, max - (s.timeouts?.[key] ?? 0)),
      pair,
    };
  };
  const sides = { a: side('a'), b: side('b') };
  const games = Array.from({ length: r.bestOf }, (_, i) => s.games[i] ?? null);
  const index = decided ? Math.max(0, s.games.length - 1) : s.state === 'break' ? s.gameIndex + 1 : s.gameIndex;

  const banner: string[] = [];
  const caps = (k: Side) => sides[k].short.toUpperCase();
  if (decided) {
    const w = s.winner;
    if (w) banner.push(`${caps(w)} WINS ${s.setsWon[w]}–${s.setsWon[w === 'a' ? 'b' : 'a']}`);
  } else if (s.state === 'break') {
    banner.push(`${word.toUpperCase()} BREAK`);
    if (kind === 'racket') banner.push('CHANGE ENDS');
  } else {
    for (const k of ['a', 'b'] as const) {
      if (isMatchPoint(s, r, k)) banner.push(`MATCH POINT ${caps(k)}`);
      else if (isGamePoint(s, r, k)) banner.push(`${word.toUpperCase()} POINT ${caps(k)}`);
    }
    if (setsNotices(s, r).changeEnds) banner.push('CHANGE ENDS');
    if (isDecidingGame(r, s.gameIndex) && banner.length === 0) banner.push(`DECIDING ${word.toUpperCase()} · TO ${gameTarget(r, s.gameIndex)}`);
  }

  const c = m.summary?.clock;
  const clock = c
    ? { text: formatClock(viewerElapsed(c, serverNow, updated), 'up', null), label: r.clock === 'match' ? 'MATCH TIME' : `${word.toUpperCase()} TIME` }
    : r.clock && !decided
      ? { text: '0:00', label: r.clock === 'match' ? 'MATCH TIME' : `${word.toUpperCase()} TIME` }
      : null;

  return {
    state: decided ? 'final' : s.state === 'break' ? 'break' : 'live',
    stateLabel: decided ? 'FINAL' : s.state === 'break' ? `${word.toUpperCase()} BREAK` : 'LIVE',
    sides,
    period: String(index + 1),
    periodTitle: word.toUpperCase(),
    maxPlayerFouls: 0,
    clock,
    pause: pauseOf(m, t, { a: caps('a'), b: caps('b') }),
    shot: null,
    games,
    banner: banner.join('  ·  '),
  };
}

function periodMark(r: TimedRules, period: number): string {
  if (period <= r.periods) return String(period);
  const n = period - r.periods;
  return n > 1 ? `O${n}` : 'O';
}

function timedModel(m: LiveMatch, s: TimedSnapshot, r: TimedRules, t: Timing, serverNow: number, updated: number): Omit<BoardModel, 'kind' | 'court' | 'context'> {
  const decided = s.state === 'decided' || m.state === 'finished';
  const c = m.summary?.clock;
  const elapsed = c ? viewerElapsed(c, serverNow, updated) : null;
  const limit = periodLimitMs(r, s.period);
  // The snapshot as it stands at this moment on the viewer's side (for the late-game timeout limit).
  const now: TimedSnapshot = { ...s, clock: { running: false, elapsedMs: elapsed ?? s.clock.elapsedMs, ref: 0 } };
  const counts = r.counters;

  const side = (key: Side): BoardSide => {
    const base = emptySide(key, m);
    const members: LivePlayer[] = (key === 'a' ? m.a : m.b)?.players ?? [];
    const fouls = counts.includes('team_fouls') ? s.counters[key].fouls : null;
    const max = r.maxPlayerFouls ?? 5;
    return {
      ...base,
      score: String(s.scores[key]),
      winner: decided && s.winner === key,
      timeoutSlots: counts.includes('timeouts') ? timeoutLimit(r, s.period) : null,
      timeoutsLeft: counts.includes('timeouts') ? timeoutsLeft(now, r, key, 0) : null,
      fouls,
      penalty: fouls != null && r.bonusAt != null && fouls >= r.bonusAt,
      possession: !decided && s.possession === key,
      players:
        r.playerFouls && members.length > 0
          ? members.map((p) => {
              const stat = s.players?.[p.id];
              return { number: p.number == null ? '' : String(p.number), name: p.name, fouls: stat?.f ?? 0, points: stat?.p ?? 0, out: (stat?.f ?? 0) >= max };
            })
          : null,
    };
  };
  const sides = { a: side('a'), b: side('b') };

  const clock = elapsed != null && c ? { text: formatClock(elapsed, c.dir, c.limit_ms, c.tenths), label: 'GAME CLOCK' } : null;

  let shot: BoardModel['shot'] = null;
  const sh = m.summary?.shot;
  if (sh && !decided && s.state === 'live') {
    const left = Math.max(0, sh.remaining_ms - (sh.running ? t.since : 0));
    const gameLeft = limit != null && elapsed != null ? limit - elapsed : null;
    if (gameLeft == null || gameLeft >= left) {
      const text = left < 5000 ? (Math.ceil(left / 100) / 10).toFixed(1) : String(Math.ceil(left / 1000));
      shot = { text, urgent: left < 5000 };
    }
  }

  const quarters = r.periods === 4;
  const winner = s.winner;
  const banner: string[] = [];
  if (decided && winner) banner.push(`${sides[winner].short.toUpperCase()} WINS`);
  else if (s.state === 'break') banner.push(m.summary?.state_label?.toUpperCase() ?? 'BREAK');
  if (!decided && s.phase === 'overtime' && r.otTarget) banner.push(`FIRST TO ${r.otTarget}`);

  return {
    state: decided ? 'final' : s.state === 'break' ? 'break' : 'live',
    stateLabel: decided ? 'FINAL' : (m.summary?.state_label ?? 'LIVE').toUpperCase(),
    sides,
    period: periodMark(r, s.period),
    periodTitle: quarters ? 'QUARTER' : 'PERIOD',
    maxPlayerFouls: r.maxPlayerFouls ?? 5,
    clock: decided ? null : clock,
    pause: pauseOf(m, t, { a: sides.a.short.toUpperCase(), b: sides.b.short.toUpperCase() }),
    shot,
    games: s.byPeriod.map((p) => p),
    banner: banner.join('  ·  '),
  };
}

/** Null when this match has no professional board (or the server didn't send its rules). */
export function boardModel(m: LiveMatch, serverNow: number): BoardModel | null {
  const kind = boardKind(m);
  const rules = m.rules as LiveRules | undefined;
  const snap = m.snapshot;
  if (!kind || !rules || !snap) return null;
  const updated = m.updated_at ? Date.parse(m.updated_at) : serverNow;
  const t: Timing = { since: Math.max(0, serverNow - updated) };
  const body =
    snap.family === 'sets' && rules.family === 'sets'
      ? setsModel(m, kind, snap, rules, t, serverNow, updated)
      : snap.family === 'timed' && rules.family === 'timed'
        ? timedModel(m, snap, rules, t, serverNow, updated)
        : null;
  if (!body) return null;
  const context = [m.module_name, m.round_name ?? m.code].filter(Boolean).join(' · ');
  return { kind, court: m.court ?? null, context, ...body };
}

/** Does this board need to redraw faster than once a second (tenths or a shot clock under 5 s)? */
export function boardNeedsFastTick(m: LiveMatch, serverNow: number): boolean {
  const s = m.summary;
  if (!s || m.state === 'finished') return false;
  const since = m.updated_at ? Math.max(0, serverNow - Date.parse(m.updated_at)) : 0;
  if (s.shot?.running && s.shot.remaining_ms - since < 6000) return true;
  const c = s.clock;
  return !!c?.running && !!c.tenths && c.dir === 'down' && c.limit_ms != null && c.limit_ms - (c.elapsed_ms + since) < 61_000;
}
