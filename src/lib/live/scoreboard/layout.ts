/**
 * Model + organiser style → shapes on a canvas 1600 wide and 900–1600 high. One function per sport; sizes the organiser
 * can change are multiplied here and every box keeps its text inside itself whatever the setting.
 *
 * The layouts are drawn for 1600 × 900. A taller canvas (a tile closer to square, PLAN-screen-fit.md) stretches every
 * position and height below the header by `s`, and grows type, lights and box widths by the gentler `t`, so the board
 * fills the tile instead of floating in it. At 900 high both are exactly 1: the 16:9 boards are unchanged.
 */
import { BOARD_H, BOARD_MAX_H, BOARD_MIN_H, BOARD_W, isSegmentText, label, segments, textWidth, type Anchor, type Shape } from './shapes';
import type { BoardModel, BoardSide } from './model';
import { boardPalette, type BoardStyle, type Palette } from './style';

export interface BoardPicture {
  width: number;
  height: number;
  background: string;
  shapes: Shape[];
}

interface Ctx {
  out: Shape[];
  p: Palette;
  style: BoardStyle;
  m: BoardModel;
  /** Canvas height. */
  H: number;
  /** Vertical stretch below the header (1 at 900 high). */
  s: number;
  /** Growth of type, lights and box widths: half the stretch, so nothing grows wider than its column. */
  t: number;
}

/** Everything above this line (the header) keeps its place on a taller canvas. */
const TOP = 76;
/** A y position of the 900-high layout on this canvas. */
const Y = (c: Ctx, y: number) => TOP + (y - TOP) * c.s;
/** A height of the 900-high layout on this canvas. */
const V = (c: Ctx, h: number) => h * c.s;

const NAME = (c: Ctx) => c.style.name_scale / 100;
const SCORE = (c: Ctx) => c.style.score_scale / 100;
const CLOCK = (c: Ctx) => c.style.clock_scale / 100;
const cased = (c: Ctx, text: string) => (c.style.uppercase ? text.toUpperCase() : text);

const box = (c: Ctx, x: number, y: number, w: number, h: number, stroke = c.p.line) =>
  c.out.push({ k: 'rect', x, y, w, h, r: 10, fill: c.p.panel, stroke, sw: 4 });

/** Text grown by `t` may still shrink to the size the 900-high layout allowed before it is cut with an ellipsis. */
const write = (c: Ctx, text: string, x: number, cy: number, size: number, fill = c.p.text, o: { anchor?: Anchor; weight?: 400 | 700 | 900; maxWidth?: number; minSize?: number } = {}) =>
  c.out.push(label(text, x, cy, size, fill, { ...o, minSize: o.minSize ?? (size * 0.55) / c.t }));

/** Big numbers: seven segments on the LED theme, heavy type otherwise. */
function num(c: Ctx, text: string, cx: number, cy: number, height: number, fill: string, maxWidth: number) {
  if (c.style.theme === 'led' && isSegmentText(text)) c.out.push(...segments(text, cx, cy, height, fill, maxWidth));
  // numbers grow with the full stretch `s`, so they may shrink back as far as the 900-high layout allowed
  else write(c, text, cx, cy, height * 1.22, fill, { maxWidth, minSize: (height * 1.22 * 0.55) / c.s });
}

/**
 * The organiser's choice of full or short name; a full name that would get tiny falls back to the short one.
 * A bigger name size never cuts a name off: it shrinks back to what fits. `tallest` keeps it clear of its neighbours.
 */
function teamName(c: Ctx, side: BoardSide, x: number, cy: number, size: number, maxWidth: number, tallest: number, anchor: Anchor = 'middle') {
  const s = Math.min(tallest, size * NAME(c));
  let text = cased(c, c.style.name_style === 'short' ? side.short : side.name);
  // the limits are those of the 900-high layout (`size` grew by t on a taller canvas)
  const floor = Math.min(s, size) / c.t;
  if (c.style.name_style === 'full' && textWidth(text, floor * 0.6) > maxWidth) text = cased(c, side.short);
  write(c, text, x, cy, s, c.p.text, { anchor, maxWidth, minSize: floor * 0.4 });
}

function accent(c: Ctx, side: 'a' | 'b', x: number, y: number, w: number) {
  const colour = c.p.accent[side];
  if (colour) c.out.push({ k: 'rect', x, y, w, h: 10, r: 5, fill: colour });
}

