import { clockElapsed, clockStart, clockStop, clockSync, clockSet, newClock } from '../clock';
import {
  other,
  type ClockState,
  type CounterSet,
  type Pair,
  type Shootout,
  type Side,
  type TimedAction,
  type TimedRules,
  type TimedSnapshot,
} from '../types';

const emptyCounters = (): CounterSet => ({ fouls: 0, timeouts: 0, yellow: 0, red: 0, corners: 0 });

export function initTimed(_rules: TimedRules, at = 0): TimedSnapshot {
  return {
    family: 'timed',
    state: 'live',
    period: 1,
    phase: 'regular',
    scores: { a: 0, b: 0 },
    byPeriod: [{ a: 0, b: 0 }],
    clock: newClock(at),
    counters: { a: emptyCounters(), b: emptyCounters() },
    shootout: null,
    winner: null,
    addedMinutes: 0,
  };
}

/** Length of a period in ms (regular or overtime); null when the format has no clock. */
export function periodLimitMs(rules: TimedRules, period: number): number | null {
  if (rules.clock === 'none') return null;
  if (period > rules.periods && rules.otTarget) return null;          // untimed "first to N" overtime
  return (period > rules.periods ? rules.otSeconds : rules.periodSeconds) * 1000;
}

export function periodName(rules: TimedRules, period: number): string {
  if (period > rules.periods) {
    const n = period - rules.periods;
    if (rules.overtime === 'extra_time') return `Extra time ${n}`;
    if (rules.overtime === 'golden_goal') return n > 1 ? `Golden goal ${n}` : 'Golden goal';
    return n > 1 ? `OT${n}` : 'OT';
  }
  if (rules.periods === 4) return `Q${period}`;
  if (rules.periods === 2) return period === 1 ? '1st half' : '2nd half';
  if (rules.periods === 3) return `P${period}`;
  if (rules.periods === 1) return 'Match';
  return `Period ${period}`;
}

/** Timeouts allowed in the current half (or overtime period). null = no limit shown. */
export function timeoutLimit(rules: TimedRules, period: number): number | null {
  const l = rules.timeoutLimits;
  if (!l) return rules.timeoutsPerHalf;
  if (period > rules.periods) return l.overtime;
  return period > rules.periods / 2 ? l.secondHalf : l.firstHalf;
}

/** Is the last regular period inside its late window (FIBA: 2:00 or less in Q4)? */
function inLateWindow(s: TimedSnapshot, rules: TimedRules, at: number): boolean {
  const limit = periodLimitMs(rules, s.period);
  if (rules.lateTimeoutSeconds == null || rules.lateTimeoutMax == null || s.period !== rules.periods || limit == null) return false;
  return limit - clockElapsed(s.clock, at) <= rules.lateTimeoutSeconds * 1000;
}

/**
 * Timeouts `side` may have taken in total right now: the half's allowance, reduced in the late window so that no more
 * than `lateTimeoutMax` can still be taken inside it (the surplus shows as already used). null = no limit.
 */
export function timeoutsAllowed(s: TimedSnapshot, rules: TimedRules, side: Side, at: number = s.clock.ref): number | null {
  const limit = timeoutLimit(rules, s.period);
  if (limit == null || !inLateWindow(s, rules, at)) return limit;
  const early = s.counters[side].timeouts - (s.lateTimeouts?.[side] ?? 0);
  return Math.min(limit, early + rules.lateTimeoutMax!);
}

/** Timeouts `side` can still take (never negative). null = no limit. */
export function timeoutsLeft(s: TimedSnapshot, rules: TimedRules, side: Side, at?: number): number | null {
  const allowed = timeoutsAllowed(s, rules, side, at);
  return allowed == null ? null : Math.max(0, allowed - s.counters[side].timeouts);
}

// ─── Shootout maths ──────────────────────────────────────────────────────────

export const shootoutNext = (so: Shootout): Side => {
  const na = so.kicks.a.length;
  const nb = so.kicks.b.length;
  if (na === nb) return so.first;
  return na < nb ? 'a' : 'b';
};

/** Who has won the shootout, if decided: best-of-N with early finish, then sudden death in equal rounds. */
export function shootoutWinner(so: Shootout, rounds: number): Side | null {
  const na = so.kicks.a.length;
  const nb = so.kicks.b.length;
  const ga = so.kicks.a.filter(Boolean).length;
  const gb = so.kicks.b.filter(Boolean).length;
  if (na >= rounds && nb >= rounds) {
    return na === nb && ga !== gb ? (ga > gb ? 'a' : 'b') : null;
  }
  if (ga > gb + (rounds - nb)) return 'a';
  if (gb > ga + (rounds - na)) return 'b';
  return null;
}

