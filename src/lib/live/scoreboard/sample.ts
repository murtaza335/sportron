/** Made-up matches, built with the real engine, for the organiser's scoreboard preview. */
import type { LiveMatch, LivePlayer } from '../boardTypes';
import { initSnapshot, reduce } from '../engine';
import { resolveRules } from '../presets';
import { summarize } from '../summary';
import type { LiveAction, LiveRules, LiveSnapshot, Side } from '../types';
import type { BoardSport } from './style';

const roster = (prefix: string, names: string[]): LivePlayer[] =>
  names.map((name, i) => ({ id: `${prefix}${i}`, name, number: [4, 7, 9, 11, 14, 23, 32, 41][i] ?? i + 50, captain: i === 0 }));

/** `a` and `b` points, alternating, so neither side wins early. */
function rally(a: number, b: number, at: number): LiveAction[] {
  const out: LiveAction[] = [];
  for (let x = 0, y = 0; x < a || y < b; ) {
    if (x < a) {
      out.push({ t: 'point', side: 'a', at });
      x++;
    }
    if (y < b) {
      out.push({ t: 'point', side: 'b', at });
      y++;
    }
  }
  return out;
}

const game = (a: number, b: number, at: number): LiveAction[] => {
  const winner: Side = a > b ? 'a' : 'b';
  return [...rally(a - (winner === 'a' ? 1 : 0), b - (winner === 'b' ? 1 : 0), at), { t: 'point', side: winner, at }, { t: 'nextGame', at }];
};

export interface SampleMatch {
  match: LiveMatch;
  /** The moment the preview is drawn for. */
  now: number;
}

export function sampleBoardMatch(sport: BoardSport, now: number, names?: { a: string; b: string }, moduleId = 'preview'): SampleMatch {
  const start = now - 754_000;
  let rules: LiveRules;
  let snap: LiveSnapshot;
  let players: { a?: LivePlayer[]; b?: LivePlayer[] } = {};
  let who = names;
  const run = (actions: LiveAction[]) => {
    snap = actions.reduce((s, a) => reduce(s, a, rules), snap);
  };

  if (sport === 'volleyball') {
    who ??= { a: 'NUST Eagles', b: 'Fast Falcons' };
    rules = resolveRules({ sport, matchBestOf: 5 });
    snap = initSnapshot(rules, { firstServer: 'a' });
    run([...game(25, 18, start), ...game(25, 23, start), ...game(20, 25, start), ...rally(11, 10, start), { t: 'point', side: 'a', at: start }]);
  } else if (sport === 'basketball') {
    who ??= { a: 'NUST Eagles', b: 'Fast Falcons' };
    rules = resolveRules({ sport });
    snap = initSnapshot(rules, { at: start });
    players = {
      a: roster('a', ['Hamza Ali', 'Bilal Ahmed', 'Usman Tariq', 'Zain Raza', 'Faraz Khan', 'Omar Sheikh', 'Saad Malik', 'Ahmed Noor']),
      b: roster('b', ['Danish Iqbal', 'Talha Mir', 'Asad Abbasi', 'Moiz Siddiqui', 'Ali Haider', 'Rayyan Shah', 'Ibrahim Zafar', 'Haris Jamil']),
    };
    const quarter: LiveAction[] = [{ t: 'endPeriod', at: start }, { t: 'nextPeriod' }];
    const basket = (side: Side, value: number, i: number): LiveAction => ({ t: 'score', side, value, player: `${side}${i}` });
    run([
      basket('a', 3, 0), basket('b', 2, 1), basket('a', 2, 2), basket('a', 2, 0), ...quarter,
      basket('b', 3, 0), basket('b', 3, 2), basket('a', 2, 1), ...quarter,
      basket('a', 3, 3), basket('b', 2, 1), basket('a', 2, 0), basket('b', 2, 3),
      { t: 'playerFoul', side: 'a', player: 'a1', delta: 1 }, { t: 'playerFoul', side: 'a', player: 'a1', delta: 1 },
      { t: 'playerFoul', side: 'b', player: 'b2', delta: 1 }, { t: 'counter', side: 'b', key: 'fouls', delta: 3 },
      { t: 'possession', side: 'a' }, { t: 'clockSet', ms: 138_000, at: now }, { t: 'clockStart', at: now }, { t: 'shotReset', to: 24, at: now - 6000 },
    ]);
  } else {
    who ??= { a: 'Ali Raza / Hamza Khan', b: 'Usman Tariq / Zain Ahmed' };
    rules = resolveRules({ sport, matchBestOf: sport === 'table_tennis' ? 5 : 3, doublesModule: true });
    snap = initSnapshot(rules, { firstServer: 'a' });
    const pair = (name: string, prefix: string): LivePlayer[] | undefined => {
      const parts = name.split('/').map((p) => p.trim()).filter(Boolean);
      return parts.length === 2 ? parts.map((p, i) => ({ id: `${prefix}${i}`, name: p, number: null })) : undefined;
    };
    players = { a: pair(who.a, 'a'), b: pair(who.b, 'b') };
    run(
      sport === 'table_tennis'
        ? [...game(11, 7, start), ...game(9, 11, start), ...game(11, 4, start), { t: 'takeTimeout', side: 'b', at: start }, ...rally(9, 8, start)]
        : [...game(21, 14, start), ...game(18, 21, start), ...rally(17, 15, start)],
    );
  }

  const final: LiveSnapshot = snap!;
  const match: LiveMatch = {
    match_id: 'preview',
    module_id: moduleId,
    module_name: { volleyball: 'Volleyball', basketball: 'Basketball', badminton: 'Badminton Doubles', table_tennis: 'Table Tennis Doubles' }[sport],
    sport,
    custom_sport_name: null,
    scoring_mode: 'games',
    stage_number: 1,
    bracket_side: null,
    round_number: 1,
    match_number: 1,
    round_name: 'Semi-final',
    code: null,
    status: 'scheduled',
    scheduled_at: null,
    venue: null,
    court: 'Court 1',
    a: { id: 'a', name: who!.a, fields: [], players: players.a },
    b: { id: 'b', name: who!.b, fields: [], players: players.b },
    rules: rules!,
    state: final.state === 'break' ? 'break' : 'live',
    family: rules!.family,
    summary: summarize(final, rules!, { names: who, at: now }),
    snapshot: final,
    seq: 1,
    updated_at: new Date(now).toISOString(),
  };
  return { match, now };
}
