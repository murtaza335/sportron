// Hand tests for the live scoring engine (src/lib/live). No test runner in this repo, so:
//   npx tsc --ignoreConfig --ignoreDeprecations 6.0 --strict --target es2020 --module commonjs \
//       --moduleResolution node --skipLibCheck --outDir /tmp/live-out src/lib/live/index.ts
//   node docs/live-match/engine-tests.cjs /tmp/live-out
const path = require('path');
const L = require(path.resolve(process.argv[2] || '/tmp/live-out', 'index.js'));

let passed = 0;
function ok(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  passed++;
}
function eq(actual, expected, msg) {
  ok(JSON.stringify(actual) === JSON.stringify(expected), `${msg} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const rules = (id, o = {}) => ({ ...L.PRESETS[id], ...o });
const run = (r, snap, actions) => actions.reduce((s, a) => L.reduce(s, a, r), snap);
const pts = (side, n) => Array.from({ length: n }, () => ({ t: 'point', side }));
/** alternate points so both sides reach a given score without anyone winning early */
const scoreTo = (a, b) => {
  const out = [];
  let x = 0, y = 0;
  while (x < a || y < b) {
    if (x < a) { out.push({ t: 'point', side: 'a' }); x++; }
    if (y < b) { out.push({ t: 'point', side: 'b' }); y++; }
  }
  return out;
};

// ── Table tennis 11 ──────────────────────────────────────────────────────────
{
  const r = rules('table_tennis_11', { bestOf: 5 });
  let s = L.initSnapshot(r, { firstServer: 'a' });
  eq(s.server, 'a', 'TT first server');
  s = run(r, s, scoreTo(1, 0)); eq(s.server, 'a', 'TT server after 1 point');
  s = run(r, s, scoreTo(2, 0).slice(1)); // 2-0 total
  eq(s.cur, { a: 2, b: 0 }, 'TT 2-0');
  eq(s.server, 'b', 'TT server changes after 2 points');
  s = run(r, L.initSnapshot(r), scoreTo(10, 10));
  eq(s.cur, { a: 10, b: 10 }, 'TT deuce reached');
  eq(s.server, 'a', 'TT at 10-10 (20 pts) server back to first');
  s = run(r, s, [{ t: 'point', side: 'a' }]);
  eq(s.server, 'b', 'TT at deuce server alternates every point');
  eq(s.state, 'live', 'TT 11-10 is not a game');
  s = run(r, s, [{ t: 'point', side: 'a' }]);
  eq(s.state, 'break', 'TT 12-10 wins the game');
  eq(s.games, [{ a: 12, b: 10 }], 'TT game recorded');
  eq(s.setsWon, { a: 1, b: 0 }, 'TT games won');
  s = run(r, s, [{ t: 'point', side: 'b' }]);
  eq(s.cur, { a: 0, b: 1 }, 'a point in the break starts the next game automatically');
  eq(s.firstServer, 'b', 'TT first server alternates between games');
  // win 3 games
  let m = L.initSnapshot(r);
  for (let g = 0; g < 3; g++) m = run(r, m, [...pts('a', 11), { t: 'nextGame' }]);
  eq(m.state, 'decided', 'TT best of 5 decided after 3 games');
  eq(m.winner, 'a', 'TT winner');
  eq(run(r, m, pts('b', 3)), m, 'no scoring after decided');
  const res = L.toResult(m, r);
  eq([res.scoreA, res.scoreB, res.winner, res.decided], [3, 0, 'a', true], 'TT result mapping');
  eq(res.detail.length, 3, 'TT result detail has the games');
  // manual server correction
  const c = L.reduce(L.initSnapshot(r), { t: 'setServer', side: 'b' }, r);
  eq(c.server, 'b', 'TT manual serve fix');
  const c2 = run(r, c, scoreTo(2, 0));
  eq(c2.server, 'a', 'TT serve continues from the fixed server');
}

// ── Badminton ────────────────────────────────────────────────────────────────
{
  const r = rules('badminton_21');
  let s = run(r, L.initSnapshot(r), scoreTo(20, 20));
  s = run(r, s, pts('a', 1));
  eq(s.state, 'live', 'badminton 21-20 not won');
  s = run(r, s, pts('a', 1));
  eq(s.state, 'break', 'badminton 22-20 won');
  s = run(r, L.initSnapshot(r), scoreTo(29, 29));
  s = run(r, s, pts('b', 1));
  eq(s.state, 'break', 'badminton cap: 30-29 wins');
  eq(s.games[0], { a: 29, b: 30 }, 'badminton cap score');
  eq(s.lastGameWinner, 'b', 'badminton rally winner recorded');
  s = run(r, s, [{ t: 'nextGame' }]);
  eq(s.server, 'b', 'badminton: winner of the last game serves first');
  s = run(r, s, pts('a', 1));
  eq(s.server, 'a', 'badminton: server follows the rally winner');
  const sum = L.summarize(run(r, L.initSnapshot(r), scoreTo(20, 5)), r);
  ok(/Game point A/.test(sum.line), 'badminton summary shows game point');
  const n = L.setsNotices(run(r, L.initSnapshot(r), scoreTo(11, 3)), r);
  eq(n.interval, true, 'badminton interval notice at 11');
}

// ── Volleyball decider to 15 ─────────────────────────────────────────────────
{
  const r = rules('volleyball_25', { bestOf: 5 });
  let s = L.initSnapshot(r);
  for (const w of ['a', 'b', 'a', 'b']) s = run(r, s, [...pts(w, 25), { t: 'nextGame' }]);
  eq(s.setsWon, { a: 2, b: 2 }, 'volleyball 2-2 after four sets');
  eq(s.gameIndex, 4, 'fifth set');
  s = run(r, s, scoreTo(14, 14));
  s = run(r, s, pts('a', 1));
  eq(s.state, 'live', 'volleyball 15-14 in the decider is not a win');
  s = run(r, s, pts('a', 1));
  eq(s.state, 'decided', 'volleyball 16-14 wins the decider (target 15, win by 2)');
  const early = run(r, L.initSnapshot(r), scoreTo(24, 24));
  eq(run(r, early, pts('a', 1)).state, 'live', 'volleyball 25-24 not won');
  eq(L.setsNotices(run(r, L.initSnapshot(r, {}), []), r).changeEnds, false, 'no change-ends notice outside the decider');
  const d = run(r, { ...L.initSnapshot(r), gameIndex: 4, setsWon: { a: 2, b: 2 } }, scoreTo(8, 3));
  eq(L.setsNotices(d, r).changeEnds, true, 'volleyball change-ends notice at 8 in the decider');
  const bo3 = L.resolveRules({ sport: 'volleyball', matchBestOf: 3 });
  eq(bo3.bestOf, 3, 'matchBestOf overrides the preset');
}

// ── Pickleball side-out (doubles) ────────────────────────────────────────────
{
  const r = rules('pickleball_11_sideout');
  let s = L.initSnapshot(r, { firstServer: 'a' });
  eq([s.server, s.serverNumber], ['a', 2], 'pickleball starts with server 2');
  s = run(r, s, pts('a', 2));
  eq(s.cur, { a: 2, b: 0 }, 'only the serving side scores');
  s = run(r, s, pts('b', 1));
  eq([s.server, s.serverNumber, s.cur], ['b', 1, { a: 2, b: 0 }], 'receiver wins rally against server 2 → side out');
  s = run(r, s, pts('b', 1));
  eq(s.cur, { a: 2, b: 1 }, 'new server scores');
  s = run(r, s, pts('a', 1));
  eq([s.server, s.serverNumber], ['b', 2], 'first fault → second server');
  s = run(r, s, pts('a', 1));
  eq([s.server, s.serverNumber], ['a', 1], 'second fault → side out');
  eq(L.summarize(s, r).line.includes('2–1–1'), true, 'pickleball call shown');
  const single = rules('pickleball_11_sideout', { doubles: false });
  let t = L.initSnapshot(single, { firstServer: 'a' });
  t = run(single, t, pts('b', 1));
  eq([t.server, t.serverNumber], ['b', 1], 'singles: any fault is a side out');
  let w = L.initSnapshot(r, { firstServer: 'a' });
  for (let i = 0; i < 11; i++) w = run(r, w, pts('a', 1));
  eq(w.state, 'break', 'pickleball game to 11 with serving-side scoring');
}

// ── Squash / pickleball rally / beach volleyball ─────────────────────────────
{
  const sq = rules('squash_11');
  eq(run(sq, L.initSnapshot(sq), scoreTo(11, 9)).state, 'break', 'squash 11-9');
  eq(run(sq, L.initSnapshot(sq), scoreTo(11, 10)).state, 'live', 'squash 11-10 continues');
  const bv = rules('beach_volleyball_21');
  eq(run(bv, L.initSnapshot(bv), pts('a', 21)).state, 'break', 'beach volleyball to 21');
}

// ── Tennis ───────────────────────────────────────────────────────────────────
{
  const r = rules('tennis_bo3');
  let s = L.initSnapshot(r, { firstServer: 'a' });
  const label = (snap) => [L.summarize(snap, r).a, L.summarize(snap, r).b];
  s = run(r, s, pts('a', 1)); eq(label(s), ['15', '0'], '15-0');
  s = run(r, s, scoreTo(3, 3).slice(1)); // reach 3-3 total points → 40-40
  eq(label(s), ['40', '40'], '40-40');
  eq(L.summarize(s, r).line.includes('Deuce'), true, 'deuce flagged');
  s = run(r, s, pts('a', 1)); eq(label(s), ['AD', '40'], 'advantage');
  s = run(r, s, pts('b', 1)); eq(label(s), ['40', '40'], 'back to deuce');
  s = run(r, s, pts('a', 2));
  eq(s.games, { a: 1, b: 0 }, 'game won from deuce');
  eq(s.server, 'b', 'server alternates each game');
  // golden point
  const g = rules('tennis_short_sets');
  let gs = run(g, L.initSnapshot(g), scoreTo(3, 3));
  eq(L.summarize(gs, g).line.includes('Deciding point'), true, 'golden point flagged');
  gs = run(g, gs, pts('b', 1));
  eq(gs.games, { a: 0, b: 1 }, 'golden point wins the game');
  // set to 6-4, then a tiebreak set
  let t = L.initSnapshot(r, { firstServer: 'a' });
  const game = (w) => pts(w, 4);
  t = run(r, t, [...game('a'), ...game('b'), ...game('a'), ...game('b'), ...game('a'), ...game('b'), ...game('a'), ...game('b'), ...game('a'), ...game('b'), ...game('a'), ...game('b')]);
  eq(t.tb, 'tiebreak', '6-6 starts a tiebreak');
  eq(t.tbFirst, 'a', 'tiebreak first server is the next server');
  t = run(r, t, pts('a', 1));
  eq(t.server, 'b', 'tiebreak: first server serves one point, then the other');
  t = run(r, t, pts('b', 1));
  eq(t.server, 'b', 'tiebreak: two points each turn');
  t = run(r, t, pts('b', 1));
  eq(t.server, 'a', 'tiebreak serve rotates after two');
  t = run(r, t, [...pts('a', 5), ...pts('b', 0)]);
  const done = run(r, t, pts('a', 1));
  eq([done.state, done.sets[0]], ['break', { a: 7, b: 6, tb: { a: 7, b: 2 } }], 'tiebreak 7-2 gives the set 7-6 with the tiebreak recorded');
  eq(done.server, 'b', 'after a tiebreak the other player serves first');
  // match: two straight sets
  let m = L.initSnapshot(r);
  const setTo = (w) => Array.from({ length: 6 }, () => pts(w, 4)).flat();
  m = run(r, m, [...setTo('a'), ...setTo('a')]);
  eq([m.state, m.winner, m.setsWon], ['decided', 'a', { a: 2, b: 0 }], 'tennis bo3 straight sets');
  const res = L.toResult(m, r);
  eq([res.scoreA, res.scoreB, res.detail], [2, 0, [{ a: 6, b: 0 }, { a: 6, b: 0 }]], 'tennis result detail');
  // super tiebreak decider
  const st = rules('tennis_bo3_stb');
  let sm = L.initSnapshot(st);
  const stSet = (w) => Array.from({ length: 6 }, () => pts(w, 4)).flat();
  sm = run(st, sm, [...stSet('a'), ...stSet('b')]);
  eq([sm.setIndex, sm.state], [1, 'break'], 'in break after set 2');
  sm = run(st, sm, [{ t: 'nextSet' }]);
  eq(sm.tb, 'super', 'third set is a super tiebreak');
  sm = run(st, sm, scoreTo(9, 9)); sm = run(st, sm, pts('a', 1));
  eq(sm.state, 'live', 'super tiebreak 10-9 not won');
  sm = run(st, sm, pts('a', 1));
  eq([sm.state, sm.winner], ['decided', 'a'], 'super tiebreak 11-9 wins the match');
  eq(L.toResult(sm, st).detail.at(-1), { a: 1, b: 0 }, 'super tiebreak recorded as 1-0');
  // pro set
  const ps = rules('tennis_pro_set_8');
  let p = L.initSnapshot(ps);
  p = run(ps, p, Array.from({ length: 8 }, () => pts('a', 4)).flat());
  eq(p.state, 'decided', 'pro set to 8');
  // advantage final set: no tiebreak
  const adv = rules('tennis_bo3', { finalSet: 'advantage' });
  let a = { ...L.initSnapshot(adv), setIndex: 2, setsWon: { a: 1, b: 1 } };
  const alt = Array.from({ length: 6 }, () => [...game('a'), ...game('b')]).flat();
  a = run(adv, a, alt);
  eq([a.tb, a.games], ['none', { a: 6, b: 6 }], 'advantage final set has no tiebreak at 6-6');
}

// ── Basketball ───────────────────────────────────────────────────────────────
{
  const r = rules('basketball_fiba');
  let s = L.initSnapshot(r, { at: 0 });
  s = run(r, s, [{ t: 'score', side: 'a', value: 3 }, { t: 'score', side: 'b', value: 2 }, { t: 'score', side: 'a', value: 1 }]);
  eq(s.scores, { a: 4, b: 2 }, 'basketball scoring');
  s = run(r, s, [{ t: 'score', side: 'b', value: -1 }]);
  eq(s.scores.b, 1, 'basketball −1 correction');
  s = run(r, s, [{ t: 'score', side: 'b', value: -5 }]);
  eq(s.scores.b, 0, 'score never below 0');
  // clock
  s = run(r, s, [{ t: 'clockStart', at: 1000 }]);
  eq(L.timedElapsed(s, 6000), 5000, 'clock runs');
  s = run(r, s, [{ t: 'clockStop', at: 11000 }]);
  eq(L.timedElapsed(s, 99999), 10000, 'clock stops');
  const sm = L.summarize(s, r, { at: 11000 });
  eq([sm.clock.dir, sm.clock.limit_ms, sm.clock.elapsed_ms, sm.clock.running], ['down', 600000, 10000, false], 'summary clock');
  eq(L.formatClock(sm.clock.elapsed_ms, sm.clock.dir, sm.clock.limit_ms), '9:50', 'countdown format');
  // fouls reset each period, timeouts counted
  s = run(r, s, [{ t: 'counter', side: 'a', key: 'fouls', delta: 1 }, { t: 'counter', side: 'a', key: 'fouls', delta: 1 }, { t: 'counter', side: 'a', key: 'timeouts', delta: 1 }]);
  eq(s.counters.a.fouls, 2, 'team fouls');
  s = run(r, s, [{ t: 'endPeriod', at: 12000 }]);
  eq([s.state, s.period], ['break', 1], 'end of Q1 → break');
  s = run(r, s, [{ t: 'nextPeriod' }]);
  eq([s.period, s.counters.a.fouls, s.counters.a.timeouts, s.byPeriod.length], [2, 0, 1, 2], 'next period: fouls reset, timeouts kept, new period row');
  // finish regulation level → overtime repeats until a winner
  let g = L.initSnapshot(r, { at: 0 });
  g = run(r, g, [{ t: 'score', side: 'a', value: 2 }, { t: 'score', side: 'b', value: 2 }]);
  for (let p = 1; p <= 3; p++) g = run(r, g, [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }]);
  g = run(r, g, [{ t: 'endPeriod', at: 0 }]);
  eq([g.state, g.period], ['break', 4], 'level after Q4 → overtime next');
  g = run(r, g, [{ t: 'nextPeriod' }]);
  eq([g.phase, g.period, L.periodName(r, g.period)], ['overtime', 5, 'OT'], 'overtime period');
  eq(L.summarize(g, r).clock.limit_ms, 300000, 'overtime is 5 minutes');
  g = run(r, g, [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }]);
  eq(L.periodName(r, g.period), 'OT2', 'a second overtime when still level');
  g = run(r, g, [{ t: 'score', side: 'b', value: 3 }, { t: 'endPeriod', at: 0 }]);
  eq([g.state, g.winner], ['decided', 'b'], 'overtime winner decides');
  const res = L.toResult(g, r);
  eq([res.scoreA, res.scoreB, res.winner, res.needsWinner], [2, 5, 'b', false], 'basketball result incl. overtime');
  eq(res.detail.length, 6, 'one detail row per period incl. OT');
  // 3x3 to 21
  const x = rules('basketball_3x3');
  let h = L.initSnapshot(x);
  h = run(x, h, [{ t: 'score', side: 'a', value: 2 }, { t: 'score', side: 'b', value: 1 }]);
  for (let i = 0; i < 9; i++) h = run(x, h, [{ t: 'score', side: 'a', value: 2 }]);
  eq(h.state, 'live', '3x3 20 points not over');
  h = run(x, h, [{ t: 'score', side: 'a', value: 1 }]);
  eq([h.state, h.winner], ['decided', 'a'], '3x3 first to 21 ends the match at once');
  // bonus indicator
  let b = L.initSnapshot(r);
  b = run(r, b, Array.from({ length: 3 }, () => ({ t: 'counter', side: 'a', key: 'fouls', delta: 1 })));
  eq(L.inBonus(b, r, 'b'), false, 'three team fouls: no penalty yet');
  b = run(r, b, [{ t: 'counter', side: 'a', key: 'fouls', delta: 1 }]);
  eq(L.inBonus(b, r, 'b'), true, 'FIBA 42.1.1: opponent in the bonus after 4 team fouls');
}

// ── Football ─────────────────────────────────────────────────────────────────
{
  const r = rules('football_11');
  let s = L.initSnapshot(r, { at: 0 });
  s = run(r, s, [{ t: 'score', side: 'a', value: 1 }, { t: 'endPeriod', at: 0 }]);
  eq(s.state, 'break', 'half-time');
  eq(L.summarize(s, r).state_label, 'Half-time', 'half-time label');
  s = run(r, s, [{ t: 'nextPeriod' }, { t: 'score', side: 'b', value: 1 }, { t: 'endPeriod', at: 0 }]);
  eq(s.state, 'break', 'level after 90 → extra time (knockout)');
  s = run(r, s, [{ t: 'nextPeriod' }]);
  eq([L.periodName(r, s.period), s.phase], ['Extra time 1', 'overtime'], 'extra time 1');
  s = run(r, s, [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }, { t: 'endPeriod', at: 0 }]);
  eq([s.phase, s.state], ['shootout', 'live'], 'level after extra time → penalties');
  const kick = (v) => ({ t: 'kick', scored: v });
  // a: ✓ ✓ ✓ ✓ ✓ ; b: ✓ ✓ ✗ ✗ ✗ → a wins early?
  let k = s;
  const seq = [true, true, true, true, true, false, false, true, false, false]; // a b a b ...
  const expectedNext = ['a', 'b', 'a', 'b'];
  eq(L.shootoutNext(k.shootout), 'a', 'a kicks first');
  for (let i = 0; i < 4; i++) k = run(r, k, [kick(seq[i])]);
  eq(k.state, 'live', 'not decided after 2 kicks each');
  k = run(r, k, [kick(true), kick(false), kick(true), kick(false)]); // a3 ✓ b3 ✗ a4 ✓ b4 ✗
  eq([k.state, k.winner], ['decided', 'a'], 'early finish: a 4–2 with one kick left each can’t be caught');
  const res = L.toResult(k, r);
  eq([res.scoreA, res.scoreB, res.winner, res.note, res.needsWinner], [1, 1, 'a', 'Pens 4–2', false], 'penalties: level score, shootout winner, note');
  // sudden death
  let sd = s;
  for (let i = 0; i < 10; i++) sd = run(r, sd, [kick(true)]);
  eq(sd.state, 'live', '5–5 after five rounds goes to sudden death');
  sd = run(r, sd, [kick(true), kick(false)]);
  eq([sd.state, sd.winner], ['decided', 'a'], 'sudden death decided after an equal round');
  // league: draw allowed
  const lg = { ...r, drawAllowed: true };
  let d = run(lg, L.initSnapshot(lg), [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }, { t: 'endPeriod', at: 0 }]);
  eq([d.state, d.winner], ['decided', null], 'league: level full time is a draw, no extra time');
  const dr = L.toResult(d, lg);
  eq([dr.draw, dr.needsWinner], [true, false], 'draw flagged in the result');
  // football_school: straight to penalties
  const sc = rules('football_school');
  let q = run(sc, L.initSnapshot(sc), [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }, { t: 'endPeriod', at: 0 }]);
  eq(q.phase, 'shootout', 'school football: level → penalties directly');
  // no shootout, no draw → referee picks
  const bare = rules('football_7', { shootout: 'none' });
  let b2 = run(bare, L.initSnapshot(bare), [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }, { t: 'endPeriod', at: 0 }]);
  eq([b2.state, L.toResult(b2, bare).needsWinner], ['decided', true], 'level without any tie-break needs the referee to pick');
  // added time shown
  const at = run(r, L.initSnapshot(r), [{ t: 'addedTime', minutes: 3 }]);
  eq(L.summarize(at, r).line.includes("+3'"), true, 'added time shown');
  // upward clock past the limit shows "+"
  eq(L.formatClock(2700000 + 61000, 'up', 2700000), '46:01+', 'up-clock past the limit');
}

// ── Handball ─────────────────────────────────────────────────────────────────
{
  const r = rules('handball');
  let s = L.initSnapshot(r);
  s = run(r, s, [{ t: 'score', side: 'a', value: 1 }, { t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }, { t: 'score', side: 'b', value: 1 }, { t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }]);
  eq(L.periodName(r, s.period), 'Extra time 1', 'handball extra time');
  s = run(r, s, [{ t: 'endPeriod', at: 0 }, { t: 'nextPeriod' }, { t: 'endPeriod', at: 0 }]);
  eq(s.phase, 'shootout', 'handball: 7 m throws after extra time');
  eq(L.summarize(s, r).state_label, '7 m throws', '7 m label');
  const t = run(r, s, [{ t: 'kick', scored: true }, { t: 'kick', scored: false }]);
  eq(L.toResult({ ...t, state: 'decided', winner: 'a' }, r).note, '7 m 1–0', 'handball 7 m note');
}

// ── Cricket ──────────────────────────────────────────────────────────────────
{
  const r = rules('cricket_t20');
  const ball = (runs, kind = 'normal') => ({ t: 'ball', runs, kind });
  let s = L.initCricket ? null : null;
  s = L.initSnapshot(r, { firstBat: 'a' });
  s = run(r, s, [ball(4), ball(6), ball(1, 'wide'), ball(0), { t: 'wicket', runs: 0 }, ball(2), ball(1)]);
  eq(s.innings[0].runs, 4 + 6 + 2 + 2 + 1, 'runs incl. wide (1 + 1 run)');
  eq(s.innings[0].thisOver, ['4', '6', '2Wd', '0', 'W', '2', '1'], 'over strip tokens');
  eq(s.innings[0].balls, 6, 'wide does not count as a ball: 7 deliveries, 6 legal');
  eq(s.innings[0].wickets, 1, 'wicket');
  eq(s.innings[0].overDone, true, 'over complete');
  eq(L.inningsOvers(s.innings[0], r), '1.0', 'overs shown as 1.0');
  eq(L.summarize(s, r).a, '15/1', 'summary score 15/1');
  s = run(r, s, [ball(0, 'noball')]);
  eq(s.innings[0].balls, 6, 'no-ball not counted');
  eq(s.innings[0].runs, 16, 'no-ball adds a run');
  eq(s.innings[0].thisOver.at(-1), 'Nb', 'no-ball token');
  s = run(r, s, [ball(1, 'bye'), ball(2, 'legbye')]);
  eq([s.innings[0].extras.b, s.innings[0].extras.lb, s.innings[0].balls], [1, 2, 8], 'byes and leg byes count as balls');
  // end innings 1 by overs
  let t = L.initSnapshot(rules('cricket_6_over'), { firstBat: 'b' });
  const r6 = rules('cricket_6_over');
  t = run(r6, t, Array.from({ length: 36 }, () => ball(1)));
  eq([t.state, t.target, t.innings[0].ended], ['break', 37, true], 'innings ends after 6 overs with target runs+1');
  t = run(r6, t, [{ t: 'nextInnings' }]);
  eq([t.current, t.innings[1].batting], [1, 'a'], 'other side bats second');
  eq(L.summarize(t, r6).line.includes('need 37 off 36'), true, 'chase line');
  // chase won by wickets
  t = run(r6, t, Array.from({ length: 6 }, () => ball(6)).concat(ball(1)));
  eq([t.state, t.winner, t.resultText], ['decided', 'a', 'won by 6 wickets'], 'chase won: result text');
  const res = L.toResult(t, r6, { names: { a: 'Lions', b: 'Tigers' } });
  eq([res.scoreA, res.scoreB, res.winner], [37, 36, 'a'], 'cricket result runs');
  ok(res.note.includes('Tigers 36/0') && res.note.includes('Lions won by 6 wickets'), 'cricket note has both innings + result');
  // defend by runs: all out
  let u = L.initSnapshot(r6, { firstBat: 'a' });
  u = run(r6, u, [ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6), ball(6)]);
  u = run(r6, u, [{ t: 'nextInnings' }, ball(1), ...Array.from({ length: 6 }, () => ({ t: 'wicket', runs: 0 }))]);
  eq([u.state, u.winner, u.resultText], ['decided', 'a', 'won by 215 runs'], 'defended: all out');
  // tie
  let v = L.initSnapshot(r6, { firstBat: 'a' });
  v = run(r6, v, [ball(1), { t: 'endInnings' }, { t: 'nextInnings' }, ball(1)]);
  eq(v.target, 2, 'target after a 1-run innings');
  v = run(r6, v, [{ t: 'endInnings' }]);
  eq([v.state, v.tied, v.winner], ['decided', true, null], 'equal runs when the chase innings ends = tied');
  let w = L.initSnapshot(r6, { firstBat: 'a' });
  w = run(r6, w, [ball(2), { t: 'endInnings' }, { t: 'nextInnings' }, ball(1), ball(1)]);
  eq(w.state, 'live', 'two runs against a target of three: still on');
  w = run(r6, w, [ball(1)]);
  eq(w.state, 'decided', 'chase reaching the target ends it');
  let x = L.initSnapshot(r6, { firstBat: 'a' });
  x = run(r6, x, [ball(2), { t: 'endInnings' }, { t: 'nextInnings' }, ball(1), { t: 'endInnings' }]);
  eq([x.tied, x.winner, x.resultText], [false, 'a', 'won by 1 run'], 'singular run');
  let y = L.initSnapshot(r6, { firstBat: 'a' });
  y = run(r6, y, [ball(2), { t: 'endInnings' }, { t: 'nextInnings' }, ball(2)]);
  eq(y.state, 'live', 'level with the first innings but below the target: the chase goes on');
}

// ── Simple ───────────────────────────────────────────────────────────────────
{
  const r = rules('simple', { target: 5, buttons: [1, 5] });
  let s = L.initSnapshot(r);
  s = run(r, s, [{ t: 'score', side: 'a', value: 1 }, { t: 'score', side: 'b', value: 4 }]);
  eq(s.scores, { a: 1, b: 4 }, 'simple counters');
  s = run(r, s, [{ t: 'score', side: 'b', value: 1 }]);
  eq([s.state, s.winner], ['decided', 'b'], 'simple target reached');
  const open = L.initSnapshot(rules('simple'));
  const res = L.toResult(run(rules('simple'), open, [{ t: 'score', side: 'a', value: 2 }, { t: 'score', side: 'b', value: 2 }]), rules('simple'), { drawAllowed: false });
  eq([res.needsWinner, res.draw], [true, false], 'simple level → needs winner');
  eq(L.toResult(run(rules('simple'), open, []), rules('simple'), { drawAllowed: true }).draw, true, 'simple level with draws allowed');
}

// ── Timeline: undo / redo ────────────────────────────────────────────────────
{
  const r = rules('badminton_21');
  let tl = L.newTimeline(L.initSnapshot(r));
  const A = (a) => (tl = L.applyAction(tl, a, r, { a: 'Ali', b: 'Bilal' }));
  A({ t: 'point', side: 'a' }); A({ t: 'point', side: 'b' });
  eq(L.undoLabel(tl), 'Undo +1 Bilal', 'undo label names what it undoes');
  tl = L.undo(tl, 0);
  eq(tl.present.cur, { a: 1, b: 0 }, 'undo');
  eq(L.redoLabel(tl), 'Redo +1 Bilal', 'redo label');
  tl = L.redo(tl, 0);
  eq(tl.present.cur, { a: 1, b: 1 }, 'redo');
  tl = L.undo(tl, 0);
  A({ t: 'point', side: 'a' });
  eq(L.canRedo(tl), false, 'a new action clears redo');
  // undo across a game boundary reopens the game
  let g = L.newTimeline(L.initSnapshot(r));
  for (let i = 0; i < 21; i++) g = L.applyAction(g, { t: 'point', side: 'a' }, r);
  eq(g.present.state, 'break', 'game ended');
  g = L.undo(g, 0);
  eq([g.present.state, g.present.cur, g.present.games.length], ['live', { a: 20, b: 0 }, 0], 'undo reopens the finished game');
  // no-ops do not create history
  const before = g.past.length;
  g = L.applyAction(g, { t: 'unpoint', side: 'b' }, r);
  eq(g.past.length, before, 'no-op creates no undo entry');
  // clock actions are not history; undo keeps a running clock
  const br = rules('basketball_fiba');
  let c = L.newTimeline(L.initSnapshot(br, { at: 0 }));
  c = L.applyAction(c, { t: 'score', side: 'a', value: 2 }, br);
  c = L.applyAction(c, { t: 'clockStart', at: 1000 }, br);
  eq(c.past.length, 1, 'clock start is not an undo step');
  c = L.applyAction(c, { t: 'score', side: 'b', value: 3 }, br);
  c = L.undo(c, 5000);
  eq([c.present.scores, c.present.clock.running], [{ a: 2, b: 0 }, true], 'undo a score keeps the running clock');
  // undoing end-of-period stops a running clock instead of rewinding it
  let p = L.newTimeline(L.initSnapshot(br, { at: 0 }));
  p = L.applyAction(p, { t: 'clockStart', at: 0 }, br);
  p = L.applyAction(p, { t: 'endPeriod', at: 600000 }, br);
  p = L.undo(p, 601000);
  eq([p.present.state, p.present.clock.running], ['live', false], 'undo of end-of-period leaves the clock stopped');
  // history cap
  let h = L.newTimeline(L.initSnapshot(rules('simple')));
  for (let i = 0; i < L.MAX_HISTORY + 50; i++) h = L.applyAction(h, { t: 'score', side: 'a', value: 1 }, rules('simple'));
  eq(h.past.length, L.MAX_HISTORY, 'history capped');
}

// ── Presets / resolveRules ───────────────────────────────────────────────────
{
  eq(L.defaultPresetId('table_tennis'), 'table_tennis_11', 'default TT');
  eq(L.defaultPresetId('other', 'padel'), 'tennis_bo3', 'More sport: padel');
  eq(L.defaultPresetId('other', 'kabaddi'), 'simple', 'unmapped More sport → simple');
  eq(L.defaultPresetId('other', null), 'simple', 'Other → simple');
  const r = L.resolveRules({ sport: 'badminton', liveRules: { preset: 'badminton_15', cap: 25, bogus: 1, pointsToWin: 'x' }, matchBestOf: 1 });
  eq([r.pointsToWin, r.cap, r.bestOf, r.preset, 'bogus' in r], [15, 25, 1, 'badminton_15', false], 'overrides applied, junk ignored, match best-of wins');
  eq(L.resolveRules({ sport: 'football', drawAllowed: true }).drawAllowed, true, 'draw flag from the module');
  eq(L.resolveRules({ sport: 'tennis', matchBestOf: 7 }).bestOf, 5, 'tennis best-of clamped to 5');
  eq(L.resolveRules({ sport: 'cricket', liveRules: { overs: 12 } }).overs, 12, 'cricket custom overs');
  const lists = L.presetsForSport('basketball');
  ok(lists.mine.length === 4 && lists.rest.length > 10, 'sport presets listed first');
  ok(L.describeRules(L.PRESETS.badminton_21).includes('cap 30'), 'describeRules');
  for (const p of L.PRESET_LIST) {
    const snap = L.initSnapshot(p.rules, { at: 0 });
    const sm = L.summarize(snap, p.rules);
    ok(typeof sm.a === 'string' && typeof sm.state_label === 'string', `summary works for preset ${p.id}`);
    ok(JSON.stringify(snap).length < 2000, `fresh snapshot of ${p.id} is small`);
  }
}


// ── Result form (full-screen Enter result) ───────────────────────────────────
{
  const names = { a: 'Ali', b: 'Bilal' };
  const ev = (f, r, drawAllowed = false) => L.evaluateForm(f, r, { names, drawAllowed });
  const form = (r, patch) => ({ ...L.emptyForm(r), ...patch });

  // badminton best of 3
  const bd = rules('badminton_21');
  eq(L.emptyForm(bd).rows.length, 2, 'best of 3 starts with 2 rows');
  eq(L.maxRows(bd), 3, 'best of 3 allows 3 rows');
  let e = ev(form(bd, { rows: [{ a: 21, b: 18 }, { a: 15, b: 21 }, { a: 21, b: 19 }] }), bd);
  eq([e.scoreA, e.scoreB, e.winner, e.errors.length, e.hints.length], [2, 1, 'a', 0, 0], 'badminton 2-1 clean');
  eq(e.outcome, 'Ali wins 2–1', 'outcome text');
  eq(e.detail.length, 3, 'detail = played games');
  e = ev(form(bd, { rows: [{ a: 21, b: 21 }, { a: 0, b: 0 }] }), bd);
  ok(e.errors[0].includes('Game 1 can’t end level'), 'level game blocks');
  eq(L.saveBlocker(e, form(bd, {})), e.errors[0], 'save blocker shows the first error');
  e = ev(form(bd, {}), bd);
  eq(e.errors, ['Add at least one game score.'], 'empty form needs a game');
  e = ev(form(bd, { rows: [{ a: 21, b: 20 }, { a: 21, b: 10 }] }), bd);
  eq([e.errors.length, e.hints.length, e.hints[0].row], [0, 1, 0], '21-20 is unusual (amber), not blocked');
  e = ev(form(bd, { rows: [{ a: 21, b: 10 }, { a: 21, b: 12 }, { a: 5, b: 3 }] }), bd);
  ok(e.hints.some((h) => h.row === 2 && h.text.includes('already decided')), 'extra game after the match was decided is flagged');
  e = ev(form(bd, { rows: [{ a: 21, b: 10 }, { a: 0, b: 0 }] }), bd);
  ok(e.hints.some((h) => h.text.includes('Nobody has won 2 games')), 'shortened match hint');
  e = ev(form(bd, { rows: [{ a: 21, b: 10 }, { a: 10, b: 21 }] }), bd);
  eq([e.needsWinner, L.saveBlocker(e, form(bd, {}))], [true, 'Scores are level — pick the winner.'], '1-1 in a knockout needs a winner');
  eq(L.saveBlocker(e, form(bd, { winner: 'b' })), null, 'winner picked → can save');
  eq(ev(form(bd, { rows: [{ a: 21, b: 10 }, { a: 10, b: 21 }] }), bd, true).draw, true, '1-1 with draws allowed = draw');

  // tennis
  const tn = rules('tennis_bo3');
  e = ev(form(tn, { rows: [{ a: 6, b: 4 }, { a: 7, b: 6 }] }), tn);
  eq([e.scoreA, e.scoreB, e.errors.length, e.hints.length], [2, 0, 0, 0], 'tennis 6-4 7-6 clean');
  e = ev(form(tn, { rows: [{ a: 6, b: 5 }, { a: 6, b: 0 }] }), tn);
  eq(e.hints.length, 1, 'tennis 6-5 is not a finished set');

  // football / timed
  const fb = rules('football_11');
  e = ev(form(fb, { a: 2, b: 1 }), fb);
  eq([e.scoreA, e.scoreB, e.winner, e.needsWinner], [2, 1, 'a', false], 'football 2-1');
  e = ev(form(fb, { a: 1, b: 1 }), fb);
  eq(e.needsWinner, true, 'football level in a knockout needs a winner');
  e = ev(form(fb, { a: 1, b: 1, pensA: 4, pensB: 3 }), fb);
  eq([e.needsWinner, e.winner, e.autoNote], [false, 'a', 'Pens 4–3'], 'penalties decide a level football match');
  eq(L.composeNote(e, form(fb, { note: 'Great game' })), 'Pens 4–3 · Great game', 'note composed');
  e = ev(form(fb, { a: 1, b: 1 }), fb, true);
  eq([e.draw, e.needsWinner], [true, false], 'football draw allowed');
  e = ev(form(fb, { periodBreakdown: true, rows: [{ a: 1, b: 0 }, { a: 0, b: 2 }] }), fb);
  eq([e.scoreA, e.scoreB, e.winner, e.detail.length], [1, 2, 'b', 2], 'period breakdown sums to the totals');
  const bb = rules('basketball_fiba');
  e = ev(form(bb, { periodBreakdown: true, rows: [{ a: 20, b: 18 }, { a: 22, b: 25 }, { a: 15, b: 15 }, { a: 18, b: 17 }] }), bb);
  eq([e.scoreA, e.scoreB], [75, 75], 'basketball quarters sum');
  eq(L.maxRows(bb), 5, 'basketball: 4 quarters + overtime rows');

  // cricket
  const ck = rules('cricket_t20');
  e = ev(form(ck, { a: 145, b: 140, wktA: 6, wktB: 9, oversA: '20', oversB: '20' }), ck);
  eq([e.winner, e.autoNote], ['a', 'Ali 145/6 (20) · Bilal 140/9 (20)'], 'cricket result + auto note');
  e = ev(form(ck, { a: 100, b: 90, wktA: 11 }), ck);
  ok(e.errors[0].includes('at most 10 wickets'), 'too many wickets blocks');
  e = ev(form(ck, { a: 100, b: 90, oversA: 'abc' }), ck);
  ok(e.errors[0].includes('Overs look like'), 'bad overs block');
  eq(ev(form(ck, { a: 100, b: 100 }), ck).needsWinner, true, 'cricket tie in a knockout needs a winner');

  // simple
  const sm = rules('simple');
  eq(ev(form(sm, { a: 3, b: 3 }), sm, true).draw, true, 'simple draw');

  // edit prefill
  const f = L.formFromMatch(bd, { score_a: 2, score_b: 1, score_detail: [{ a: 21, b: 18 }, { a: 15, b: 21 }, { a: 21, b: 19 }], result_note: 'Walkover', winnerSide: 'a' });
  eq([f.rows.length, f.note, f.winner], [3, '', 'a'], 'prefill from an existing result (walkover note ignored)');
  const f2 = L.formFromMatch(fb, { score_a: 2, score_b: 1, score_detail: [{ a: 1, b: 0 }, { a: 1, b: 1 }], result_note: null, winnerSide: null });
  eq([f2.periodBreakdown, f2.a, f2.b], [true, 2, 1], 'timed prefill with a period breakdown');

  // history
  let h = L.newFormHistory(L.emptyForm(bd));
  h = L.pushForm(h, { ...h.present, rows: [{ a: 1, b: 0 }, { a: 0, b: 0 }] });
  h = L.pushForm(h, { ...h.present, rows: [{ a: 2, b: 0 }, { a: 0, b: 0 }] });
  h = L.undoForm(h);
  eq(h.present.rows[0].a, 1, 'form undo');
  h = L.redoForm(h);
  eq(h.present.rows[0].a, 2, 'form redo');
  h = L.undoForm(L.undoForm(h));
  h = L.pushForm(h, { ...h.present, rows: [{ a: 9, b: 0 }, { a: 0, b: 0 }] });
  eq(h.future.length, 0, 'a new edit clears redo');
  const kept = L.replaceForm(h, { ...h.present, note: 'x' });
  eq(kept.past.length, h.past.length, 'note edits are not undo steps');
}


// ── Board state (applying broadcasts) ────────────────────────────────────────
{
  const sum = (a) => ({ a, b: '0', a_sub: [], b_sub: [], line: '', server: null, clock: null, state_label: 'LIVE' });
  const row = (id, seq, court) => ({ match_id: id, state: 'live', seq, court, summary: sum('1'), updated_at: '2026-11-20T10:00:00Z' });
  const board = { active: true, server_now: '2026-11-20T10:00:05Z', live: [row('m1', 5, 'Court 1'), row('m2', 3, 'Court 2')], recent: [], up_next: [] };
  let r = L.applyScoreEvent(board, { match_id: 'm1', seq: 6, state: 'live', summary: sum('2'), updated_at: '2026-11-20T10:00:06Z' });
  eq([r.refetch, r.board.live[0].summary.a, r.board.live[0].seq, r.board.live[1].seq], [false, '2', 6, 3], 'newer seq applied to its own row only');
  r = L.applyScoreEvent(board, { match_id: 'm1', seq: 5, summary: sum('9') });
  ok(r.board === board && !r.refetch, 'duplicate seq ignored (same object, no re-render)');
  r = L.applyScoreEvent(board, { match_id: 'm1', seq: 4, summary: sum('9') });
  ok(r.board === board, 'older seq ignored');
  eq(L.applyScoreEvent(board, { match_id: 'new', seq: 1 }).refetch, true, 'unknown match → refetch');
  eq(L.applyScoreEvent(board, { match_id: 'm1', seq: 9, state: 'finished' }).refetch, true, 'finished → refetch (it moves lists)');
  eq(L.applyScoreEvent(board, { match_id: 'm2', removed: true }).refetch, true, 'removed → refetch');
  r = L.applyScoreEvent(board, { match_id: 'm2', seq: 4, state: 'break', summary: sum('0') });
  eq([r.board.live[1].state, r.refetch], ['break', false], 'live → break applied in place');
  const one = L.applyScoreToMatch(board.live[0], { match_id: 'm1', seq: 8, state: 'finished', updated_at: 'x' });
  eq([one.match.state, one.match.finished_at], ['finished', 'x'], 'single match: finished is applied and stamped');
  eq(L.applyScoreToMatch(board.live[0], { match_id: 'other', seq: 99 }).match, board.live[0], 'events for other matches ignored');
  eq(L.courtKey('  Court 2 '), L.courtKey('court 2'), 'court keys are case/space insensitive');
  eq(['Court 10', 'Court 2', 'Court 1'].sort(L.compareCourts), ['Court 1', 'Court 2', 'Court 10'], 'natural court order');
  const now = Date.parse('2026-11-20T10:05:00Z');
  eq([L.isStale(board.live[0], now), L.isStale(board.live[0], Date.parse('2026-11-20T10:00:30Z'))], [true, false], 'stale after 90 s without an update');
  eq(L.isStale({ ...board.live[0], summary: { ...sum('1'), clock: { running: true, elapsed_ms: 0, dir: 'down', limit_ms: 1 } } }, now), false, 'a running clock is never stale');
}


// ── Projector layout ─────────────────────────────────────────────────────────
{
  const wide = 16 / 9;
  const g = (n, mode = 'auto', aspect = wide) => { const r = L.gridFor(n, mode, aspect); return [r.cols, r.rows]; };
  // auto = the grid where the boards cover the most of the area (PLAN-screen-fit.md): the shape decides, not the count
  eq(g(1), [1, 1], '1 tile = full screen');
  eq(g(2), [2, 1], '2 tiles side by side on 16:9');
  eq(g(3), [2, 2], '3 tiles on 16:9 = 2x2 (covers more than one thin row)');
  eq(g(4), [2, 2], '4 tiles on 16:9 = 2x2');
  eq(g(4, 'auto', 2.4), [2, 2], '4 tiles on a laptop-shaped area = 2x2, not 4 thin columns');
  eq(g(3, 'auto', 2.4), [3, 1], '3 tiles on a very wide area = one row');
  eq(g(2, 'auto', 2.4), [2, 1], '2 tiles on a very wide area = side by side');
  eq(g(5), [3, 2], '5 tiles = 3x2');
  eq(g(6), [3, 2], '6 tiles = 3x2');
  eq(g(7), [4, 2], '7 tiles = 4x2');
  eq(g(8), [4, 2], '8 tiles = 4x2');
  eq(g(2, 'auto', 1.5), [2, 1], '4:3 screen: 2 tiles side by side (tall boards)');
  eq(g(3, 'auto', 1.5), [2, 2], '4:3 screen: 3 tiles = 2x2');
  eq(g(6, 'auto', 1.25), [2, 3], 'square-ish screen: 6 tiles = 2x3');
  eq(g(2, 'auto', 1), [1, 2], 'square screen: 2 tiles stacked');
  eq(g(3, 'grid'), [2, 2], 'grid mode forces rows and columns');
  eq(g(7, 'grid'), [4, 2], 'grid mode keeps 4 columns for 7');
  eq(g(4, 'row'), [4, 1], 'row mode puts 4 in one row');
  eq(g(6, 'row'), [4, 2], 'row mode wraps beyond 4');
  eq(g(3, 'auto', 0.6), [1, 3], 'portrait stacks up to 3');
  eq(g(5, 'auto', 0.6), [2, 3], 'portrait uses 2 columns above 3');
  eq(g(0), [1, 1], 'no tiles = one cell');
  eq(g(2, 'auto', NaN), [2, 1], 'unknown shape = treated as 16:9');
  for (const a of [0.5, 0.8, 1, 1.25, 1.5, 1.78, 2.1, 2.4, 3]) {
    for (let n = 1; n <= 8; n++) {
      const r = L.gridFor(n, 'auto', a);
      ok(r.cols * r.rows >= n && Math.ceil(n / r.rows) === r.cols && Math.ceil(n / r.cols) === r.rows, `grid ${n} @ ${a} has room and no empty row or column`);
      // auto is never worse than any other grid
      let best = 0;
      for (let c = 1; c <= n; c++) best = Math.max(best, n * L.boardCover(a / c, 1 / Math.ceil(n / c)));
      ok(L.bestFit(n, a).cover * a >= best * 0.995, `grid ${n} @ ${a} covers the most`);
    }
  }
  eq([L.boardHeightFor(16 / 9), L.boardHeightFor(4 / 3), L.boardHeightFor(1), L.boardHeightFor(0.5), L.boardHeightFor(3), L.boardHeightFor(NaN)], [900, 1200, 1600, 1600, 900, 900], 'board canvas follows the tile between 16:9 and 1:1');
  eq([L.boardCover(16, 9), L.boardCover(4, 3), L.boardCover(1, 1)], [144, 12, 1], 'a tile between 16:9 and 1:1 is covered completely');
  eq(Math.round(L.boardCover(1, 2) * 100) / 100, 1, 'a portrait tile is covered by a square board');
  const pg = L.paginate([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4);
  eq([pg.pages.length, pg.pages[2], pg.perPage], [3, [9, 10], 4], 'paginate keeps order');
  eq(L.paginate([], 6).pages, [[]], 'empty = one empty page');
  eq(L.paginate([1, 2], 99).perPage, 8, 'per page capped at 8');

  const ck = L.courtKey; const cmp = L.compareCourts;
  const mm = (id, court, t) => ({ match_id: id, court, started_at: t });
  let tiles = L.buildTiles([mm('a', 'Court 2', '2'), mm('b', 'Court 1', '1'), mm('c', 'court 10', '3')], [], ck, cmp);
  eq(tiles.map((t) => t.court), ['Court 1', 'Court 2', 'court 10'], 'unpinned courts in natural order');
  tiles = L.buildTiles([mm('a', 'Court 2', '2')], ['Court 1', 'Court 2', 'Court 3'], ck, cmp);
  eq(tiles.map((t) => [t.court, t.matches.length, t.pinned]), [['Court 1', 0, true], ['Court 2', 1, true], ['Court 3', 0, true]], 'pinned courts keep a tile even when idle');
  tiles = L.buildTiles([mm('a', ' court 2 ', '2'), mm('x', 'Court 9', '5')], ['Court 2'], ck, cmp);
  eq(tiles.map((t) => [t.court, t.pinned]), [['Court 2', true], ['Court 9', false]], 'pinned order first, case-insensitive match, extras after');
  tiles = L.buildTiles([mm('a', null, '9'), mm('b', null, '3'), mm('c', 'Court 1', '1')], [], ck, cmp);
  eq(tiles.map((t) => t.key), ['court 1', 'match:b', 'match:a'], 'court-less matches come last by start time');
  tiles = L.buildTiles([mm('old', 'Court 1', '1'), mm('new', 'Court 1', '2')], [], ck, cmp);
  eq(tiles[0].matches.map((m) => m.match_id), ['new', 'old'], 'two matches on one court: newest first, none hidden');
  eq(L.buildTiles([mm('a', 'Court 1', '1')], ['Court 1', 'court 1'], ck, cmp).length, 1, 'duplicate pinned court ignored');
}

// ─── NUST sports fixes (docs/organizations/PLAN.md §9) ─────────────────────
{
  const play = (rules, snap, actions) => actions.reduce((x, a) => L.reduce(x, a, rules), snap);
  const pt = (side) => ({ t: 'point', side });

  // basketball: FIBA timeouts 2 / 3 / 1 per overtime
  const fiba = L.PRESETS.basketball_fiba;
  ok(L.timeoutLimit(fiba, 1) === 2 && L.timeoutLimit(fiba, 2) === 2, 'FIBA first half: 2 timeouts');
  ok(L.timeoutLimit(fiba, 3) === 3 && L.timeoutLimit(fiba, 4) === 3, 'FIBA second half: 3 timeouts');
  ok(L.timeoutLimit(fiba, 5) === 1 && L.timeoutLimit(fiba, 6) === 1, 'FIBA overtime: 1 timeout');
  ok(L.timeoutLimit(L.PRESETS.handball, 2) === 2, 'other sports keep per-half timeouts');
  const next = (s) => play(fiba, s, [{ t: 'endPeriod', at: 1 }, { t: 'nextPeriod' }]);
  let b = L.initSnapshot(fiba, { at: 0 });
  b = L.reduce(b, { t: 'counter', side: 'a', key: 'timeouts', delta: 1 }, fiba);
  b = next(b);
  ok(b.counters.a.timeouts === 1, 'timeouts carry inside a half');
  b = next(b);
  ok(b.period === 3 && b.counters.a.timeouts === 0, 'timeouts reset at half-time');
  b = next(next(b));                             // Q3 → Q4 → level → OT1
  ok(b.period === 5, 'level game goes to overtime');
  b = L.reduce(b, { t: 'counter', side: 'a', key: 'timeouts', delta: 1 }, fiba);
  b = next(b);
  ok(b.period === 6 && b.counters.a.timeouts === 0, 'each overtime has its own timeout');

  // basketball: a countdown never runs past 0:00
  let c = L.reduce(L.initSnapshot(fiba, { at: 0 }), { t: 'clockStart', at: 0 }, fiba);
  c = L.reduce(c, { t: 'clockStop', at: 700000 }, fiba);
  ok(c.clock.elapsedMs === 600000 && !c.clock.running, 'late stop clamps to the period length');
  const foot = L.PRESETS.football_11;
  let f = L.reduce(L.initSnapshot(foot, { at: 0 }), { t: 'clockStart', at: 0 }, foot);
  f = L.reduce(f, { t: 'clockStop', at: 2800000 }, foot);
  ok(f.clock.elapsedMs === 2800000, 'count-up clocks keep added time');

  // 3x3: overtime ends at the first side to score 2, not the first basket
  const x = L.PRESETS.basketball_3x3;
  const sc = (side, value) => ({ t: 'score', side, value, at: 1 });
  let t = play(x, L.initSnapshot(x, { at: 0 }), [sc('a', 20), sc('b', 20), { t: 'endPeriod', at: 2 }, { t: 'nextPeriod' }]);
  ok(t.phase === 'overtime' && L.periodLimitMs(x, t.period) === null, '3x3 overtime is untimed');
  ok(L.reduce(t, { t: 'endPeriod', at: 3 }, x) === t, '3x3 overtime cannot be ended by the clock');
  t = L.reduce(t, sc('a', 1), x);
  ok(t.state === 'live', 'one point (21 total) does not end overtime');
  t = L.reduce(t, sc('b', 1), x);
  ok(t.state === 'live', '1–1 in overtime continues');
  ok(L.summarize(t, x).line.includes('First to 2'), 'summary says first to 2');
  t = L.reduce(t, sc('a', 1), x);
  ok(t.state === 'decided' && t.winner === 'a', 'second overtime point wins');
  const reg = L.reduce(L.initSnapshot(x, { at: 0 }), sc('a', 21), x);
  ok(reg.state === 'decided', 'regular time still ends at 21');

  // volleyball: 2 timeouts per set
  const v = L.PRESETS.volleyball_25;
  const to = (side, delta) => ({ t: 'timeout', side, delta });
  let vs = play(v, L.initSnapshot(v), [to('a', 1), to('a', 1), to('a', 1)]);
  ok(vs.timeouts.a === 2 && vs.timeouts.b === 0, 'no third timeout');
  vs = play(v, vs, Array(25).fill(pt('a')));
  vs = L.reduce(vs, { t: 'nextGame' }, v);
  ok(vs.timeouts.a === 0, 'timeouts reset each set');
  const old = { ...L.initSnapshot(v) };
  delete old.timeouts;
  ok(L.reduce(old, to('b', 1), v).timeouts.b === 1, 'older snapshots without timeouts still work');
  const noTo = L.PRESETS.badminton_21;
  const plain = L.initSnapshot(noTo);
  ok(L.reduce(plain, to('a', 1), noTo) === plain, 'sports without timeouts ignore the action');

  // badminton: service court from the server's score; doubles rotation
  const bs = L.PRESETS.badminton_21;
  let s1 = L.initSnapshot(bs, { firstServer: 'a' });
  ok(L.serviceCall(s1, bs).court === 'right' && L.serviceCall(s1, bs).server === null, 'singles: even score, right court');
  s1 = L.reduce(s1, pt('a'), bs);
  ok(L.serviceCall(s1, bs).court === 'left', 'odd score, left court');
  const bd = L.resolveRules({ sport: 'badminton', doublesModule: true });
  ok(bd.doubles === true, 'a doubles module turns doubles on');
  ok(L.resolveRules({ sport: 'badminton', liveRules: { doubles: false }, doublesModule: true }).doubles === false, 'a saved setting wins');
  const call = (s) => { const k = L.serviceCall(s, bd); return `${k.side}${k.server}>${k.receiver} ${k.court}`; };
  let d = L.initSnapshot(bd, { firstServer: 'a' });
  ok(call(d) === 'a1>1 right', '0-0: A1 to B1 from the right');
  d = L.reduce(d, pt('a'), bd);
  ok(call(d) === 'a1>2 left', 'serving side scores: same server, other court, other receiver');
  d = L.reduce(d, pt('b'), bd);
  ok(call(d) === 'b2>1 left', 'side out at 1-1: the player in the left court serves');
  d = L.reduce(d, pt('b'), bd);
  ok(call(d) === 'b2>2 right', 'B scores on serve: same server moves to the right court');
  d = L.reduce(d, pt('a'), bd);
  ok(call(d).startsWith('a'), 'serve returns to A');
  ok(L.reduce(d, { t: 'unpoint', side: 'a' }, bd).rightPlayer.a !== undefined, 'manual correction keeps positions');

  // table tennis doubles: A1→B1, B1→A2, A2→B2, B2→A1
  const tt = L.resolveRules({ sport: 'table_tennis', matchBestOf: 1, doublesModule: true });
  const ttc = (s) => { const k = L.serviceCall(s, tt); const o = k.side === 'a' ? 'b' : 'a'; return `${k.side}${k.server}>${o}${k.receiver}`; };
  let q = L.initSnapshot(tt, { firstServer: 'a' });
  const seen = [ttc(q)];
  for (const side of ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b']) {
    q = L.reduce(q, pt(side), tt);
    if ((q.cur.a + q.cur.b) % 2 === 0) seen.push(ttc(q));
  }
  eq(seen, ['a1>b1', 'b1>a2', 'a2>b2', 'b2>a1', 'a1>b1'], 'doubles rotation every two points');
  const tt3 = L.resolveRules({ sport: 'table_tennis', matchBestOf: 3, doublesModule: true });
  let g = play(tt3, L.initSnapshot(tt3, { firstServer: 'a' }), Array(11).fill(pt('a')));
  g = L.reduce(g, { t: 'nextGame' }, tt3);
  ok(L.serviceCall(g, tt3).side === 'b' && g.swappedPair === null, 'second game: the other pair serves first');
  g = play(tt3, g, Array(11).fill(pt('b')));
  g = L.reduce(g, { t: 'nextGame' }, tt3);
  g = play(tt3, g, Array(4).fill(pt('a')));
  const before = L.serviceCall(g, tt3);
  ok(g.swappedPair === null, 'no swap before 5');
  g = L.reduce(g, pt('a'), tt3);
  ok(g.swappedPair !== null, 'deciding game: receiving pair swaps at 5');
  ok(g.swappedPair !== L.serviceCall(g, tt3).side && before !== null, 'the swapped pair is the receiving one');
  g = L.reduce(g, { t: 'unpoint', side: 'a' }, tt3);
  ok(g.swappedPair === null, 'correcting below 5 undoes the swap');
}

// ── Official rule fixes (docs/live-match/PLAN-pro-scoreboards.md §2) ──────────
const foul = (side, delta = 1) => ({ t: 'counter', side, key: 'fouls', delta });
const toBreak = [{ t: 'endPeriod', at: 0 }];
const next = { t: 'nextPeriod' };
{
  // FIBA 42.1.2–42.1.3: overtime fouls are 4th-quarter fouls; interval fouls count in the next period
  const r = rules('basketball_fiba');
  let s = L.initSnapshot(r);
  s = run(r, s, [foul('a'), foul('a'), ...toBreak]);
  s = run(r, s, [foul('a')]); // during the interval
  s = run(r, s, [next]);
  eq(s.counters.a.fouls, 1, 'interval foul carries into Q2, Q1 fouls are reset');
  s = run(r, s, [...toBreak, next, ...toBreak, next]); // into Q4
  eq(s.counters.a.fouls, 0, 'fouls reset each quarter');
  s = run(r, s, [foul('a'), foul('a'), foul('a'), ...toBreak, foul('b'), next]);
  eq([s.period, s.counters.a.fouls, s.counters.b.fouls], [5, 3, 1], 'overtime keeps the 4th-quarter fouls and adds interval fouls');
  s = run(r, s, [foul('a'), ...toBreak, next]);
  eq(s.counters.a.fouls, 4, 'a second overtime still keeps them');
  // NBA preset still resets in overtime
  const n = rules('basketball_nba');
  let t = L.initSnapshot(n);
  t = run(n, t, [...toBreak, next, ...toBreak, next, ...toBreak, next, foul('a'), ...toBreak, next]);
  eq(t.counters.a.fouls, 0, 'other presets are unchanged');
}
{
  // FIBA 18.2.5: at most 2 timeouts once Q4 shows 2:00 or less
  const r = rules('basketball_fiba');
  let s = L.initSnapshot(r, { at: 0 });
  const to = (side, at, delta = 1) => ({ t: 'counter', side, key: 'timeouts', delta, at });
  s = run(r, s, [...toBreak, next, ...toBreak, next, ...toBreak, next]); // Q4
  eq(s.period, 4, 'in Q4');
  eq(L.timeoutsAllowed(s, r, 'a', 0), 3, '3 in the second half before the late window');
  const late = run(r, s, [{ t: 'clockSet', ms: 8 * 60000, at: 0 }]);
  eq(L.timeoutsLeft(late, r, 'a', 0), 2, 'at 2:00 with none taken only 2 remain');
  let u = run(r, late, [to('a', 0), to('a', 0)]);
  eq([u.counters.a.timeouts, L.timeoutsLeft(u, r, 'a', 0), L.timeoutsLeft(u, r, 'b', 0)], [2, 0, 2], 'both late timeouts used');
  u = run(r, u, [to('a', 0, -1)]);
  eq(L.timeoutsLeft(u, r, 'a', 0), 1, 'removing one gives it back');
  const early = run(r, s, [to('a', 0), { t: 'clockSet', ms: 9 * 60000, at: 0 }]);
  eq(L.timeoutsLeft(early, r, 'a', 0), 2, 'one taken early leaves 2');
  const two = run(r, s, [to('a', 0), to('a', 0), { t: 'clockSet', ms: 9 * 60000, at: 0 }]);
  eq(L.timeoutsLeft(two, r, 'a', 0), 1, 'two taken early leave 1');
  const running = run(r, s, [{ t: 'clockSet', ms: 7 * 60000, at: 0 }, { t: 'clockStart', at: 0 }]);
  eq([L.timeoutsLeft(running, r, 'a', 30000), L.timeoutsLeft(running, r, 'a', 61000)], [3, 2], 'follows the running clock');
}
{
  // Table tennis: one timeout per match; volleyball: 2 per set
  const tt = rules('table_tennis_11');
  let s = L.initSnapshot(tt);
  s = run(tt, s, [{ t: 'timeout', side: 'a', delta: 1 }, { t: 'timeout', side: 'a', delta: 1 }]);
  eq(s.timeouts.a, 1, 'table tennis allows one timeout');
  s = run(tt, s, [...pts('a', 11), { t: 'nextGame' }]);
  eq(s.timeouts.a, 1, 'it stays used in the next game');
  const vb = rules('volleyball_25');
  let v = L.initSnapshot(vb);
  v = run(vb, v, [{ t: 'timeout', side: 'a', delta: 1 }, ...pts('a', 25), { t: 'nextGame' }]);
  eq(v.timeouts.a, 0, 'volleyball timeouts reset each set');
}
{
  // Wording
  const vb = rules('volleyball_25');
  const v = run(vb, L.initSnapshot(vb), pts('a', 24));
  const sum = L.summarize(v, vb, { names: { a: 'Eagles', b: 'Falcons' } });
  eq(sum.line, 'Set 1 · Set point Eagles', 'volleyball talks about sets');
  eq(L.summarize(run(vb, v, pts('a', 1)), vb).state_label, 'Set break', 'set break');
  const old = { ...vb };
  delete old.term;
  eq(L.gameWord(old), 'Set', 'rules stored before `term` existed still say Set');
  eq(L.gameWord(rules('badminton_21')), 'Game', 'badminton says Game');
  const v15 = rules('volleyball_15');
  eq(run(v15, L.initSnapshot(v15), pts('a', 15)).state, 'break', '15-point set');
}
{
  // Rules saved by an older build get the corrected defaults; newer saved choices are kept
  const strip = (r, keys) => {
    const o = { ...r };
    for (const k of keys) delete o[k];
    return o;
  };
  const oldFiba = { ...strip(rules('basketball_fiba'), ['otFoulsCarry', 'lateTimeoutSeconds', 'lateTimeoutMax']), bonusAt: 5 };
  const f = L.resolveRules({ sport: 'basketball', liveRules: oldFiba });
  eq([f.bonusAt, f.otFoulsCarry, f.lateTimeoutMax], [4, true, 2], 'old saved FIBA rules are upgraded');
  const mine = L.resolveRules({ sport: 'basketball', liveRules: { ...rules('basketball_fiba'), bonusAt: 5 } });
  eq(mine.bonusAt, 5, 'a value saved by a current build is respected');
  const oldTt = { ...strip(rules('table_tennis_11'), ['timeoutScope', 'term']), timeoutsPerSet: null };
  const t = L.resolveRules({ sport: 'table_tennis', liveRules: oldTt });
  eq([t.timeoutsPerSet, t.timeoutScope], [1, 'match'], 'old saved table tennis rules get the match timeout');
}

// ── Timers, countdowns, shot clock, players (PLAN-pro-scoreboards §5.2) ───────
const T = 1_000_000;
const ptAt = (side, at) => ({ t: 'point', side, at });
{
  // volleyball: set timer + 30 s timeout
  const r = rules('volleyball_25');
  let s = L.initSnapshot(r);
  ok(!s.setClock, 'no timer before the first rally');
  s = run(r, s, [ptAt('a', T)]);
  eq([s.setClock.running, L.clockElapsed(s.setClock, T + 5000)], [true, 5000], 'set timer starts with the first rally');
  s = run(r, s, [{ t: 'takeTimeout', side: 'b', at: T + 10000 }]);
  eq([s.timeouts.b, s.pause.kind, s.pause.seconds], [1, 'timeout', 30], 'timeout counted and counting down');
  eq(L.pauseRemaining(s.pause, T + 22000), 18000, '30 → 0 countdown');
  const sum = L.summarize(s, r, { at: T + 22000 });
  eq([sum.pause.remaining_ms, sum.pause.side, sum.clock.elapsed_ms], [18000, 'b', 22000], 'summary carries countdown and set duration');
  ok(!L.summarize(s, r, { at: T + 41000 }).pause, 'an expired countdown is left out');
  s = run(r, s, [{ t: 'takeTimeout', side: 'b', at: T + 50000 }]);
  eq(run(r, s, [{ t: 'takeTimeout', side: 'b', at: T + 60000 }]).timeouts.b, 2, 'never more than 2 per set');
  s = run(r, s, [ptAt('b', T + 61000)]);
  eq(s.pause, null, 'a rally ends the countdown');
  s = run(r, s, Array.from({ length: 24 }, (_, i) => ptAt('a', T + 100000 + i)));
  eq([s.state, s.setClock.running], ['break', false], 'set timer stops when the set ends');
  s = run(r, s, [{ t: 'nextGame', at: T + 200000 }]);
  eq([s.setClock.running, s.setClock.elapsedMs, s.timeouts.b], [false, 0, 0], 'new set: timer at zero, timeouts back');
  s = run(r, s, [ptAt('a', T + 210000)]);
  eq(L.clockElapsed(s.setClock, T + 213000), 3000, 'second set timed on its own');
}
{
  // badminton: match timer, interval at 11, break between games
  const r = rules('badminton_21');
  let s = L.initSnapshot(r);
  s = run(r, s, Array.from({ length: 10 }, () => ptAt('a', T)));
  ok(!s.pause, 'no interval at 10');
  s = run(r, s, [ptAt('a', T + 1000)]);
  eq([s.pause.kind, s.pause.seconds], ['interval', 60], 'interval at 11');
  s = run(r, s, [ptAt('b', T + 70000)]);
  eq(s.pause, null, 'play resumes');
  s = run(r, s, Array.from({ length: 11 }, () => ptAt('b', T + 80000)));
  ok(!s.pause, 'only the first side to 11 starts the interval');
  s = run(r, s, Array.from({ length: 10 }, () => ptAt('a', T + 90000)));
  eq([s.state, s.pause.seconds, s.setClock.running], ['break', 120, true], 'break between games; match timer keeps running');
  s = run(r, s, [{ t: 'nextGame', at: T + 95000 }]);
  eq([s.pause, s.setClock.running], [null, true], 'next game');
  s = run(r, s, Array.from({ length: 21 }, () => ptAt('a', T + 100000)));
  eq([s.state, s.setClock.running, s.pause ?? null], ['decided', false, null], 'timer stops with the match');
  // the same match without timestamps still works (older actions)
  const bare = run(r, L.initSnapshot(r), pts('a', 11));
  ok(!bare.pause && !bare.setClock, 'actions without a time start no timers');
}
{
  // table tennis timeout; doubles player order
  const r = rules('table_tennis_11', { doubles: true });
  let s = run(r, L.initSnapshot(r), [{ t: 'takeTimeout', side: 'a', at: T }]);
  eq(s.pause.seconds, 60, 'table tennis timeout is one minute');
  s = run(r, s, [{ t: 'timeout', side: 'a', delta: -1 }]);
  eq([s.timeouts.a, s.pause], [0, null], 'taking it back ends the countdown');
  eq(L.memberIndex(s, 'a', 1), 0, 'first listed member is player 1');
  s = run(r, s, [{ t: 'swapPlayers', side: 'a' }]);
  eq([L.memberIndex(s, 'a', 1), L.memberIndex(s, 'a', 2), L.memberIndex(s, 'b', 1)], [1, 0, 0], 'swapped pair');
}
{
  // basketball: tenths, shot clock, breaks, timeout
  eq(L.formatClock(540_500, 'down', 600_000, true), '59.5', 'tenths in the last minute');
  eq(L.formatClock(540_000, 'down', 600_000, true), '1:00', 'exactly a minute');
  eq(L.formatClock(540_040, 'down', 600_000, true), '1:00', 'just under a minute rounds up to 1:00');
  eq(L.formatClock(599_950, 'down', 600_000, true), '0.1', 'tenths round up');
  eq(L.formatClock(600_000, 'down', 600_000, true), '0.0', 'zero');
  eq(L.formatClock(540_500, 'down', 600_000), '1:00', 'no tenths unless asked');
  const r = rules('basketball_fiba');
  let s = L.initSnapshot(r, { at: T });
  eq(L.shotRemaining(s, T), 24000, 'shot clock ready');
  s = run(r, s, [{ t: 'clockStart', at: T }]);
  eq(L.shotRemaining(s, T + 4000), 20000, 'runs with the game clock');
  s = run(r, s, [{ t: 'clockStop', at: T + 4000 }]);
  eq(L.shotRemaining(s, T + 9000), 20000, 'stops with it');
  s = run(r, s, [{ t: 'shotReset', to: 14, at: T + 9000 }]);
  eq([L.shotRemaining(s, T + 20000), s.shot.base], [14000, 14], 'reset to 14 while stopped stays put');
  s = run(r, s, [{ t: 'clockStart', at: T + 20000 }, { t: 'shotReset', to: 24, at: T + 22000 }]);
  eq(L.shotRemaining(s, T + 25000), 21000, 'reset while running keeps running');
  eq(L.shotRemaining(s, T + 90000), 0, 'never below zero');
  const nearEnd = run(r, s, [{ t: 'clockSet', ms: 590_000, at: T + 25000 }]);
  eq(L.shotVisible(nearEnd, r, T + 25000), false, 'blanked when the period has less time left');
  eq(L.shotVisible(s, r, T + 25000), true, 'otherwise shown');
  ok(L.summarize(s, r, { at: T + 25000 }).shot.remaining_ms === 21000, 'summary carries the shot clock');
  s = run(r, s, [{ t: 'takeTimeout', side: 'a', at: T + 30000 }]);
  eq([s.clock.running, s.shot.running, s.counters.a.timeouts, s.pause.seconds], [false, false, 1, 60], 'timeout stops both clocks');
  s = run(r, s, [{ t: 'clockStart', at: T + 95000 }]);
  eq(s.pause, null, 'restarting the clock ends the timeout');
  s = run(r, s, [{ t: 'clockStop', at: T + 96000 }, { t: 'takeTimeout', side: 'a', at: T + 97000 }]);
  eq(s.counters.a.timeouts, 2, 'second first-half timeout');
  eq(run(r, s, [{ t: 'takeTimeout', side: 'a', at: T + 99000 }]).counters.a.timeouts, 2, 'no third in the first half');
  s = run(r, s, [{ t: 'endPeriod', at: T + 100000 }]);
  eq([s.pause.seconds, s.shot.running], [120, false], '2 minute interval after Q1');
  s = run(r, s, [{ t: 'nextPeriod' }]);
  eq([s.pause, s.shot.base, L.shotRemaining(s, T + 200000)], [null, 24, 24000], 'new quarter resets the shot clock');
  s = run(r, s, [{ t: 'endPeriod', at: T + 300000 }]);
  eq(s.pause.seconds, 900, '15 minute half-time');
  eq(L.summarize(s, r, { at: T + 300000 }).clock.tenths, true, 'viewers know to show tenths');
}
{
  // basketball players
  const r = rules('basketball_fiba');
  let s = L.initSnapshot(r, { at: T });
  const pf = (delta = 1) => ({ t: 'playerFoul', side: 'a', player: 'p1', delta });
  s = run(r, s, [pf(), { t: 'score', side: 'a', value: 3, player: 'p1' }]);
  eq([s.players.p1, s.counters.a.fouls, s.scores.a], [{ s: 'a', f: 1, p: 3 }, 1, 3], 'player foul counts for the team; points credited');
  s = run(r, s, [pf(), pf(), pf(), pf(), pf()]);
  eq([s.players.p1.f, s.counters.a.fouls], [5, 5], 'five fouls is the maximum');
  s = run(r, s, [{ t: 'score', side: 'a', value: -1, player: 'p1' }]);
  eq(s.players.p1.p, 2, 'correction takes the point from the player');
  s = run(r, s, [{ t: 'playerFoul', side: 'b', player: 'p2', delta: 1 }, { t: 'playerFoul', side: 'b', player: 'p2', delta: -1 }]);
  ok(!('p2' in s.players) && s.counters.b.fouls === 0, 'players with nothing recorded are dropped');
  const off = rules('basketball_fiba', { playerFouls: false });
  const o = L.initSnapshot(off);
  eq(run(off, o, [pf()]), o, 'ignored when player fouls are off');
  ok(JSON.stringify(Array.from({ length: 24 }).reduce((x, _, i) => run(r, x, [{ t: 'playerFoul', side: 'a', player: `00000000-0000-0000-0000-0000000000${10 + i}`, delta: 1 }]), L.initSnapshot(r))).length < 4000, 'a full roster stays well inside the 8 KB snapshot limit');
}
{
  // possession and undo behaviour
  const r = rules('basketball_fiba');
  let tl = L.newTimeline(L.initSnapshot(r, { at: T }));
  const act = (a) => (tl = L.applyAction(tl, a, r));
  act({ t: 'possession', side: 'a' });
  eq(tl.present.possession, 'a', 'arrow set');
  act({ t: 'clockStart', at: T });
  act({ t: 'score', side: 'a', value: 2, at: T + 3000 });
  act({ t: 'shotReset', to: 24, at: T + 5000 });
  tl = L.undo(tl, T + 8000);
  eq([tl.present.scores.a, tl.present.clock.running, L.shotRemaining(tl.present, T + 8000)], [0, true, 21000], 'undo keeps both clocks');
  tl = L.undo(tl, T + 8000);
  ok(!tl.present.possession, 'possession can be undone');
  tl = L.newTimeline(L.initSnapshot(r, { at: T }));
  act({ t: 'takeTimeout', side: 'a', at: T });
  tl = L.undo(tl, T + 1000);
  eq([tl.present.counters.a.timeouts, tl.present.pause ?? null], [0, null], 'undo a timeout');
  tl = L.redo(tl, T + 2000);
  eq(tl.present.pause.kind, 'timeout', 'redo brings the running countdown back');
  tl = L.newTimeline(L.initSnapshot(r, { at: T }));
  act({ t: 'clockStart', at: T });
  act({ t: 'endPeriod', at: T + 600000 });
  tl = L.undo(tl, T + 601000);
  tl = L.redo(tl, T + 602000);
  eq([tl.present.state, tl.present.clock.running], ['break', false], 'redoing end of period leaves the clock stopped');
}
{
  // undo across a set end keeps the set timer honest
  const r = rules('volleyball_25');
  let tl = L.newTimeline(L.initSnapshot(r));
  const act = (a) => (tl = L.applyAction(tl, a, r));
  for (let i = 0; i < 25; i++) act(ptAt('a', T + i * 1000));
  eq(tl.present.setClock.running, false, 'stopped at set end');
  tl = L.undo(tl, T + 60000);
  eq([tl.present.state, tl.present.setClock.running, L.clockElapsed(tl.present.setClock, T + 60000)], ['live', true, 60000], 'undoing set point resumes the real set duration');
  tl = L.redo(tl, T + 61000);
  eq([tl.present.state, tl.present.setClock.running], ['break', false], 'redo stops it again');
  let u = L.newTimeline(L.initSnapshot(r));
  u = L.applyAction(u, ptAt('a', T), r);
  u = L.undo(u, T + 1000);
  ok(u.present.cur.a === 0 && u.present.setClock.running, 'undoing the first point does not stop a started set');
}

// ── Professional scoreboards (PLAN-pro-scoreboards §3–4) ──────────────────────
const boardRow = (r, snap, names, extra = {}) => ({
  match_id: 'm', module_id: 'mod', module_name: 'Sport', sport: extra.sport ?? 'other', custom_sport_name: null, scoring_mode: 'score',
  stage_number: 1, bracket_side: null, round_number: 1, match_number: 1, round_name: 'Final', code: null, status: 'scheduled',
  scheduled_at: null, venue: null, court: 'Court 1',
  a: { id: 'a', name: names.a, fields: [], players: extra.pa, short: extra.shortA },
  b: { id: 'b', name: names.b, fields: [], players: extra.pb },
  rules: r, state: snap.state === 'decided' ? 'live' : snap.state, family: r.family, snapshot: snap,
  summary: L.summarize(snap, r, { names, at: extra.at ?? T }), updated_at: new Date(extra.at ?? T).toISOString(),
});
const texts = (pic) => pic.shapes.filter((s) => s.k === 'text').map((s) => s.text);
/** Every shape lies on the canvas and has real numbers. */
const inside = (pic, name) => {
  for (const s of pic.shapes) {
    const xs = [], ys = [];
    if (s.k === 'rect') { xs.push(s.x, s.x + s.w); ys.push(s.y, s.y + s.h); }
    if (s.k === 'circle') { xs.push(s.cx - s.r, s.cx + s.r); ys.push(s.cy - s.r, s.cy + s.r); }
    if (s.k === 'poly') for (const p of s.points.split(' ')) { const [x, y] = p.split(',').map(Number); xs.push(x); ys.push(y); }
    if (s.k === 'text') {
      const w = L.textWidth(s.text, s.size);
      const left = s.anchor === 'start' ? s.x : s.anchor === 'end' ? s.x - w : s.x - w / 2;
      xs.push(left, left + w); ys.push(s.y - s.size * 0.75, s.y);
    }
    const bad = [...xs, ...ys].some((n) => !Number.isFinite(n)) || Math.min(...xs) < -1 || Math.max(...xs) > pic.width + 1 || Math.min(...ys) < -1 || Math.max(...ys) > pic.height + 1;
    if (bad) ok(false, `${name}: shape leaves the canvas ${JSON.stringify(s)}`);
  }
  passed++;
};
/** No text overlaps other text (names, labels and numbers stay readable at every canvas height). */
const readable = (pic, name) => {
  const boxes = pic.shapes.filter((s) => s.k === 'text' && s.text.trim()).map((s) => {
    const w = L.textWidth(s.text, s.size);
    const left = s.anchor === 'start' ? s.x : s.anchor === 'end' ? s.x - w : s.x - w / 2;
    return { s, l: left, r: left + w, t: s.y - s.size * 0.7, b: s.y };
  });
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l), iy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (ix > 4 && iy > 4) ok(false, `${name}: "${a.s.text}" overlaps "${b.s.text}"`);
    }
  passed++;
};
/** A taller canvas never cuts a text with an ellipsis that was whole at 16:9. */
const noNewCuts = (m, now, style, name) => {
  const base = new Set(L.boardPicture(L.boardModel(m, now), style).shapes.filter((s) => s.k === 'text').map((s) => s.text));
  for (const h of [1050, 1200, 1400, 1600]) {
    for (const s of L.boardPicture(L.boardModel(m, now), style, h).shapes) {
      if (s.k === 'text' && s.text.endsWith('…') && !base.has(s.text)) ok(false, `${name} @${h}: "${s.text}" is cut`);
    }
  }
  passed++;
};
const everySetting = (m, now, name) => {
  for (const theme of ['led', 'modern', 'light']) {
    for (const scale of [70, 100, 160]) {
      for (const players of [undefined, true, false]) {
        const style = L.resolveBoardStyle({ theme, name_scale: scale, score_scale: Math.min(scale, 140), clock_scale: Math.min(scale, 140), show: players === undefined ? {} : { players } });
        // every canvas height a tile can ask for (16:9 … 1:1)
        for (const h of [undefined, 1050, 1200, 1400, 1600]) {
          const pic = L.boardPicture(L.boardModel(m, now), style, h);
          if (h) eq(pic.height, h, `${name} canvas is ${h} high`);
          inside(pic, `${name} ${theme} ${scale} ${players} @${h ?? 900}`);
          readable(pic, `${name} ${theme} ${scale} ${players} @${h ?? 900}`);
        }
        noNewCuts(m, now, style, `${name} ${theme} ${scale} ${players}`);
      }
    }
  }
};
{
  eq(L.autoShortName('Eagles'), 'Eagles', 'short names are left alone');
  eq(L.autoShortName('Northern Falcons Basketball Club'), 'NFBC', 'team initials');
  eq(L.autoShortName('Muhammad Abdullah Siddiqui', true), 'M. Siddiqui', 'person');
  eq(L.autoShortName('Ali Razaullah / Hamza Khan'), 'Razaull/Khan', 'doubles surnames');
  ok(L.autoShortName('A'.repeat(60)).length <= 14, 'bounded');
  const long = 'Extraordinarily Long Team Name That Cannot Fit';
  const f = L.fitText(long, 300, 80);
  ok(L.textWidth(f.text, f.size) <= 300, 'fitted text never overflows');
  eq(L.fitText('AB', 300, 80), { text: 'AB', size: 80 }, 'short text keeps its size');
  eq(L.segments('18', 100, 100, 100, '#fff').length, 2 + 7, 'seven segments: 1 has two bars, 8 has seven');
  ok(L.segWidth('88:88', 100) > L.segWidth('88', 100), 'colon adds width');
  const st = L.resolveBoardStyle({ name_scale: 500, theme: 'neon', colors: { a: 'blue', b: 'pink' }, modules: { x: { theme: 'light', show: { serve: false } } } });
  eq([st.name_scale, st.theme, st.colors], [160, 'led', { a: 'blue', b: null }], 'out-of-range and unknown values are made safe');
  const mod = L.resolveBoardStyle({ name_scale: 120, modules: { x: { theme: 'light', show: { serve: false } } } }, 'x');
  eq([mod.theme, mod.name_scale, mod.show.serve, mod.show.sets], ['light', 120, false, true], 'sport settings override the tournament ones');
}
{
  const r = rules('volleyball_25');
  const names = { a: 'Eagles', b: 'Falcons' };
  let s = L.initSnapshot(r, { firstServer: 'a' });
  s = run(r, s, [...Array.from({ length: 25 }, () => ptAt('a', T)), { t: 'nextGame', at: T }, ptAt('b', T), { t: 'takeTimeout', side: 'a', at: T + 5000 }]);
  const m = boardRow(r, s, names, { at: T + 5000 });
  eq(L.boardKind(m), 'volleyball', 'volleyball board');
  let b = L.boardModel(m, T + 8000);
  eq([b.period, b.sides.a.setsWon, b.sides.b.score, b.sides.b.serving, b.sides.a.timeoutsLeft, b.games.length], ['2', 1, '1', true, 1, 5], 'volleyball model');
  eq([b.pause.text, b.pause.label], ['0:27', 'TIMEOUT EAGLES'], 'timeout counts down on the viewer side');
  eq(b.clock.text, '0:08', 'set duration keeps running');
  eq(L.boardModel(m, T + 40000).pause, null, 'countdown disappears at zero');
  const pic = L.boardPicture(b, L.resolveBoardStyle({}));
  const t = texts(pic);
  ok(t.includes('EAGLES') && t.includes('FALCONS') && t.includes('SETS WON') && t.includes('TIMEOUTS LEFT'), 'names instead of home / visitor');
  ok(!t.some((x) => /HOME|VISITOR|FAIR/.test(x)), 'no home, visitor or fair play');
  ok(!texts(L.boardPicture(b, L.resolveBoardStyle({ show: { timeouts: false, sets: false } }))).some((x) => x === 'SETS WON' || x === 'TIMEOUTS LEFT'), 'parts can be hidden');
  ok(texts(L.boardPicture(b, L.resolveBoardStyle({ uppercase: false }))).includes('Eagles'), 'case follows the setting');
  everySetting(m, T + 8000, 'volleyball');
  everySetting(boardRow(r, s, { a: 'W'.repeat(60), b: 'Muhammad Abdullah Siddiqui and Friends' }), T, 'volleyball long names');
}
{
  const r = rules('basketball_fiba');
  const roster = (p) => Array.from({ length: 12 }, (_, i) => ({ id: p + i, name: `Player Number ${i}`, number: i + 4 }));
  let s = L.initSnapshot(r, { at: T });
  s = run(r, s, [
    { t: 'clockSet', ms: 545000, at: T }, { t: 'clockStart', at: T }, { t: 'score', side: 'a', value: 3, player: 'a1' },
    { t: 'playerFoul', side: 'b', player: 'b2', delta: 1 }, { t: 'counter', side: 'b', key: 'fouls', delta: 3 }, { t: 'possession', side: 'b' },
  ]);
  const m = boardRow(r, s, { a: 'Eagles', b: 'Falcons' }, { pa: roster('a'), pb: roster('b') });
  const b = L.boardModel(m, T + 2000);
  eq(b.kind, 'basketball', 'basketball board');
  eq([b.clock.text, b.period, b.sides.a.score, b.sides.b.penalty, b.sides.a.penalty, b.sides.b.possession], ['53.0', '1', '3', true, false, true], 'tenths, fouls penalty and arrow');
  eq(b.shot.text, '22', 'shot clock on the viewer side');
  eq([b.sides.a.players[1].points, b.sides.b.players[2].fouls], [3, 1], 'player rows');
  eq(L.boardModel(m, T + 40000).shot, { text: '0.0', urgent: true }, 'an expired shot clock reads zero');
  const late = run(r, s, [{ t: 'clockSet', ms: 585000, at: T }, { t: 'shotReset', to: 24, at: T }]);
  eq(L.boardModel(boardRow(r, late, { a: 'A', b: 'B' }), T).shot, null, 'shot clock blanks when the quarter has less time');
  ok(L.boardNeedsFastTick(m, T + 2000), 'fast redraw in the last minute');
  ok(!texts(L.boardPicture(b, L.resolveBoardStyle({}))).includes('PLAYER'), 'player tables are off by default');
  ok(texts(L.boardPicture(b, L.resolveBoardStyle({ show: { players: true } }))).includes('PLAYER'), 'and can be switched on');
  everySetting(m, T + 2000, 'basketball');
  const to = run(r, s, [{ t: 'takeTimeout', side: 'a', at: T + 3000 }]);
  const mt = boardRow(r, to, { a: 'Eagles', b: 'Falcons' }, { at: T + 3000, pa: roster('a'), pb: roster('b') });
  eq(L.boardModel(mt, T + 4000).pause.text, '0:59', 'timeout clock');
  everySetting(mt, T + 4000, 'basketball timeout');
  let ot = s;
  for (let i = 0; i < 4; i++) ot = run(r, ot, [{ t: 'endPeriod', at: T }, { t: 'nextPeriod' }]);
  ot = run(r, { ...ot, scores: { a: 3, b: 3 } }, []);
  eq(L.boardModel(boardRow(r, { ...s, period: 5, phase: 'overtime', byPeriod: Array(5).fill({ a: 1, b: 1 }) }, { a: 'A', b: 'B' }), T).period, 'O', 'overtime shows O');
}
{
  const r = rules('badminton_21', { doubles: true });
  let s = L.initSnapshot(r, { firstServer: 'a' });
  s = run(r, s, [ptAt('a', T)]);
  const pair = (x, y) => [{ id: '1', name: x, number: null }, { id: '2', name: y, number: null }];
  const m = boardRow(r, s, { a: 'Ali / Hamza', b: 'Usman / Zain' }, { sport: 'badminton', pa: pair('Ali', 'Hamza'), pb: pair('Usman', 'Zain') });
  const b = L.boardModel(m, T);
  eq(b.kind, 'racket', 'racket board');
  eq(b.sides.a.pair.map((p) => p.serving), [true, false], 'server marked in doubles');
  ok(texts(L.boardPicture(b, L.resolveBoardStyle({}))).includes('● ALI'), 'server shown by name');
  const swapped = L.boardModel(boardRow(r, run(r, s, [{ t: 'swapPlayers', side: 'a' }]), { a: 'x', b: 'y' }, { pa: pair('Ali', 'Hamza'), pb: pair('Usman', 'Zain') }), T);
  eq(swapped.sides.a.pair.map((p) => p.serving), [false, true], 'follows the player order');
  everySetting(m, T, 'badminton');
  const tt = rules('table_tennis_11', { bestOf: 7 });
  let g = L.initSnapshot(tt);
  for (let i = 0; i < 6; i++) g = run(tt, g, [...pts(i % 2 ? 'b' : 'a', 11), { t: 'nextGame' }]);
  g = run(tt, g, [{ t: 'takeTimeout', side: 'a', at: T }, ...pts('a', 10)]);
  const mg = boardRow(tt, g, { a: 'Muhammad Abdullah Siddiqui', b: 'Li Wei' }, { sport: 'table_tennis' });
  const bm = L.boardModel(mg, T);
  ok(/MATCH POINT/.test(bm.banner), 'match point banner');
  ok(texts(L.boardPicture(bm, L.resolveBoardStyle({}))).includes('T'), 'used timeout marked');
  everySetting(mg, T, 'table tennis best of 7');
  const done = run(tt, g, pts('a', 1));
  const fin = L.boardModel(boardRow(tt, done, { a: 'A', b: 'B' }), T);
  eq([fin.state, fin.sides.a.winner], ['final', true], 'final board');
  everySetting(boardRow(tt, done, { a: 'A', b: 'B' }), T, 'table tennis final');
}
{
  const f = rules('football_11');
  eq(L.boardKind(boardRow(f, L.initSnapshot(f), { a: 'A', b: 'B' })), null, 'other sports keep the general tile');
  const r = rules('volleyball_25');
  const noRules = { ...boardRow(r, L.initSnapshot(r), { a: 'A', b: 'B' }), rules: undefined };
  eq(L.boardModel(noRules, T), null, 'a server without migration 147 falls back');
  const oldSnap = L.initSnapshot({ ...r, clock: undefined, timeoutsPerSet: undefined });
  ok(L.boardModel(boardRow({ ...r, clock: undefined }, oldSnap, { a: 'A', b: 'B' }), T).clock === null, 'older matches simply have no clock');
}

// ── Organiser editing and preview ────────────────────────────────────────────
{
  let s = L.changeBoard({}, null, { name_scale: 120, show: { serve: false } });
  s = L.changeBoard(s, null, { show: { sets: false }, colors: { a: 'blue' } });
  s = L.changeBoard(s, null, { colors: { b: 'teal' } });
  eq([s.name_scale, s.show, s.colors], [120, { serve: false, sets: false }, { a: 'blue', b: 'teal' }], 'changes merge');
  s = L.changeBoard(s, 'm1', { theme: 'light' });
  eq([s.theme, s.modules.m1], [undefined, { theme: 'light' }], 'a sport change leaves the tournament look alone');
  eq(L.resetBoard(s, 'm1').modules, undefined, 'reset one sport');
  eq(L.resetBoard(s, null), { modules: { m1: { theme: 'light' } } }, 'reset the tournament look keeps sport overrides');
  eq(L.boardSportOf('other', 'beach_volleyball'), 'volleyball', 'beach volleyball uses the volleyball board');
  eq(L.boardSportOf('football'), null, 'no board for other sports');
  eq([L.partShown(L.resolveBoardStyle({}), 'players', 'basketball'), L.partShown(L.resolveBoardStyle({}), 'players', 'badminton')], [false, true], 'player lists default');
  for (const sport of Object.keys(L.PARTS_BY_SPORT)) {
    const sample = L.sampleBoardMatch(sport, T);
    const model = L.boardModel(sample.match, sample.now);
    eq(model.kind, sport === 'table_tennis' || sport === 'badminton' ? 'racket' : sport, `preview board for ${sport}`);
    ok(model.state === 'live', `${sport} preview is mid-match`);
    everySetting(sample.match, sample.now, `preview ${sport}`);
    // every part the organiser can switch off really changes the picture
    for (const [part] of L.PARTS_BY_SPORT[sport]) {
      const on = L.boardPicture(model, L.resolveBoardStyle({ show: { [part]: true } }));
      const off = L.boardPicture(model, L.resolveBoardStyle({ show: { [part]: false } }));
      const paused = part === 'countdown';
      if (!paused) ok(JSON.stringify(on.shapes) !== JSON.stringify(off.shapes), `${sport}: switching ${part} off changes the board`);
    }
  }
}

// ── Review fixes ─────────────────────────────────────────────────────────────
{
  eq(L.expectedBestOf('volleyball'), 5, 'volleyball always compares with the rounds');
  eq(L.expectedBestOf('volleyball', null, { preset: 'volleyball_25_bo3' }), 3, 'with the organiser’s format');
  eq(L.expectedBestOf('badminton'), null, 'no warning for a default nobody chose');
  eq(L.expectedBestOf('table_tennis', null, { preset: 'table_tennis_11', bestOf: 3 }), 3, 'a saved best-of is compared');
  eq(L.expectedBestOf('basketball'), null, 'not a set sport');
  const row = (family) => ({ state: 'live', family, updated_at: new Date(T).toISOString(), summary: { clock: { running: true } } });
  eq([L.isStale(row('sets'), T + 100000), L.isStale(row('timed'), T + 100000), L.isStale(row('sets'), T + 30000)], [true, false, false], 'silent set-sport scorer is still noticed');
}

// ── Rules audit (PLAN-rules-audit.md) ────────────────────────────────────────
{
  // F1: BWF 3 × 15 from 4 Jan 2027
  const before = Date.UTC(2027, 0, 3, 23, 59);
  const after = Date.UTC(2027, 0, 4);
  eq(L.defaultPresetId('badminton', null, before), 'badminton_21', 'badminton defaults to 21 before the BWF switch');
  eq(L.defaultPresetId('badminton', null, after), 'badminton_15', 'badminton defaults to 15 from 4 Jan 2027');
  eq(L.resolveRules({ sport: 'badminton', now: after }).pointsToWin, 15, 'resolveRules follows the date');
  eq(L.resolveRules({ sport: 'badminton', now: after, liveRules: { preset: 'badminton_21' } }).pointsToWin, 21, 'a saved choice wins');
  const b15 = rules('badminton_15');
  eq(run(b15, L.initSnapshot(b15), [...scoreTo(14, 14), ...pts('a', 1)]).state, 'live', 'BWF 2027: 15-14 is not a win');
  eq(run(b15, L.initSnapshot(b15), [...scoreTo(14, 14), ...pts('a', 2)]).state, 'break', 'BWF 2027: 16-14 wins');
  eq(run(b15, L.initSnapshot(b15), [...scoreTo(20, 20), ...pts('b', 1)]).state, 'break', 'BWF 2027: 21st point wins at 20-all');
  eq(L.setsNotices(run(b15, L.initSnapshot(b15), pts('a', 8)), b15).interval, true, 'BWF 2027: interval at 8');

  // F2: volleyball next set — the side that did not serve first in the previous set
  const v = rules('volleyball_25');
  let s = L.initSnapshot(v, { firstServer: 'a' });
  s = run(v, s, pts('b', 25)); // B wins set 1; A served first
  eq(L.upcomingServer(s, v), 'b', 'volleyball set 2: B serves first (A served first in set 1)');
  s = run(v, s, pts('a', 25)); // A wins set 2
  eq(L.upcomingServer(s, v), 'a', 'volleyball set 3: A serves first again');
  ok(!L.setsNotices(s, v).toss, 'no toss before set 3 of 5');
  s = run(v, s, [...pts('a', 25), ...pts('b', 24), { t: 'point', side: 'b', at: T }]); // 2-2, break timed
  eq(L.setsNotices(s, v).toss, true, 'toss reminder before the deciding set');
  // F3: the referee records the toss winner during the break; the interval countdown keeps running
  s = L.reduce(s, { t: 'setServer', side: 'a' }, v);
  eq([s.state, s.gameIndex, s.server, s.firstServer, s.cur], ['live', 4, 'a', 'a', { a: 0, b: 0 }], 'setServer in the break starts the deciding set');
  ok(s.pause && s.pause.kind === 'interval', 'the 3-minute interval keeps counting');
  eq(L.setsNotices(s, v).toss, true, 'toss reminder stays until the first rally');
  s = L.reduce(s, { t: 'point', side: 'b', at: T }, v);
  eq([s.server, s.pause ?? null, L.setsNotices(s, v).toss], ['b', null, false], 'first rally clears the countdown and reminder');
  // badminton keeps "winner serves first"
  const bd = rules('badminton_21');
  const g1 = run(bd, L.initSnapshot(bd, { firstServer: 'a' }), pts('b', 21));
  eq(L.upcomingServer(g1, bd), 'b', 'badminton: game winner serves first');
  // setServer at 0–0 also moves the game's first server (so the next set alternates from the real one)
  let v2 = L.reduce(L.initSnapshot(v, { firstServer: 'a' }), { t: 'setServer', side: 'b' }, v);
  v2 = run(v, v2, pts('a', 25));
  eq(L.upcomingServer(v2, v), 'a', 'corrected first server carries into the next set');
  ok(L.canChooseServer(L.initSnapshot(v), v) && !L.canChooseServer(run(v, L.initSnapshot(v), pts('a', 1)), v), 'serve choice only before the first rally');

  // F4: intervals between sets
  eq([L.PRESETS.volleyball_25.breakSeconds, L.PRESETS.beach_volleyball_21.breakSeconds], [180, 60], 'volleyball break lengths');
  const br = run(v, L.initSnapshot(v), pts('a', 25));
  ok(!br.pause, 'no countdown when the point carries no time');
  const br2 = run(v, L.initSnapshot(v), pts('a', 24).concat([{ t: 'point', side: 'a', at: T }]));
  eq(br2.pause && [br2.pause.kind, br2.pause.seconds], ['interval', 180], '3-minute countdown after a set');

  // F5: table-tennis doubles, game 2 — the receiver follows the serving pair's choice (ITTF 2.13.4)
  const tt = rules('table_tennis_11', { doubles: true });
  const who = (st) => {
    const c = L.serviceCall(st, tt);
    const o = c.side === 'a' ? 'b' : 'a';
    return `${c.side}${L.memberIndex(st, c.side, c.server) + 1}>${o}${L.memberIndex(st, o, c.receiver) + 1}`;
  };
  let t = run(tt, L.initSnapshot(tt), pts('a', 11));
  t = L.reduce(t, { t: 'nextGame' }, tt);
  eq(who(t), 'b1>a1', 'game 2 default: b1 serves to a1 (a1 served to b1 in game 1)');
  t = L.reduce(t, { t: 'swapPlayers', side: 'b' }, tt);
  eq(who(t), 'b2>a2', 'game 2: b2 serves first → a2 receives (a2 served to b2 in game 1)');
  let t1 = L.reduce(L.initSnapshot(tt), { t: 'swapPlayers', side: 'b' }, tt);
  eq(who(t1), 'a1>b2', 'game 1: the receiving pair still chooses freely');
  let tb = run(tt, L.initSnapshot(tt), pts('a', 11));
  tb = L.reduce(tb, { t: 'swapPlayers', side: 'b' }, tt);
  eq(tb.firstPlayer, { a: 1, b: 1 }, 'a swap during the break already follows game 2 rules');

  // F6: beach volleyball changes ends every 7 (every 5 in the deciding set)
  const bv = rules('beach_volleyball_21');
  const ends = (snap) => L.setsNotices(snap, bv).changeEnds;
  eq([ends(run(bv, L.initSnapshot(bv), scoreTo(4, 3))), ends(run(bv, L.initSnapshot(bv), scoreTo(7, 7))), ends(run(bv, L.initSnapshot(bv), scoreTo(4, 4)))], [true, true, false], 'beach: every 7 combined points');
  let d = run(bv, L.initSnapshot(bv), [...pts('a', 21), ...pts('b', 21)]);
  d = run(bv, d, scoreTo(3, 2));
  eq([d.gameIndex, ends(d)], [2, true], 'beach deciding set: change at 5 combined points');
  // rules saved by an older build (changeEndsAt 7, no new keys) pick up the new keys
  const old = L.resolveRules({ sport: 'other', sportKey: 'beach_volleyball', liveRules: { preset: 'beach_volleyball_21', changeEndsAt: 7, pointsToWin: 21 } });
  eq([old.changeEndsEvery, old.nextSetServe], [7, 'alternate'], 'older saved beach rules get the new keys');
  // indoor volleyball still once, at 8, in the deciding set
  const iv = run(v, L.initSnapshot(v), [...pts('a', 25), ...pts('b', 25), ...pts('a', 25), ...pts('b', 25), ...scoreTo(8, 0)]);
  eq(L.setsNotices(iv, v).changeEnds, true, 'indoor: change at 8 in the deciding set');
}

console.log(`engine tests: ${passed} checks passed`);