// ─── Reducer ─────────────────────────────────────────────────────────────────

const isHalfBoundary = (rules: TimedRules, period: number): boolean => rules.periods >= 2 && period === rules.periods / 2 + 1;

function resetsTimeouts(rules: TimedRules, newPeriod: number): boolean {
  return rules.timeoutLimits
    ? isHalfBoundary(rules, newPeriod) || newPeriod > rules.periods       // each overtime has its own
    : rules.timeoutsPerHalf != null && (isHalfBoundary(rules, newPeriod) || newPeriod === rules.periods + 1);
}

function periodStartCounters(s: TimedSnapshot, rules: TimedRules, newPeriod: number): TimedSnapshot['counters'] {
  const carried = !!rules.otFoulsCarry && newPeriod > rules.periods;     // overtime fouls are 4th-quarter fouls
  const resetFouls =
    !carried &&
    (rules.foulsReset === 'period' || (rules.foulsReset === 'half' && (isHalfBoundary(rules, newPeriod) || newPeriod > rules.periods)));
  const resetTimeouts = resetsTimeouts(rules, newPeriod);
  const next = (c: CounterSet, side: Side): CounterSet => ({
    ...c,
    // A reset still keeps the fouls committed in the interval: they count in the new period.
    fouls: resetFouls ? (s.intervalFouls?.[side] ?? 0) : c.fouls,
    timeouts: resetTimeouts ? 0 : c.timeouts,
  });
  return { a: next(s.counters.a, 'a'), b: next(s.counters.b, 'b') };
}

const bump = (p: Pair | undefined, side: Side, delta: number): Pair => {
  const cur = p ?? { a: 0, b: 0 };
  return { ...cur, [side]: Math.max(0, cur[side] + delta) };
};

/** A foul / timeout / card change, with the bookkeeping the FIBA foul and timeout rules need. */
function applyCounter(s: TimedSnapshot, rules: TimedRules, side: Side, key: keyof CounterSet, delta: number, at?: number): TimedSnapshot {
  const cur = s.counters[side];
  const val = Math.max(0, cur[key] + delta);
  if (val === cur[key]) return s;
  let st: TimedSnapshot = { ...s, counters: { ...s.counters, [side]: { ...cur, [key]: val } } };
  if (key === 'fouls' && rules.otFoulsCarry && s.state === 'break') {
    st = { ...st, intervalFouls: bump(s.intervalFouls, side, val - cur.fouls) };
  }
  if (key === 'timeouts' && rules.lateTimeoutSeconds != null) {
    const taken = s.lateTimeouts?.[side] ?? 0;
    if (delta > 0 && inLateWindow(s, rules, at ?? s.clock.ref)) st = { ...st, lateTimeouts: bump(s.lateTimeouts, side, val - cur.timeouts) };
    else if (delta < 0 && taken > 0) st = { ...st, lateTimeouts: bump(s.lateTimeouts, side, val - cur.timeouts) };
  }
  return st;
}

function shootoutEnabled(rules: TimedRules): boolean {
  return rules.shootout !== 'none';
}

function enterShootout(s: TimedSnapshot, first: Side = 'a'): TimedSnapshot {
  return { ...s, phase: 'shootout', state: 'live', shootout: { first, kicks: { a: [], b: [] } } };
}

/** What happens when a period's time is up. */
function afterTime(s: TimedSnapshot, rules: TimedRules): TimedSnapshot {
  const { a, b } = s.scores;
  const inRegular = s.period <= rules.periods;
  if (inRegular && s.period < rules.periods) return { ...s, state: 'break' };       // quarter / half-time
  if (a !== b) return { ...s, state: 'decided', winner: a > b ? 'a' : 'b' };

  if (inRegular && rules.drawAllowed) return { ...s, state: 'decided', winner: null }; // a draw is a result

  // Level after regular time (or an overtime period) and no draw allowed.
  const otDone = s.period - rules.periods;
  if (rules.overtime === 'repeat_until_winner') return { ...s, state: 'break' };
  if ((rules.overtime === 'extra_time' || rules.overtime === 'golden_goal') && otDone < rules.otPeriods) {
    return { ...s, state: 'break' };
  }
  if (shootoutEnabled(rules)) return enterShootout(s);
  return { ...s, state: 'decided', winner: null };                                      // referee picks the winner
}

