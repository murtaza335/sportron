import { clockSet, clockStart, clockStop, clockSync, newClock } from '../clock';
import { other, type Pair, type Pause, type SetsAction, type SetsRules, type SetsSnapshot, type Side } from '../types';

export function initSets(rules: SetsRules, opts: { firstServer?: Side | null } = {}): SetsSnapshot {
  const first = rules.serve === 'none' ? null : (opts.firstServer ?? 'a');
  return {
    family: 'sets',
    state: 'live',
    games: [],
    cur: { a: 0, b: 0 },
    gameIndex: 0,
    setsWon: { a: 0, b: 0 },
    winner: null,
    firstServer: first,
    server: first,
    serverNumber: rules.serve === 'side_out' && rules.doubles ? 2 : 1,
    lastGameWinner: null,
    ...perGameState(rules),
  };
}

/** State that starts afresh in every game. */
function perGameState(rules: SetsRules): Partial<SetsSnapshot> {
  return {
    ...(rules.doubles && rules.serveOrder === 'badminton' ? { rightPlayer: { a: 1 as const, b: 1 as const } } : {}),
    ...(rules.doubles && rules.serveOrder === 'table_tennis' ? { swappedPair: null } : {}),
    ...(rules.timeoutsPerSet != null ? { timeouts: { a: 0, b: 0 } } : {}),
  };
}

export const setsNeeded = (rules: SetsRules): number => Math.ceil(rules.bestOf / 2);

export function isDecidingGame(rules: SetsRules, gameIndex: number): boolean {
  return rules.bestOf > 1 && gameIndex === rules.bestOf - 1;
}

/** Points needed to win the current game. */
export function gameTarget(rules: SetsRules, gameIndex: number): number {
  return isDecidingGame(rules, gameIndex) && rules.deciderPoints != null ? rules.deciderPoints : rules.pointsToWin;
}

export function gameWinner(cur: Pair, rules: SetsRules, gameIndex: number): Side | null {
  const hi = Math.max(cur.a, cur.b);
  const lo = Math.min(cur.a, cur.b);
  const capped = rules.cap != null && hi >= rules.cap;
  if (capped || (hi >= gameTarget(rules, gameIndex) && hi - lo >= rules.winBy)) {
    return cur.a > cur.b ? 'a' : cur.b > cur.a ? 'b' : null;
  }
  return null;
}

/** Would one more point for `side` win the game right now? */
export function isGamePoint(s: SetsSnapshot, rules: SetsRules, side: Side): boolean {
  if (s.state !== 'live') return false;
  const next = { ...s.cur, [side]: s.cur[side] + 1 };
  return gameWinner(next, rules, s.gameIndex) === side;
}

export function isMatchPoint(s: SetsSnapshot, rules: SetsRules, side: Side): boolean {
  return isGamePoint(s, rules, side) && s.setsWon[side] + 1 >= setsNeeded(rules);
}

/**
 * Reminder flags derived from the score (shown as banners, never forced).
 * `toss`: the next / current game is a deciding set that starts with a new toss, so the referee should confirm who serves.
 */
export function setsNotices(s: SetsSnapshot, rules: SetsRules): { changeEnds: boolean; interval: boolean; toss: boolean } {
  const tossAt = rules.nextSetServe === 'alternate' ? rules.bestOf - 1 : -1;
  if (s.state === 'break') return { changeEnds: false, interval: false, toss: tossAt > 0 && s.gameIndex + 1 === tossAt };
  if (s.state !== 'live') return { changeEnds: false, interval: false, toss: false };
  const hi = Math.max(s.cur.a, s.cur.b);
  const total = s.cur.a + s.cur.b;
  const decider = isDecidingGame(rules, s.gameIndex);
  // Beach volleyball: every N points of the combined score; otherwise once, in the deciding game.
  const every = decider ? (rules.deciderChangeEndsEvery ?? rules.changeEndsEvery) : rules.changeEndsEvery;
  const changeEnds =
    every != null && every > 0
      ? total > 0 && total % every === 0
      : rules.changeEndsAt != null && decider && hi === rules.changeEndsAt;
  return {
    changeEnds,
    interval: rules.intervalAt != null && hi === rules.intervalAt && Math.min(s.cur.a, s.cur.b) < rules.intervalAt,
    toss: tossAt > 0 && s.gameIndex === tossAt && total === 0,
  };
}

