/**
 * Model + organiser style → shapes on the 1600 × 900 canvas. One function per sport; sizes the organiser can change
 * are multiplied here and every box keeps its text inside itself whatever the setting.
 */
import { BOARD_H, BOARD_W, isSegmentText, label, segments, textWidth, type Anchor, type Shape } from './shapes';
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
}

const NAME = (c: Ctx) => c.style.name_scale / 100;
const SCORE = (c: Ctx) => c.style.score_scale / 100;
const CLOCK = (c: Ctx) => c.style.clock_scale / 100;
const cased = (c: Ctx, text: string) => (c.style.uppercase ? text.toUpperCase() : text);

const box = (c: Ctx, x: number, y: number, w: number, h: number, stroke = c.p.line) =>
  c.out.push({ k: 'rect', x, y, w, h, r: 10, fill: c.p.panel, stroke, sw: 4 });

const write = (c: Ctx, text: string, x: number, cy: number, size: number, fill = c.p.text, o: { anchor?: Anchor; weight?: 400 | 700 | 900; maxWidth?: number; minSize?: number } = {}) =>
  c.out.push(label(text, x, cy, size, fill, o));

/** Big numbers: seven segments on the LED theme, heavy type otherwise. */
function num(c: Ctx, text: string, cx: number, cy: number, height: number, fill: string, maxWidth: number) {
  if (c.style.theme === 'led' && isSegmentText(text)) c.out.push(...segments(text, cx, cy, height, fill, maxWidth));
  else write(c, text, cx, cy, height * 1.22, fill, { maxWidth });
}

/**
 * The organiser's choice of full or short name; a full name that would get tiny falls back to the short one.
 * A bigger name size never cuts a name off: it shrinks back to what fits. `tallest` keeps it clear of its neighbours.
 */
function teamName(c: Ctx, side: BoardSide, x: number, cy: number, size: number, maxWidth: number, tallest: number, anchor: Anchor = 'middle') {
  const s = Math.min(tallest, size * NAME(c));
  let text = cased(c, c.style.name_style === 'short' ? side.short : side.name);
  if (c.style.name_style === 'full' && textWidth(text, Math.min(s, size) * 0.6) > maxWidth) text = cased(c, side.short);
  write(c, text, x, cy, s, c.p.text, { anchor, maxWidth, minSize: Math.min(s, size) * 0.4 });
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
  for (const [key, cx] of [['a', 270], ['b', 1330]] as const) {
    const side = m.sides[key];
    teamName(c, side, cx, 148, 80, 480, 124);
    accent(c, key, cx - 200, 208, 400);
    box(c, cx - 220, 232, 440, 300, side.winner ? p.counter : p.line);
    num(c, side.score, cx, 382, 195 * SCORE(c), p.score[key], 400);
    // two serve lights under each team's score
    if (show.serve) dots(c, cx, 574, 2, side.serving ? 2 : 0, p.clock, 22);
  }

  // clock: the set's duration; during a timeout it counts the timeout down
  const paused = show.countdown ? m.pause : null;
  const clockText = paused ? paused.text : show.clock ? (m.clock?.text ?? null) : null;
  if (clockText != null) {
    box(c, 560, 90, 480, 250, paused ? p.alert : p.line);
    num(c, clockText, 800, 190, Math.min(182, 140 * CLOCK(c)), paused ? p.alert : p.clock, 440);
    write(c, paused ? paused.label : (m.clock?.label ?? ''), 800, 308, 30, p.muted, { maxWidth: 440 });
  }

  // set counter and timeouts sit low, below the serve lights
  write(c, m.periodTitle, 735, 440, 64, p.text, { anchor: 'middle', maxWidth: 190 });
  box(c, 850, 378, 110, 130);
  num(c, m.period, 905, 443, 92, p.counter, 80);

  if (show.timeouts && m.sides.a.timeoutsLeft != null) {
    write(c, 'TIMEOUTS LEFT', 800, 650, 44, p.text, { maxWidth: 300 });
    for (const [key, cx] of [['a', 592], ['b', 1008]] as const) {
      box(c, cx - 45, 600, 90, 104);
      num(c, String(m.sides[key].timeoutsLeft ?? 0), cx, 652, 70, p.counter, 70);
    }
  }
  if (show.sets) {
    write(c, 'SETS WON', 800, 795, 54, p.text, { maxWidth: 260 });
    for (const [key, cx] of [['a', 592], ['b', 1008]] as const) {
      box(c, cx - 62, 724, 124, 150);
      num(c, String(m.sides[key].setsWon), cx, 799, 108, p.clock, 100);
    }
    // numbered set boxes: first half on the left, the rest on the right
    const half = Math.ceil(m.games.length / 2);
    m.games.forEach((g, i) => {
      const left = i < half;
      const row = left ? i : i - half;
      const y = 626 + row * 90;
      const x = left ? 40 : 1090;
      write(c, String(i + 1), x + 34, y + 40, 46, p.text);
      box(c, x + 70, y, 175, 80);
      box(c, x + 295, y, 175, 80);
      write(c, '–', x + 270, y + 40, 44, p.text);
      if (g) {
        num(c, String(g.a), x + 157, y + 40, 52, p.score.a, 150);
        num(c, String(g.b), x + 382, y + 40, 52, p.score.b, 150);
      }
    });
  }
  if (m.banner) write(c, m.banner, 800, 560, 38, p.alert, { maxWidth: 460 });
}