function applyScore(s: TimedSnapshot, rules: TimedRules, side: Side, value: number, at?: number): TimedSnapshot {
  if (s.phase === 'shootout' || s.state === 'decided') return s;
  const next = Math.max(0, s.scores[side] + value);
  if (next === s.scores[side]) return s;
  const scores = { ...s.scores, [side]: next };
  const byPeriod = s.byPeriod.map((p, i) => (i === s.period - 1 ? { ...p, [side]: Math.max(0, p[side] + (next - s.scores[side])) } : p));
  let st: TimedSnapshot = { ...s, scores, byPeriod };
  if (value > 0) {
    const overtime = st.period > rules.periods;
    const inOvertime = st.byPeriod.slice(rules.periods).reduce((n, p) => n + p[side], 0);
    const decided =
      overtime && rules.otTarget
        ? inOvertime >= rules.otTarget                                      // replaces the regular target
        : (rules.target != null && next >= rules.target) || (rules.overtime === 'golden_goal' && overtime);
    if (decided) {
      st = { ...st, state: 'decided', winner: side, clock: clockStop(st.clock, at ?? st.clock.ref) };
    }
  }
  return st;
}

/** A countdown never runs past 0:00, however late the stop arrives. */
function stopAtZero(c: ClockState, rules: TimedRules, period: number): ClockState {
  const limit = periodLimitMs(rules, period);
  return rules.clock === 'down' && limit != null && c.elapsedMs > limit ? { ...c, elapsedMs: limit } : c;
}

export function reduceTimed(s: TimedSnapshot, action: TimedAction, rules: TimedRules): TimedSnapshot {
  switch (action.t) {
    case 'clockStart':
      if (s.state !== 'live' || s.phase === 'shootout') return s;
      return { ...s, clock: clockStart(s.clock, action.at) };
    case 'clockStop':
      return { ...s, clock: stopAtZero(clockStop(s.clock, action.at), rules, s.period) };
    case 'clockSync':
      return { ...s, clock: clockSync(s.clock, action.at) };
    case 'clockSet':
      return { ...s, clock: clockSet(action.ms, action.at, s.clock.running) };

    case 'score':
      return applyScore(s, rules, action.side, action.value, action.at);

    case 'endPeriod': {
      if (s.state !== 'live' || s.phase === 'shootout') return s;
      if (s.period > rules.periods && rules.otTarget) return s;           // ends by score only
      const stopped: TimedSnapshot = { ...s, clock: stopAtZero(clockStop(s.clock, action.at), rules, s.period) };
      return afterTime(stopped, rules);
    }

    case 'nextPeriod': {
      if (s.state !== 'break') return s;
      const period = s.period + 1;
      return {
        ...s,
        state: 'live',
        period,
        phase: period > rules.periods ? 'overtime' : 'regular',
        byPeriod: [...s.byPeriod, { a: 0, b: 0 }],
        clock: newClock(s.clock.ref),
        counters: periodStartCounters(s, rules, period),
        addedMinutes: 0,
        ...(s.intervalFouls ? { intervalFouls: { a: 0, b: 0 } } : {}),
        ...(s.lateTimeouts && resetsTimeouts(rules, period) ? { lateTimeouts: { a: 0, b: 0 } } : {}),
      };
    }

    case 'startShootout':
      if (!shootoutEnabled(rules) || s.phase === 'shootout') return s;
      return enterShootout({ ...s, clock: clockStop(s.clock, s.clock.ref) });

    case 'kick': {
      if (s.phase !== 'shootout' || !s.shootout || s.state === 'decided') return s;
      const side = shootoutNext(s.shootout);
      const kicks = { ...s.shootout.kicks, [side]: [...s.shootout.kicks[side], action.scored] };
      const shootout: Shootout = { ...s.shootout, kicks };
      const w = shootoutWinner(shootout, rules.shootoutRounds);
      return { ...s, shootout, state: w ? 'decided' : 'live', winner: w };
    }

    case 'counter':
      return applyCounter(s, rules, action.side, action.key, action.delta, action.at);

    case 'addedTime':
      return { ...s, addedMinutes: Math.max(0, Math.min(30, action.minutes)) };
  }
}

/** Elapsed ms in the current period at local time `at`. */
export const timedElapsed = (s: TimedSnapshot, at: number): number => clockElapsed(s.clock, at);

/** Team fouls ≥ bonusAt → the opponent is in the bonus. */
export const inBonus = (s: TimedSnapshot, rules: TimedRules, side: Side): boolean =>
  rules.bonusAt != null && s.counters[other(side)].fouls >= rules.bonusAt;

export const shootoutScore = (so: Shootout): Pair => ({
  a: so.kicks.a.filter(Boolean).length,
  b: so.kicks.b.filter(Boolean).length,
});
