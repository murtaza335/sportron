# Projector: fill every screen shape (grid by coverage + board canvas that follows the tile)

Status: **built (Dec 2026), needs the gym-screen check** (§7). Follows [`PLAN-pro-scoreboards.md`](PLAN-pro-scoreboards.md). No migration, no edge-function change, no new feature flag. Ships with the projector site (`live/`, Vercel) and, for the organiser's previews, OTA.

## 1. Problem

The gym's old screen is close to square (4:3). On it, the boards filled only a small part of the screen, with empty bands above and below. Three causes:

1. Pro boards were drawn on a fixed **1600 × 900 (16:9)** canvas, so any tile that was not 16:9 got letterboxed.
2. `gridFor()` chose columns × rows from a **fixed table per match count** (2 → side by side, 3 → one row, 4 on a wide screen → one row …). It never looked at the shape of the tiles that came out.
3. It was fed the **window's** shape, not the area the tiles share (window minus header and footer). On a laptop the window is 2.05:1, but the tile area is about 2.4:1.

## 2. Rule: maximum screen use first

**The screen's shape decides, never the number of matches.** For any number of matches on any screen, the projector uses the arrangement in which the scoreboards cover the largest part of the screen. Each board then stretches to fill its tile. There is no table of "N matches → this grid" anywhere in the `auto` path.

- `Side by side` and `Grid` remain as the organiser's explicit overrides and behave as before.
- The compact header and footer (smaller title and QR) switch on whenever tiles are under half the screen's height (grid with 2+ rows). This used to depend on "5 or more matches".

## 3. Grid by coverage (`src/lib/live/layout.ts`)

`gridFor(n, mode, aspect)` with `mode === 'auto'` (and portrait in every mode) calls `bestFit(n, aspect)`:

- Try every column count 1..n with `rows = ceil(n / cols)`. Skip grids with a completely empty column.
- For each grid, compute the board area the boards would really draw in their tiles: `boardCover(tileW, tileH)` from `scoreboard/shapes.ts`. It knows the canvas follows the tile between 16:9 and 1:1 (§4).
- Pick the highest total cover. Within 0.5 %, prefer fewer empty cells, then more columns.

Coverage of the tile area (the board's share of the screen between header and footer):

| Tile area | 1 | 2 | 3 | 4 | 5 | 6 | 8 |
|---|---|---|---|---|---|---|---|
| 1.25 (5:4 / 4:3 screen) | 1×1 100 % | 1×2 71 % | 2×2 75 % | 2×2 100 % | 2×3 79 % | 2×3 95 % | 3×3 89 % |
| 1.5 (4:3 TV) | 1×1 100 % | 2×1 75 % | 2×2 75 % | 2×2 100 % | 3×2 83 % | 3×2 100 % | 3×3 89 % |
| 1.9 (16:9 TV) | 1×1 94 % | 2×1 95 % | 2×2 70 % | 2×2 94 % | 3×2 83 % | 3×2 100 % | 4×2 95 % |
| 2.4 (laptop) | 1×1 74 % | 2×1 100 % | 3×1 80 % | 2×2 74 % | 3×2 83 % | 3×2 100 % | 4×2 100 % |

Before this change, the 4:3 TV with 2 matches covered 42 % and with 3 matches 28 %. The laptop with 4 matches covered 34 % (it used one thin row).

**Measuring** (`live/src/Wall.tsx`): `useSize` on `<main class="grid">`. `useSize(mounted)` re-attaches once the grid appears after "No live matches". Until the first measurement it falls back to the window's shape.

**Override**: `?shape=4:3` (also `16x9`, `5/4`) on the projector link, for screens whose browser reports a misleading size such as overscanning TVs. Every measured shape is scaled by `shape ÷ window shape`. The value is parsed in `live/src/App.tsx`.

## 4. Board canvas that follows the tile (`src/lib/live/scoreboard/`)

- `boardHeightFor(tileAspect)`: the canvas is always 1600 wide, and its height is `1600 / tileAspect` clamped to **900–1600** (16:9 … 1:1). A tile between those shapes is filled completely.
  - Wider tiles keep the 16:9 board and get side bands; widening the layouts sideways is a separate design.
  - Taller tiles get a square board. A portrait canvas (2:3) was tried and rejected: the side-by-side layouts break (basketball's FOULS ran into the shot clock, and table-tennis names became tiny). Portrait-shaped areas instead get stacked tiles from §3.
- `boardPicture(model, style, height = 900)`: the layouts are still drawn for 900 high. Below the header (`TOP = 76`), every y position goes through `Y()` and every height through `V()` (stretch `s = (H − 76) / 824`). Type, lights and box widths grow by the gentler `t = 1 + (s − 1) / 2`, so nothing gets wider than its column. Digits grow by `s` up to their box width.
  - Text that grew may still shrink to the size the 900-high layout allowed before it is cut with an ellipsis (`write` / `num` / `teamName` divide their floors by `t` / `s`).
  - Horizontal room does not grow, so the badminton/table-tennis finished-game columns keep their 82 px width.
  - **Basketball with player tables**: the tables get what their rows need (≤ 44 px × t per row) and the top half stretches over the rest.
- **At 900 high, `s = t = 1` and the output is byte-for-byte the old 16:9 board.** This was checked against a dump of 216 pictures (every sport × theme × size × players × name style, live and final) taken before the refactor.
- Callers that pass no height keep the 16:9 board: the app's live match screen and full screen. The projector tile passes `boardHeightFor(tile width / height × shape fix)`.

## 5. Organiser previews (app, OTA)

- `ProjectorCard` preview: a **16:9 screen / 4:3 screen** chip, preview only and not saved. The miniature takes that shape and uses the same `gridFor`. A caption says every screen fits itself.
- `ScoreboardLookSection`: a **Screen shape 16:9 / 4:3** chip, preview only. At 4:3 it draws the 1200-high board the projector would show.

## 6. Tests (`docs/live-match/engine-tests.cjs`)

- Grid: expectations per screen shape (16:9, 4:3, square, laptop, portrait), explicit modes unchanged, n = 0, unknown shape. A property check over n = 1..8 × 9 shapes: room for every tile, no empty row or column, and **auto is never worse than any other grid**.
- `boardHeightFor` / `boardCover` values.
- Every board setting (sport × theme × scale × players) at heights 900 / 1050 / 1200 / 1400 / 1600:
  - every shape stays on the canvas (`inside`);
  - no text overlaps other text (`readable`, with a negative control checked by hand);
  - a taller canvas never cuts a text that was whole at 16:9 (`noNewCuts`).
- Total: 5151 checks.

## 7. Rollout

1. Deploy the projector: `cd live && npm run build && vercel --prod` (its own Vercel project).
2. **Gym check**: open the projector link on the gym screen with 1, 2, 3, 4 and 6 live matches. If the boards look squashed or stretched, the browser is misreporting the screen size: add `?shape=4:3` to the link (or `5:4`, whatever the screen really is) and check again.
3. Check a 16:9 TV too. Expected changes there: 3 matches = one row of tall boards on a 1080p screen (its tile area is about 2.1:1, where that covers 69 % versus 64 % for 2×2). 4 matches = 2×2 as before.
4. App previews ship with the next OTA. Nothing breaks if the app is older: the hall picture doesn't depend on the app.

## 8. Not built

- Boards **wider** than 16:9 (a single board on a laptop covers 74 %), which would need sideways-growing layouts.
- Portrait boards (stacked team blocks) for screens mounted upright.
- Gaps between tiles are ignored in the coverage maths (≈ 1 % of the screen).
