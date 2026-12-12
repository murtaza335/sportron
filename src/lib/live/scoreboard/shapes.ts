/**
 * The drawing primitives a scoreboard is made of, on a fixed 1600 × 900 canvas. The projector renders them as SVG,
 * the app with react-native-svg: one layout, identical pictures. Includes seven-segment digits (no font files).
 */

export const BOARD_W = 1600;
export const BOARD_H = 900;

/**
 * The canvas is always 1600 wide; its height follows the tile so the board fills it (docs/live-match/PLAN-screen-fit.md).
 * Wider than 16:9 → 900 high (letterboxed left/right); between 16:9 and 1:1 → exactly the tile's shape; taller → 1600.
 */
export const BOARD_MIN_H = BOARD_H;
export const BOARD_MAX_H = 1600;

/** Canvas height for a tile of this width / height. */
export function boardHeightFor(tileAspect: number): number {
  if (!Number.isFinite(tileAspect) || tileAspect <= 0) return BOARD_H;
  return Math.round(Math.min(BOARD_MAX_H, Math.max(BOARD_MIN_H, BOARD_W / tileAspect)));
}

/** Area of a `w` × `h` tile the board covers once its canvas follows the tile (same units as w, h). */
export function boardCover(w: number, h: number): number {
  if (w <= 0 || h <= 0) return 0;
  const a = BOARD_W / boardHeightFor(w / h);
  const bw = Math.min(w, h * a);
  return (bw * bw) / a;
}

export type Anchor = 'start' | 'middle' | 'end';

export type Shape =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: string; stroke?: string; sw?: number }
  | { k: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string; sw?: number }
  | { k: 'poly'; points: string; fill: string }
  /** `y` is the text baseline. */
  | { k: 'text'; x: number; y: number; text: string; size: number; fill: string; weight: 400 | 700 | 900; anchor: Anchor };

// ─── Text fitting ────────────────────────────────────────────────────────────

/** Rough advance width of a bold sans-serif character, in ems (slightly generous so text never overflows). */
function charEm(c: string): number {
  if (' .,:;\'|!il'.includes(c)) return 0.34;
  if ('fjrtI()[]/-'.includes(c)) return 0.44;
  if ('MW'.includes(c)) return 0.96;
  if ('mw@'.includes(c)) return 0.92;
  if (c >= 'A' && c <= 'Z') return 0.74;
  if (c >= '0' && c <= '9') return 0.62;
  return 0.62;
}

export const textWidth = (text: string, size: number): number => [...text].reduce((n, c) => n + charEm(c), 0) * size;

/** Shrink to fit `maxWidth` down to `minSize`, then cut with an ellipsis. Never overflows. */
export function fitText(text: string, maxWidth: number, size: number, minSize = size * 0.55): { text: string; size: number } {
  const w = textWidth(text, size);
  if (w <= maxWidth) return { text, size };
  const fitted = (size * maxWidth) / w;
  if (fitted >= minSize) return { text, size: Math.floor(fitted * 10) / 10 };
  const chars = [...text];
  while (chars.length > 1 && textWidth(`${chars.join('').trimEnd()}…`, minSize) > maxWidth) chars.pop();
  return { text: `${chars.join('').trimEnd()}…`, size: minSize };
}

/** Text whose vertical centre is `cy`. */
export function label(
  text: string,
  x: number,
  cy: number,
  size: number,
  fill: string,
  opts: { anchor?: Anchor; weight?: 400 | 700 | 900; maxWidth?: number; minSize?: number } = {},
): Shape {
  const f = opts.maxWidth != null ? fitText(text, opts.maxWidth, size, opts.minSize) : { text, size };
  return { k: 'text', x, y: cy + f.size * 0.355, text: f.text, size: f.size, fill, weight: opts.weight ?? 900, anchor: opts.anchor ?? 'middle' };
}

// ─── Seven-segment digits ────────────────────────────────────────────────────

const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  '-': 'g', O: 'abcdef', ' ': '',
};

const widthEm = (c: string): number => (c === ':' || c === '.' ? 0.22 : 0.56);
const GAP = 0.13;

/** Width of a seven-segment string of height `h`. */
export const segWidth = (text: string, h: number): number =>
  Math.max(0, [...text].reduce((n, c) => n + widthEm(c) + GAP, 0) - GAP) * h;

export const isSegmentText = (text: string): boolean => [...text].every((c) => c === ':' || c === '.' || c in SEGMENTS);

const pts = (list: [number, number][]) => list.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(' ');

/** A horizontal or vertical bar with pointed ends, between two centre points. */
function bar(x1: number, y1: number, x2: number, y2: number, t: number): string {
  const h = t / 2;
  return y1 === y2
    ? pts([[x1, y1], [x1 + h, y1 - h], [x2 - h, y2 - h], [x2, y2], [x2 - h, y2 + h], [x1 + h, y1 + h]])
    : pts([[x1, y1], [x1 + h, y1 + h], [x2 + h, y2 - h], [x2, y2], [x2 - h, y2 - h], [x1 - h, y1 + h]]);
}

function digit(c: string, x: number, y: number, h: number, fill: string): Shape[] {
  const w = 0.56 * h;
  const t = 0.115 * h;
  const m = t / 2;
  const g = t * 0.12; // gap between segments
  const l = x + m;
  const r = x + w - m;
  const top = y + m;
  const mid = y + h / 2;
  const bot = y + h - m;
  const seg: Record<string, string> = {
    a: bar(l + g, top, r - g, top, t),
    b: bar(r, top + g, r, mid - g, t),
    c: bar(r, mid + g, r, bot - g, t),
    d: bar(l + g, bot, r - g, bot, t),
    e: bar(l, mid + g, l, bot - g, t),
    f: bar(l, top + g, l, mid - g, t),
    g: bar(l + g, mid, r - g, mid, t),
  };
  return [...(SEGMENTS[c] ?? '')].map((s) => ({ k: 'poly', points: seg[s], fill }));
}

/** Seven-segment text centred on (cx, cy), shrunk if it would be wider than `maxWidth`. */
export function segments(text: string, cx: number, cy: number, height: number, fill: string, maxWidth = BOARD_W): Shape[] {
  const wide = segWidth(text, height);
  const h = wide > maxWidth ? (height * maxWidth) / wide : height;
  let x = cx - segWidth(text, h) / 2;
  const y = cy - h / 2;
  const out: Shape[] = [];
  for (const c of text) {
    const w = widthEm(c) * h;
    const dot = 0.065 * h;
    if (c === ':') {
      out.push({ k: 'circle', cx: x + w / 2, cy: y + h * 0.32, r: dot, fill }, { k: 'circle', cx: x + w / 2, cy: y + h * 0.68, r: dot, fill });
    } else if (c === '.') {
      out.push({ k: 'circle', cx: x + w / 2, cy: y + h - dot, r: dot, fill });
    } else {
      out.push(...digit(c, x, y, h, fill));
    }
    x += w + GAP * h;
  }
  return out;
}