function header(c: Ctx) {
  const { m, p } = c;
  const pillW = Math.max(150, textWidth(m.stateLabel, 34) + 56);
  const fill = m.state === 'final' ? '#475569' : m.state === 'break' || m.pause ? '#B45309' : '#DC2626';
  let x = 28;
  if (m.court) {
    const court = label(m.court.toUpperCase(), x, 38, 36, p.text, { anchor: 'start', maxWidth: 360 });
    c.out.push(court);
    if (court.k === 'text') x += textWidth(court.text, court.size) + 28;
  }
  write(c, m.context, x, 38, 30, p.muted, { anchor: 'start', weight: 700, maxWidth: BOARD_W - x - pillW - 60 });
  c.out.push({ k: 'rect', x: BOARD_W - pillW - 24, y: 12, w: pillW, h: 52, r: 26, fill });
  write(c, m.pause && m.state === 'live' ? m.pause.kind.toUpperCase() : m.stateLabel, BOARD_W - pillW / 2 - 24, 38, 34, '#FFFFFF', { maxWidth: pillW - 24 });
}

/** A row of lights / dots. `lit` are filled, the rest dark. */
function dots(c: Ctx, cx: number, cy: number, total: number, lit: number, colour: string, r = 18) {
  const gap = r * 2.8;
  const x0 = cx - ((total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    c.out.push({ k: 'circle', cx: x0 + i * gap, cy, r, fill: i < lit ? colour : c.p.off, stroke: c.p.line, sw: 2 });
  }
}

// ─── Volleyball (layout follows the organiser's reference board) ─────────────

function volleyball(c: Ctx) {
  const { m, p, style } = c;
  const show = style.show;
  const t = c.t;
  for (const [key, cx] of [['a', 270], ['b', 1330]] as const) {
    const side = m.sides[key];
    teamName(c, side, cx, Y(c, 148), 80 * t, 480, 124 * t);
    accent(c, key, cx - 200, Y(c, 208), 400);
    box(c, cx - 220, Y(c, 232), 440, V(c, 300), side.winner ? p.counter : p.line);
    num(c, side.score, cx, Y(c, 382), 195 * SCORE(c) * c.s, p.score[key], 400);
    // two serve lights under each team's score
    if (show.serve) dots(c, cx, Y(c, 574), 2, side.serving ? 2 : 0, p.clock, 22 * t);
  }

  // clock: the set's duration; during a timeout it counts the timeout down
  const paused = show.countdown ? m.pause : null;
  const clockText = paused ? paused.text : show.clock ? (m.clock?.text ?? null) : null;
  if (clockText != null) {
    box(c, 560, Y(c, 90), 480, V(c, 250), paused ? p.alert : p.line);
    num(c, clockText, 800, Y(c, 190), Math.min(182, 140 * CLOCK(c)) * c.s, paused ? p.alert : p.clock, 440);
    write(c, paused ? paused.label : (m.clock?.label ?? ''), 800, Y(c, 308), 30 * t, p.muted, { maxWidth: 440 });
  }

  // set counter and timeouts sit low, below the serve lights
  write(c, m.periodTitle, 735, Y(c, 440), 64 * t, p.text, { anchor: 'middle', maxWidth: 190 });
  box(c, 850, Y(c, 378), 110, V(c, 130));
  num(c, m.period, 905, Y(c, 443), 92 * c.s, p.counter, 80);

  if (show.timeouts && m.sides.a.timeoutsLeft != null) {
    write(c, 'TIMEOUTS LEFT', 800, Y(c, 650), 44 * t, p.text, { maxWidth: 300 });
    for (const [key, cx] of [['a', 592], ['b', 1008]] as const) {
      box(c, cx - 45, Y(c, 600), 90, V(c, 104));
      num(c, String(m.sides[key].timeoutsLeft ?? 0), cx, Y(c, 652), 70 * c.s, p.counter, 70);
    }
  }
  if (show.sets) {
    write(c, 'SETS WON', 800, Y(c, 795), 54 * t, p.text, { maxWidth: 260 });
    for (const [key, cx] of [['a', 592], ['b', 1008]] as const) {
      box(c, cx - 62, Y(c, 724), 124, V(c, 150));
      num(c, String(m.sides[key].setsWon), cx, Y(c, 799), 108 * c.s, p.clock, 100);
    }
    // numbered set boxes: first half on the left, the rest on the right
    const half = Math.ceil(m.games.length / 2);
    m.games.forEach((g, i) => {
      const left = i < half;
      const row = left ? i : i - half;
      const y = Y(c, 626 + row * 90);
      const mid = y + V(c, 40);
      const x = left ? 40 : 1090;
      write(c, String(i + 1), x + 34, mid, 46 * t, p.text, { maxWidth: 60 });
      box(c, x + 70, y, 175, V(c, 80));
      box(c, x + 295, y, 175, V(c, 80));
      write(c, '–', x + 270, mid, 44 * t, p.text, { maxWidth: 46 });
      if (g) {
        num(c, String(g.a), x + 157, mid, 52 * c.s, p.score.a, 150);
        num(c, String(g.b), x + 382, mid, 52 * c.s, p.score.b, 150);
      }
    });
  }
  if (m.banner) write(c, m.banner, 800, Y(c, 560), 38 * t, p.alert, { maxWidth: 460 });
}

// ─── Basketball (FIBA equipment rules §3.3) ──────────────────────────────────

/** `size` is the box width; `tall` its height factor on a taller canvas. */
function fouls(c: Ctx, side: BoardSide, cx: number, cy: number, size: number, tall = 1) {
  if (side.fouls == null) return;
  write(c, 'FOULS', cx - size * 0.75, cy, size * 0.42, c.p.text, { anchor: 'end', maxWidth: Math.max(60, cx - size * 0.75 - 12) });
  if (side.penalty) {
    c.out.push({ k: 'rect', x: cx - size * 0.45, y: cy - size * 0.45 * tall, w: size * 0.9, h: size * 0.9 * tall, fill: c.p.alert });
  } else {
    box(c, cx - size * 0.5, cy - size * 0.55 * tall, size, size * 1.1 * tall);
    num(c, String(side.fouls), cx, cy, size * 0.75 * tall, c.p.counter, size * 0.8);
  }
}

function timeoutDots(c: Ctx, side: BoardSide, cx: number, cy: number, r: number) {
  if (side.timeoutSlots == null) return;
  // charged timeouts are lit, including those lost in the last two minutes
  dots(c, cx, cy, side.timeoutSlots, side.timeoutSlots - (side.timeoutsLeft ?? 0), c.p.clock, r);
}

function arrow(c: Ctx, cx: number, cy: number, pointsLeft: boolean, lit: boolean) {
  const d = pointsLeft ? -1 : 1;
  const fill = lit ? c.p.alert : c.p.off;
  const k = c.t;
  c.out.push({ k: 'poly', fill, points: `${cx + d * 44 * k},${cy} ${cx - d * 22 * k},${cy - 38 * k} ${cx - d * 22 * k},${cy + 38 * k}` });
}

function playerTable(c: Ctx, side: BoardSide, x: number, y: number, w: number, h: number) {
  const rows = (side.players ?? []).slice(0, 12);
  const rh = Math.min(40 * c.t, (h - 34) / Math.max(1, rows.length));
  const size = Math.min(26 * c.t, rh * 0.72) * Math.min(1.2, NAME(c));
  const max = c.m.maxPlayerFouls;
  const foulsW = max * 24;
  write(c, 'NO', x + 36, y + 14, 20, c.p.muted);
  write(c, 'PLAYER', x + 82, y + 14, 20, c.p.muted, { anchor: 'start' });
  write(c, 'FOULS', x + w - 110 - foulsW / 2, y + 14, 20, c.p.muted);
  write(c, 'PTS', x + w - 40, y + 14, 20, c.p.muted);
  rows.forEach((r, i) => {
    const cy = y + 34 + rh * i + rh / 2;
    if (i % 2 === 0) c.out.push({ k: 'rect', x, y: cy - rh / 2, w, h: rh, r: 4, fill: c.p.off });
    const tone = r.out ? c.p.alert : c.p.text;
    write(c, r.number, x + 36, cy, size, tone);
    write(c, cased(c, r.name), x + 82, cy, size, tone, { anchor: 'start', weight: 700, maxWidth: w - 82 - foulsW - 130 });
    for (let f = 0; f < max; f++) {
      const lit = f < r.fouls;
      c.out.push({
        k: 'circle',
        cx: x + w - 110 - foulsW + 12 + f * 24,
        cy,
        r: Math.min(8, rh * 0.28),
        fill: lit ? (f === max - 1 ? c.p.alert : c.p.counter) : c.p.panel,
        stroke: c.p.line,
        sw: 1,
      });
    }
    write(c, String(r.points), x + w - 40, cy, size, tone);
  });
}

function basketball(c: Ctx) {
  const { m, p, style } = c;
  const show = style.show;
  const withPlayers = show.players === true && !!(m.sides.a.players || m.sides.b.players);
  // With player tables the top half is compressed. On a taller canvas the tables take what their rows need (up to
  // 44 px a row, grown by t) and the top half stretches over the rest, so neither leaves an empty band.
  let k = c;
  if (withPlayers) {
    const rows = Math.max(m.sides.a.players?.length ?? 0, m.sides.b.players?.length ?? 0, 1);
    const tableNeed = Math.max(405, 34 + Math.min(12, rows) * 44 * c.t);
    const sTop = Math.max(1, (c.H - 9 - tableNeed - TOP) / (486 - TOP));
    k = { ...c, s: sTop, t: 1 + (sTop - 1) / 2 };
  }
  const t = k.t;
  const tall = k.s;
  const top = (n: number) => Y(k, n);
  const nameY = top(withPlayers ? 106 : 150);
  const boxY = top(withPlayers ? 160 : 232);
  const boxH = V(k, withPlayers ? 240 : 300);
  const grow = t;

  for (const [key, cx] of [['a', 290], ['b', 1310]] as const) {
    const side = m.sides[key];
    teamName(c, side, cx, nameY, (withPlayers ? 62 : 84) * grow, 520, (withPlayers ? 80 : 126) * grow);
    accent(c, key, cx - 200, boxY - 12, 400);
    box(c, cx - 240, boxY, 480, boxH, side.winner ? p.counter : p.line);
    num(c, side.score, cx, boxY + boxH / 2, Math.min(boxH - 36, (withPlayers ? 165 : 200) * SCORE(c) * tall), p.score[key], 440);
  }

  const paused = show.countdown ? m.pause : null;
  if (show.clock && m.clock) {
    box(c, 570, top(82), 460, 190 * tall);
    num(c, m.clock.text, 800, top(177), 118 * CLOCK(c) * tall, p.clock, 425);
  }
  const periodY = top(318);
  write(k, m.periodTitle, 770, periodY, 44 * grow, p.text, { anchor: 'end', maxWidth: 190 });
  box(c, 790, periodY - 40 * tall, 110, 80 * tall);
  num(c, m.period, 845, periodY, 56 * tall, p.counter, 90);
  const shot = !paused && show.shot_clock ? m.shot : null;
  // with player tables the countdown banner takes the arrows' row
  if (show.possession && (m.sides.a.possession || m.sides.b.possession) && !(withPlayers && paused)) {
    const ay = top(withPlayers ? 408 : 400);
    arrow(k, 640, ay, true, m.sides.a.possession);
    arrow(k, 960, ay, false, m.sides.b.possession);
    if (!(withPlayers && shot)) write(k, 'POSS', 800, ay, 28 * grow, p.muted, { maxWidth: 200 });
  }

  // shot clock, or the running timeout / interval in its place
  if (paused) {
    if (!withPlayers) {
      const y = Y(k, 460);
      const h = V(k, 150);
      box(c, 610, y, 380, h, p.alert);
      num(c, paused.text, 800, y + V(k, 58), 82 * CLOCK(c) * k.s, p.alert, 340);
      write(k, paused.label, 800, y + h - V(k, 26), 28 * t, p.muted, { maxWidth: 350 });
    } else {
      const y = top(372);
      const h = V(k, 78);
      c.out.push({ k: 'rect', x: 590, y, w: 420, h, r: 10, fill: p.panel, stroke: p.alert, sw: 4 });
      write(k, `${paused.label}  ${paused.text}`, 800, y + h / 2, 38 * t, p.alert, { maxWidth: 390 });
    }
  } else if (shot) {
    const tone = shot.urgent ? p.alert : p.clock;
    if (!withPlayers) {
      box(c, 680, Y(k, 462), 240, V(k, 150), shot.urgent ? p.alert : p.line);
      num(c, shot.text, 800, Y(k, 528), 90 * CLOCK(c) * k.s, tone, 205);
      write(k, 'SHOT CLOCK', 800, Y(k, 636), 26 * t, p.muted, { maxWidth: 240 });
    } else {
      box(c, 735, top(370), 130, V(k, 76), shot.urgent ? p.alert : p.line);
      num(c, shot.text, 800, top(408), 52 * tall, tone, 110);
    }
  }

  if (withPlayers) {
    for (const [key, cx] of [['a', 290], ['b', 1310]] as const) {
      const side = m.sides[key];
      if (show.fouls) fouls(k, side, cx - 90, top(438), 56 * t, tall / t);
      if (show.timeouts) timeoutDots(k, side, cx + 110, top(438), 13 * t);
    }
    const tableY = top(486);
    const tableH = c.H - tableY - 9;
    if (m.sides.a.players) playerTable(c, m.sides.a, 30, tableY, 755, tableH);
    if (m.sides.b.players) playerTable(c, m.sides.b, 815, tableY, 755, tableH);
    if (m.banner) write(k, m.banner, 800, top(466), 28 * t, p.alert, { maxWidth: 400 });
  } else {
    for (const [key, cx] of [['a', 290], ['b', 1310]] as const) {
      const side = m.sides[key];
      if (show.fouls) fouls(k, side, cx + 55, Y(k, 616), 110 * t, k.s / t);
      if (show.timeouts && side.timeoutSlots != null) {
        write(k, 'TIMEOUTS', cx, Y(k, 726), 34 * t, p.text, { maxWidth: 440 });
        timeoutDots(k, side, cx, Y(k, 782), 22 * t);
      }
    }
    if (show.sets && m.games.length > 1) {
      // score by quarter along the bottom
      const cell = Math.min(120, 600 / m.games.length);
      const x0 = 800 - (cell * m.games.length) / 2;
      for (const [key, y] of [['a', 794], ['b', 844]] as const) {
        write(k, cased(c, m.sides[key].short), x0 - 16, Y(k, y), 24 * t, p.muted, { anchor: 'end', maxWidth: 140 });
      }
      m.games.forEach((g, i) => {
        const x = x0 + cell * i + cell / 2;
        write(k, i < 4 ? `Q${i + 1}` : `OT${i - 3}`, x, Y(k, 742), 24 * t, p.muted, { maxWidth: cell - 12 });
        write(k, g ? String(g.a) : '', x, Y(k, 794), 36 * t, p.score.a, { maxWidth: cell - 12 });
        write(k, g ? String(g.b) : '', x, Y(k, 844), 36 * t, p.score.b, { maxWidth: cell - 12 });
      });
    }
    if (m.banner) write(k, m.banner, 800, Y(k, 690), 36 * t, p.alert, { maxWidth: 600 });
  }
}

// ─── Badminton and table tennis (broadcast rows) ─────────────────────────────

function racket(c: Ctx) {
  const { m, p, style } = c;
  const show = style.show;
  const t = c.t;
  const final = m.state === 'final';
  const finished = m.games.filter((g): g is { a: number; b: number } => !!g);
  const cols = show.sets ? finished.length : 0;
  const colW = 82; // horizontal room does not grow with the height: the finished-games columns keep their width
  // right to left: games box, points box, finished games, name
  const gamesW = 112 * t;
  const gamesX = 1567 - gamesW;
  const pointsW = 230 * t;
  const pointsX = final ? 1600 : gamesX - 35 - pointsW;
  const gamesLeft = (final ? gamesX - 125 : pointsX) - cols * colW - 12;
  const nameRight = (show.sets ? gamesLeft : pointsX) - 20;
  const rowH = V(c, 270);
  const headY = Y(c, 122);

  if (!final) write(c, 'POINTS', pointsX + pointsW / 2, headY, 28 * t, p.muted, { maxWidth: pointsW });
  if (show.sets) {
    write(c, `${m.periodTitle}S`, gamesX + gamesW / 2, headY, 28 * t, p.muted, { maxWidth: 140 * t });
    finished.forEach((_, i) => write(c, String(i + 1), gamesLeft + colW * i + colW / 2, headY, 26 * t, p.muted, { maxWidth: colW }));
  }

  for (const [key, y0] of [['a', 156], ['b', 456]] as const) {
    const side = m.sides[key];
    const y = Y(c, y0);
    const mid = y + rowH / 2;
    c.out.push({ k: 'rect', x: 24, y, w: 1552, h: rowH, r: 14, fill: p.panel, stroke: side.winner ? p.counter : p.line, sw: side.winner ? 8 : 3 });
    const stripe = p.accent[key];
    if (stripe) c.out.push({ k: 'rect', x: 24, y, w: 14, h: rowH, r: 7, fill: stripe });
    if (show.serve) c.out.push({ k: 'circle', cx: 80, cy: mid, r: 20 * t, fill: side.serving ? p.clock : p.off });

    const nameX = 126;
    const width = nameRight - nameX - (m.sides.a.timeoutSlots != null ? 90 * t : 0);
    const showPair = !!side.pair && show.players !== false;
    if (showPair) {
      side.pair!.forEach((player, i) => {
        const text = cased(c, player.name);
        const serving = show.serve && player.serving;
        write(c, serving ? `● ${text}` : text, nameX, mid + V(c, -52 + i * 104), Math.min(92, 62 * NAME(c)) * t, serving ? p.clock : p.text, {
          anchor: 'start',
          weight: serving ? 900 : 700,
          maxWidth: width,
          minSize: 26,
        });
      });
    } else {
      teamName(c, side, nameX, mid, 96 * t, width, 150 * t, 'start');
    }
    // a "T" once the side has used its timeout
    if (show.timeouts && side.timeoutSlots != null && (side.timeoutsLeft ?? 0) < side.timeoutSlots) {
      const tw = 64 * t;
      const x = nameRight - tw - 6 * t;
      c.out.push({ k: 'rect', x, y: mid - tw / 2, w: tw, h: tw, r: 8, fill: p.alert });
      write(c, 'T', x + tw / 2, mid, 44 * t, '#FFFFFF');
    }
    if (show.sets) {
      finished.forEach((g, i) => {
        const won = g[key] > g[key === 'a' ? 'b' : 'a'];
        write(c, String(g[key]), gamesLeft + colW * i + colW / 2, mid, 56 * t, won ? p.text : p.muted, { weight: won ? 900 : 700, maxWidth: colW - 8 });
      });
      box(c, gamesX, y + V(c, 55), gamesW, V(c, 160));
      num(c, String(side.setsWon), gamesX + gamesW / 2, mid, 96 * c.s, p.counter, 92 * t);
    }
    if (!final) {
      box(c, pointsX, y + V(c, 20), pointsW, V(c, 230));
      num(c, side.score, pointsX + pointsW / 2, mid, 150 * SCORE(c) * c.s, p.score[key], 205 * t);
    }
  }

  const paused = show.countdown ? m.pause : null;
  const clockW = 420 * t;
  const bannerWidth = show.clock && m.clock ? 1570 - clockW - 90 : 1500;
  const text = [m.banner, paused ? `${paused.label}  ${paused.text}` : ''].filter(Boolean).join('  ·  ');
  if (text) write(c, text, 40, Y(c, 815), 52 * t, paused ? p.clock : p.alert, { anchor: 'start', maxWidth: bannerWidth });
  if (show.clock && m.clock) {
    const cx = 1570 - clockW / 2;
    write(c, m.clock.label, cx, Y(c, 758), 24 * t, p.muted, { maxWidth: clockW });
    box(c, 1570 - clockW, Y(c, 780), clockW, V(c, 100));
    num(c, m.clock.text, cx, Y(c, 830), 62 * CLOCK(c) * 0.95 * c.s, p.clock, 390 * t);
  }
}

/**
 * The board as shapes. `height` (900–1600, see `boardHeightFor`) is the canvas height: pass the tile's shape so the
 * board fills it. Left out, the board is the 16:9 one every caller had before.
 */
export function boardPicture(model: BoardModel, style: BoardStyle, height: number = BOARD_H): BoardPicture {
  const p = boardPalette(style);
  const H = Math.round(Math.min(BOARD_MAX_H, Math.max(BOARD_MIN_H, Number.isFinite(height) ? height : BOARD_H)));
  const s = (H - TOP) / (BOARD_H - TOP);
  const c: Ctx = { out: [], p, style, m: model, H, s, t: 1 + (s - 1) / 2 };
  header(c);
  if (model.kind === 'volleyball') volleyball(c);
  else if (model.kind === 'basketball') basketball(c);
  else racket(c);
  return { width: BOARD_W, height: H, background: p.bg, shapes: c.out };
}