/** How many times the serve has changed hands in this game. */
function serveTurn(s: SetsSnapshot, rules: SetsRules, cur: Pair): number {
  const every = rules.serve === 'alternate_5' ? 5 : 2;
  const n = cur.a + cur.b;
  const deuceAt = gameTarget(rules, s.gameIndex) - 1;
  let flips: number;
  if (Math.min(cur.a, cur.b) >= deuceAt) {
    const base = 2 * deuceAt;
    flips = Math.floor(base / every) + (n - base);
  } else {
    flips = Math.floor(n / every);
  }
  return flips;
}

/** Table-tennis style serving derived from the score so undo / manual edits stay consistent. */
function derivedServer(s: SetsSnapshot, rules: SetsRules, cur: Pair, firstServer: Side): Side {
  return serveTurn(s, rules, cur) % 2 === 0 ? firstServer : other(firstServer);
}

export type ServiceCall = {
  /** Serving side. */
  side: Side;
  /** Badminton: the service court, from the server's score (even = right). */
  court: 'right' | 'left' | null;
  /** Doubles only: which player of the serving pair serves, and which player receives. */
  server: 1 | 2 | null;
  receiver: 1 | 2 | null;
};

const partner = (p: 1 | 2): 1 | 2 => (p === 1 ? 2 : 1);

/**
 * Who serves, from where, to whom. Player 1 of a pair is whoever serves (or receives) first for that pair.
 * Badminton: even score = right court; partners swap courts only when their own side scores.
 * Table-tennis doubles: A1 → B1 → A2 → B2, and in the deciding game the receiving pair swaps at the change of ends.
 */
export function serviceCall(s: SetsSnapshot, rules: SetsRules): ServiceCall | null {
  if (s.state !== 'live' || !s.server) return null;
  const side = s.server;
  if (rules.serveOrder === 'badminton') {
    const court = s.cur[side] % 2 === 0 ? 'right' : 'left';
    if (!rules.doubles) return { side, court, server: null, receiver: null };
    const right = s.rightPlayer ?? { a: 1, b: 1 };
    const standing = (x: Side) => (court === 'right' ? right[x] : partner(right[x]));
    return { side, court, server: standing(side), receiver: standing(other(side)) };
  }
  if (rules.serveOrder === 'table_tennis' && rules.doubles && s.firstServer) {
    const turn = serveTurn(s, rules, s.cur) % 4;
    let server = ([1, 1, 2, 2] as const)[turn] as 1 | 2;
    let receiver = ([1, 2, 2, 1] as const)[turn] as 1 | 2;
    if (s.swappedPair === side) server = partner(server);
    if (s.swappedPair === other(side)) receiver = partner(receiver);
    return { side, court: null, server, receiver };
  }
  return null;
}

/**
 * Which listed team member (0 or 1) "player N" of a pair is. The scorer swaps the pair when the other member
 * serves or receives first.
 */
export function memberIndex(s: SetsSnapshot, side: Side, player: 1 | 2): 0 | 1 {
  return (((player - 1) ^ (s.firstPlayer?.[side] ?? 0)) & 1) as 0 | 1;
}

const intervalPause = (at: number | undefined, seconds: number | null | undefined): Pause | null =>
  at != null && seconds != null && seconds > 0 ? { kind: 'interval', side: null, startedAt: at, seconds } : null;

/** Drop a countdown if there is one (play has resumed). */
const withoutPause = (s: SetsSnapshot): SetsSnapshot => (s.pause ? { ...s, pause: null } : s);

/** The set / match timer starts with the first rally. */
function startTimerOnFirstRally(s: SetsSnapshot, rules: SetsRules, at: number | undefined): SetsSnapshot {
  if (!rules.clock || at == null) return s;
  const first = s.cur.a + s.cur.b === 0 && (rules.clock === 'set' || s.gameIndex === 0);
  if (!first || s.setClock?.running) return s;
  return { ...s, setClock: clockStart(s.setClock ?? newClock(at), at) };
}

/** Deciding game of table-tennis doubles: the first time a side reaches the change-of-ends score. */
function swapPairAtChange(s: SetsSnapshot, rules: SetsRules): SetsSnapshot {
  if (rules.serveOrder !== 'table_tennis' || !rules.doubles || rules.changeEndsAt == null || !s.server) return s;
  const reached = isDecidingGame(rules, s.gameIndex) && Math.max(s.cur.a, s.cur.b) >= rules.changeEndsAt;
  if (!reached) return s.swappedPair ? { ...s, swappedPair: null } : s;
  return s.swappedPair ? s : { ...s, swappedPair: other(s.server) };
}

function withServer(s: SetsSnapshot, rules: SetsRules): SetsSnapshot {
  if ((rules.serve === 'alternate_2' || rules.serve === 'alternate_5') && s.firstServer) {
    return { ...s, server: derivedServer(s, rules, s.cur, s.firstServer) };
  }
  return s;
}