// ─── Basketball (FIBA equipment rules §3.3) ──────────────────────────────────

function fouls(c: Ctx, side: BoardSide, cx: number, cy: number, size: number) {
  if (side.fouls == null) return;
  write(c, 'FOULS', cx - size * 0.75, cy, size * 0.42, c.p.text, { anchor: 'end' });
  if (side.penalty) {
    c.out.push({ k: 'rect', x: cx - size * 0.45, y: cy - size * 0.45, w: size * 0.9, h: size * 0.9, fill: c.p.alert });
  } else {
    box(c, cx - size * 0.5, cy - size * 0.55, size, size * 1.1);
    num(c, String(side.fouls), cx, cy, size * 0.75, c.p.counter, size * 0.8);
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
  c.out.push({ k: 'poly', fill, points: `${cx + d * 44},${cy} ${cx - d * 22},${cy - 38} ${cx - d * 22},${cy + 38}` });
}

function playerTable(c: Ctx, side: BoardSide, x: number, y: number, w: number, h: number) {
  const rows = (side.players ?? []).slice(0, 12);
  const rh = Math.min(40, (h - 34) / Math.max(1, rows.length));
  const size = Math.min(26, rh * 0.72) * Math.min(1.2, NAME(c));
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
  // with player tables the top half is compressed
  const nameY = withPlayers ? 106 : 150;
  const boxY = withPlayers ? 160 : 232;
  const boxH = withPlayers ? 240 : 300;

  for (const [key, cx] of [['a', 290], ['b', 1310]] as const) {
    const side = m.sides[key];
    teamName(c, side, cx, nameY, withPlayers ? 62 : 84, 520, withPlayers ? 80 : 126);
    accent(c, key, cx - 200, boxY - 12, 400);
    box(c, cx - 240, boxY, 480, boxH, side.winner ? p.counter : p.line);
    num(c, side.score, cx, boxY + boxH / 2, Math.min(boxH - 36, (withPlayers ? 165 : 200) * SCORE(c)), p.score[key], 440);
  }

  const paused = show.countdown ? m.pause : null;
  if (show.clock && m.clock) {
    box(c, 570, 82, 460, 190);
    num(c, m.clock.text, 800, 177, 118 * CLOCK(c), p.clock, 425);
  }
  const periodY = 318;
  write(c, m.periodTitle, 770, periodY, 44, p.text, { anchor: 'end', maxWidth: 190 });
  box(c, 790, periodY - 40, 110, 80);
  num(c, m.period, 845, periodY, 56, p.counter, 90);
  const shot = !paused && show.shot_clock ? m.shot : null;
  // with player tables the countdown banner takes the arrows' row
  if (show.possession && (m.sides.a.possession || m.sides.b.possession) && !(withPlayers && paused)) {
    arrow(c, 640, withPlayers ? 408 : 400, true, m.sides.a.possession);
    arrow(c, 960, withPlayers ? 408 : 400, false, m.sides.b.possession);
    if (!(withPlayers && shot)) write(c, 'POSS', 800, withPlayers ? 408 : 400, 28, p.muted);
  }

  // shot clock, or the running timeout / interval in its place
  if (paused) {
    const y = withPlayers ? 372 : 460;
    const h = withPlayers ? 78 : 150;
    if (!withPlayers) {
      box(c, 610, y, 380, h, p.alert);
      num(c, paused.text, 800, y + 58, 82 * CLOCK(c), p.alert, 340);
      write(c, paused.label, 800, y + h - 26, 28, p.muted, { maxWidth: 350 });
    } else {
      c.out.push({ k: 'rect', x: 590, y, w: 420, h, r: 10, fill: p.panel, stroke: p.alert, sw: 4 });
      write(c, `${paused.label}  ${paused.text}`, 800, y + h / 2, 38, p.alert, { maxWidth: 390 });
    }
  } else if (shot) {
    const tone = shot.urgent ? p.alert : p.clock;
    if (!withPlayers) {
      box(c, 680, 462, 240, 150, shot.urgent ? p.alert : p.line);
      num(c, shot.text, 800, 528, 90 * CLOCK(c), tone, 205);
      write(c, 'SHOT CLOCK', 800, 636, 26, p.muted);
    } else {
      box(c, 735, 370, 130, 76, shot.urgent ? p.alert : p.line);
      num(c, shot.text, 800, 408, 52, tone, 110);
    }
  }

  if (withPlayers) {
    for (const [key, cx] of [['a', 290], ['b', 1310]] as const) {
      const side = m.sides[key];
      if (show.fouls) fouls(c, side, cx - 90, 438, 56);
      if (show.timeouts) timeoutDots(c, side, cx + 110, 438, 13);
    }
    if (m.sides.a.players) playerTable(c, m.sides.a, 30, 486, 755, 405);
    if (m.sides.b.players) playerTable(c, m.sides.b, 815, 486, 755, 405);
    if (m.banner) write(c, m.banner, 800, 466, 28, p.alert, { maxWidth: 400 });
  } else {
    for (const [key, cx] of [['a', 290], ['b', 1310]] as const) {
      const side = m.sides[key];
      if (show.fouls) fouls(c, side, cx + 55, 616, 110);
      if (show.timeouts && side.timeoutSlots != null) {
        write(c, 'TIMEOUTS', cx, 726, 34, p.text);
        timeoutDots(c, side, cx, 782, 22);
      }
    }
    if (show.sets && m.games.length > 1) {
      // score by quarter along the bottom
      const cell = Math.min(120, 600 / m.games.length);
      const x0 = 800 - (cell * m.games.length) / 2;
      for (const [key, y] of [['a', 794], ['b', 844]] as const) {
        write(c, cased(c, m.sides[key].short), x0 - 16, y, 24, p.muted, { anchor: 'end', maxWidth: 140 });
      }
      m.games.forEach((g, i) => {
        const x = x0 + cell * i + cell / 2;
        write(c, i < 4 ? `Q${i + 1}` : `OT${i - 3}`, x, 742, 24, p.muted);
        write(c, g ? String(g.a) : '', x, 794, 36, p.score.a, { maxWidth: cell - 12 });
        write(c, g ? String(g.b) : '', x, 844, 36, p.score.b, { maxWidth: cell - 12 });
      });
    }
    if (m.banner) write(c, m.banner, 800, 690, 36, p.alert, { maxWidth: 600 });
  }
}

// ─── Badminton and table tennis (broadcast rows) ─────────────────────────────

function racket(c: Ctx) {
  const { m, p, style } = c;
  const show = style.show;
  const final = m.state === 'final';
  const finished = m.games.filter((g): g is { a: number; b: number } => !!g);
  const cols = show.sets ? finished.length : 0;
  const colW = 82;
  const pointsX = final ? 1600 : 1190;
  const gamesX = 1455;
  const gamesLeft = (final ? 1330 : pointsX) - cols * colW - 12;
  const nameRight = (show.sets ? gamesLeft : pointsX) - 20;

  if (!final) write(c, 'POINTS', pointsX + 115, 122, 28, p.muted);
  if (show.sets) {
    write(c, `${m.periodTitle}S`, gamesX + 56, 122, 28, p.muted, { maxWidth: 140 });
    finished.forEach((_, i) => write(c, String(i + 1), gamesLeft + colW * i + colW / 2, 122, 26, p.muted));
  }

  for (const [key, y] of [['a', 156], ['b', 456]] as const) {
    const side = m.sides[key];
    const mid = y + 135;
    c.out.push({ k: 'rect', x: 24, y, w: 1552, h: 270, r: 14, fill: p.panel, stroke: side.winner ? p.counter : p.line, sw: side.winner ? 8 : 3 });
    const stripe = p.accent[key];
    if (stripe) c.out.push({ k: 'rect', x: 24, y, w: 14, h: 270, r: 7, fill: stripe });
    if (show.serve) c.out.push({ k: 'circle', cx: 80, cy: mid, r: 20, fill: side.serving ? p.clock : p.off });

    const nameX = 126;
    const width = nameRight - nameX - (m.sides.a.timeoutSlots != null ? 90 : 0);
    const showPair = !!side.pair && show.players !== false;
    if (showPair) {
      side.pair!.forEach((player, i) => {
        const text = cased(c, player.name);
        const serving = show.serve && player.serving;
        write(c, serving ? `● ${text}` : text, nameX, mid - 52 + i * 104, Math.min(92, 62 * NAME(c)), serving ? p.clock : p.text, {
          anchor: 'start',
          weight: serving ? 900 : 700,
          maxWidth: width,
          minSize: 26,
        });
      });
    } else {
      teamName(c, side, nameX, mid, 96, width, 150, 'start');
    }
    // a "T" once the side has used its timeout
    if (show.timeouts && side.timeoutSlots != null && (side.timeoutsLeft ?? 0) < side.timeoutSlots) {
      const x = nameRight - 70;
      c.out.push({ k: 'rect', x, y: mid - 32, w: 64, h: 64, r: 8, fill: p.alert });
      write(c, 'T', x + 32, mid, 44, '#FFFFFF');
    }
    if (show.sets) {
      finished.forEach((g, i) => {
        const won = g[key] > g[key === 'a' ? 'b' : 'a'];
        write(c, String(g[key]), gamesLeft + colW * i + colW / 2, mid, 56, won ? p.text : p.muted, { weight: won ? 900 : 700, maxWidth: colW - 8 });
      });
      box(c, gamesX, y + 55, 112, 160);
      num(c, String(side.setsWon), gamesX + 56, mid, 96, p.counter, 92);
    }
    if (!final) {
      box(c, pointsX, y + 20, 230, 230);
      num(c, side.score, pointsX + 115, mid, 150 * SCORE(c), p.score[key], 205);
    }
  }

  const paused = show.countdown ? m.pause : null;
  const bannerWidth = show.clock && m.clock ? 1060 : 1500;
  const text = [m.banner, paused ? `${paused.label}  ${paused.text}` : ''].filter(Boolean).join('  ·  ');
  if (text) write(c, text, 40, 815, 52, paused ? p.clock : p.alert, { anchor: 'start', maxWidth: bannerWidth });
  if (show.clock && m.clock) {
    write(c, m.clock.label, 1360, 758, 24, p.muted);
    box(c, 1150, 780, 420, 100);
    num(c, m.clock.text, 1360, 830, 62 * CLOCK(c) * 0.95, p.clock, 390);
  }
}

export function boardPicture(model: BoardModel, style: BoardStyle): BoardPicture {
  const p = boardPalette(style);
  const c: Ctx = { out: [], p, style, m: model };
  header(c);
  if (model.kind === 'volleyball') volleyball(c);
  else if (model.kind === 'basketball') basketball(c);
  else racket(c);
  return { width: BOARD_W, height: BOARD_H, background: p.bg, shapes: c.out };
}