function startNextGame(s: SetsSnapshot, rules: SetsRules, at?: number): SetsSnapshot {
  if (s.state !== 'break') return s;
  let first: Side | null = s.firstServer;
  if (rules.serve !== 'none' && rules.nextSetServe === 'alternate') {
    // FIVB 12.2.2: the side that did not serve first in the previous set serves first.
    first = s.firstServer ? other(s.firstServer) : 'a';
  } else if (rules.serve === 'alternate_2' || rules.serve === 'alternate_5' || rules.serve === 'side_out') {
    first = s.firstServer ? other(s.firstServer) : 'a';
  } else if (rules.serve === 'rally_winner') {
    first = s.lastGameWinner ?? s.firstServer;
  }
  return withServer(
    {
      ...s,
      state: 'live',
      gameIndex: s.gameIndex + 1,
      cur: { a: 0, b: 0 },
      firstServer: first,
      server: first,
      serverNumber: rules.serve === 'side_out' && rules.doubles ? 2 : 1,
      ...perGameState(rules),
      // A per-match allowance (table tennis) carries over to the next game.
      ...(rules.timeoutScope === 'match' && s.timeouts ? { timeouts: s.timeouts } : {}),
      ...(s.pause ? { pause: null } : {}),
      // A set timer starts from zero again; a match timer keeps running.
      ...(rules.clock === 'set' && s.setClock ? { setClock: newClock(at ?? s.setClock.ref) } : {}),
    },
    rules,
  );
}

/** Who serves the next rally: during a break, the first server of the coming game. */
export function upcomingServer(s: SetsSnapshot, rules: SetsRules): Side | null {
  if (rules.serve === 'none') return null;
  return s.state === 'break' ? startNextGame(s, rules).server : s.state === 'live' ? s.server : null;
}

/** The referee may pick the server: between games, or at 0–0 before the first rally. */
export function canChooseServer(s: SetsSnapshot, rules: SetsRules): boolean {
  if (rules.serve === 'none') return false;
  return s.state === 'break' || (s.state === 'live' && s.cur.a + s.cur.b === 0);
}

function finishGameIfWon(s: SetsSnapshot, rules: SetsRules, at?: number): SetsSnapshot {
  const w = gameWinner(s.cur, rules, s.gameIndex);
  if (!w) return s;
  const setsWon = { ...s.setsWon, [w]: s.setsWon[w] + 1 };
  const games = [...s.games, s.cur];
  const done = setsWon[w] >= setsNeeded(rules);
  const stopTimer = s.setClock?.running && (done || rules.clock === 'set') && at != null;
  const pause = done ? null : intervalPause(at, rules.breakSeconds);
  return {
    ...s,
    games,
    setsWon,
    cur: { a: 0, b: 0 },
    state: done ? 'decided' : 'break',
    winner: done ? w : null,
    lastGameWinner: w,
    ...(stopTimer ? { setClock: clockStop(s.setClock!, at!) } : {}),
    ...(pause || s.pause ? { pause } : {}),
  };
}

export function reduceSets(s: SetsSnapshot, action: SetsAction, rules: SetsRules): SetsSnapshot {
  switch (action.t) {
    case 'nextGame':
      return startNextGame(s, rules, action.at);

    case 'clockStart':
      if (!rules.clock || s.state === 'decided' || s.setClock?.running) return s;
      return { ...s, setClock: clockStart(s.setClock ?? newClock(action.at), action.at) };

    case 'clockStop':
      return s.setClock?.running ? { ...s, setClock: clockStop(s.setClock, action.at) } : s;

    case 'clockSync':
      return s.setClock?.running ? { ...s, setClock: clockSync(s.setClock, action.at) } : s;

    case 'clockSet':
      return rules.clock ? { ...s, setClock: clockSet(action.ms, action.at, !!s.setClock?.running) } : s;

    case 'takeTimeout': {
      const max = rules.timeoutsPerSet;
      const taken = s.timeouts ?? { a: 0, b: 0 };
      if (max == null || s.state !== 'live' || taken[action.side] >= max) return s;
      const seconds = rules.timeoutSeconds;
      return {
        ...s,
        timeouts: { ...taken, [action.side]: taken[action.side] + 1 },
        ...(seconds ? { pause: { kind: 'timeout' as const, side: action.side, startedAt: action.at, seconds } } : {}),
      };
    }

    case 'endPause':
      return withoutPause(s);

    case 'swapPlayers': {
      if (!rules.doubles || !rules.serveOrder) return s;
      const first = s.firstPlayer ?? { a: 0 as const, b: 0 as const };
      const flip = (x: 0 | 1): 0 | 1 => (x === 0 ? 1 : 0);
      // ITTF 2.13.4: only the first game lets the receiving pair choose. From the second game on, the first receiver
      // is whoever served to the chosen server in the previous game, so the two pairs' orders swap together.
      const game = s.state === 'break' ? s.gameIndex + 1 : s.gameIndex;
      if (rules.serveOrder === 'table_tennis' && game > 0) {
        return { ...s, firstPlayer: { a: flip(first.a), b: flip(first.b) } };
      }
      return { ...s, firstPlayer: { ...first, [action.side]: flip(first[action.side]) } };
    }

    case 'setServer': {
      if (rules.serve === 'none') return s;
      // Choosing the server between games starts the next game at 0–0 (a running interval countdown keeps going).
      const st = s.state === 'break' ? { ...startNextGame(s, rules), pause: s.pause ?? null } : s;
      if (st.state !== 'live') return s;
      if ((rules.serve === 'alternate_2' || rules.serve === 'alternate_5') && st.firstServer) {
        const cur = derivedServer(st, rules, st.cur, st.firstServer);
        const firstServer = cur === action.side ? st.firstServer : other(st.firstServer);
        return withServer({ ...st, firstServer }, rules);
      }
      // At 0–0 this is the game's first server too, so the next game's serve follows from it.
      const atStart = st.cur.a + st.cur.b === 0;
      return { ...st, server: action.side, ...(atStart ? { firstServer: action.side } : {}) };
    }

    case 'point': {
      if (s.state === 'decided') return s;
      let st = s.state === 'break' ? startNextGame(s, rules, action.at) : s;
      st = startTimerOnFirstRally(withoutPause(st), rules, action.at);
      const side = action.side;

      if (rules.serve === 'side_out') {
        const serving = st.server ?? 'a';
        if (side !== serving) {
          // Rally won by the receiving side: second server, or side out.
          if (rules.doubles && st.serverNumber === 1) {
            st = { ...st, serverNumber: 2 };
          } else {
            st = { ...st, server: other(serving), serverNumber: 1 };
          }
          return st;
        }
        st = { ...st, cur: { ...st.cur, [side]: st.cur[side] + 1 } };
        return finishGameIfWon(st, rules, action.at);
      }
      const leadBefore = Math.max(st.cur.a, st.cur.b);

      // Badminton doubles: the serving pair swaps courts when it wins the rally.
      if (st.rightPlayer && st.server === side) {
        st = { ...st, rightPlayer: { ...st.rightPlayer, [side]: partner(st.rightPlayer[side]) } };
      }
      st = { ...st, cur: { ...st.cur, [side]: st.cur[side] + 1 } };
      if (rules.serve === 'rally_winner') st = { ...st, server: side };
      st = swapPairAtChange(withServer(st, rules), rules);
      // The mid-game interval starts when the first side reaches it.
      if (rules.intervalAt != null && leadBefore < rules.intervalAt && st.cur[side] === rules.intervalAt) {
        const pause = intervalPause(action.at, rules.intervalSeconds);
        if (pause) st = { ...st, pause };
      }
      return finishGameIfWon(st, rules, action.at);
    }

    case 'unpoint': {
      // Manual correction of the running game only (Undo is the normal way to take a point back).
      if (s.state !== 'live' || s.cur[action.side] <= 0) return s;
      let st: SetsSnapshot = { ...s, cur: { ...s.cur, [action.side]: s.cur[action.side] - 1 } };
      if (st.rightPlayer && st.server === action.side) {
        st = { ...st, rightPlayer: { ...st.rightPlayer, [action.side]: partner(st.rightPlayer[action.side]) } };
      }
      if (st.pause?.kind === 'interval' && rules.intervalAt != null && Math.max(st.cur.a, st.cur.b) < rules.intervalAt) {
        st = { ...st, pause: null };
      }
      return swapPairAtChange(withServer(st, rules), rules);
    }

    case 'timeout': {
      const max = rules.timeoutsPerSet;
      if (max == null || s.state !== 'live') return s;
      const taken = s.timeouts ?? { a: 0, b: 0 };
      const next = Math.max(0, Math.min(max, taken[action.side] + action.delta));
      if (next === taken[action.side]) return s;
      // Taking a timeout back also ends its countdown.
      const ended = action.delta < 0 && s.pause?.kind === 'timeout' && s.pause.side === action.side;
      return { ...s, timeouts: { ...taken, [action.side]: next }, ...(ended ? { pause: null } : {}) };
    }
  }
}
