# Professional scoreboards — volleyball, basketball, badminton, table tennis

Status: **Approved, in build** (owner answers in §8). Migration: **147**. Build log: §9.
Builds on [`PLAN.md`](PLAN.md) (live scoring, migration 133) and organizations step F (NUST sport rules).

Sources checked:
- Volleyball: owner brief *Volleyball Live Scoring.docx* (7 points + reference scoreboard image).
- Basketball: **FIBA Official Basketball Rules 2026 v1.1**, Art. 8, 18, 41, 42, 50, 51, and
  **Basketball Equipment 2026 v1.0**, §3.3 (what the scoreboard must show).
- Badminton: BWF Laws of Badminton (Law 7 scoring, Law 8 change of ends, Law 16 intervals).
- Table tennis: ITTF Handbook (2.11 game, 2.13 order of serving, 3.4.4 time-out and breaks, 2.15 expedite).

The work has three parts:
1. **Rules:** close the gaps where the engine does not follow the official rules (§2).
2. **Scoreboards:** one professional board per sport on the projector and in the app's live match screen (§3).
3. **Organiser controls:** text sizes, names, colours and which parts appear, all set from the organiser's phone (§4).

---

## 1. Where we are today

| Area | Today |
|---|---|
| Engine | `sets` family (volleyball, badminton, table tennis) and `timed` family (basketball) in `src/lib/live/` |
| Projector | One generic tile per court (`live/src/Tile.tsx`). It shows the name, big score, a "mid" number, small chips and a context line. It looks the same for every sport |
| In-app live screen | `tournament/[id]/live/[matchId].tsx`, also generic |
| Organiser controls | `ProjectorCard` → `tournaments.live_display`, which accepts 12 whitelisted keys (`_live_display_clean`, migration 133). **There are no size, colour or style settings.** Unknown keys are rejected with `FIELD_INVALID:live_display` |
| Data for viewers | The board already carries the full `snapshot` (not just the `summary`), so a sport-specific board can read timeouts, fouls and serve from the snapshot. **No new server read is needed** |

---

## 2. Rules gap analysis

Legend: ✅ done · 🟡 partly done · ❌ missing

### 2.1 Volleyball (owner brief)

| # | Requirement | Status | Finding / fix |
|---|---|---|---|
| V1 | Team names instead of HOME / VISITOR | 🟡 | The projector already shows entry names. Long names do not fit a scoreboard, so add a **short name** (auto abbreviation that the organiser can edit, §4) |
| V2 | Timer shows the **set duration**; during a timeout it **counts down 30 → 0** | ❌ | The `sets` family has no clock. Add an optional set clock (starts at the first rally, stops at set end) and a timeout countdown that starts when the timeout is recorded. New rule `timeoutSeconds` (volleyball 30) |
| V3 | Max **2 timeouts per set** | ✅ | `timeoutsPerSet: 2` is capped in the reducer. ❌ The projector does not show **timeouts left**; add it to the board |
| V4 | Set counter and timeouts-left counter moved lower; **2 serve lights under each team's score** | ❌ layout | Serving is already tracked (`rally_winner` plus "who serves first" on the start sheet). New board layout in §3.1 |
| V5 | No "fair play" word or light | ✅ | It was never built. Keep it out |
| V6 | Max **25 points per set**, can be set to **15** for short matches | 🟡 | `pointsToWin` can be edited (1–99) in the module rules editor, but nothing makes this obvious. Add one-tap "**25 / 15 points**" chips. With 15, the decider stays 15 |
| V7 | Max **3 sets won**, can be set to **2** (best of 3) | 🟡 | Best of 5 and best of 3 presets exist, but **the round's best-of overrides the preset** (`resolveRules`). Show this as "**Sets to win: 3 / 2**" and warn when the round's best-of disagrees |
| V8 | (found) Context line says "**Game 3**" for volleyball | ❌ bug | The `sets` summary always says "Game". Use the word **Set** for volleyball (sport term map) |
| V9 | (found) Per-set score boxes 1–4 (+5) | 🟡 | `a_sub` / `b_sub` hold the finished sets. The board shows them as a fixed grid of numbered boxes (empty boxes for sets not yet played, as in the reference image) |

### 2.2 Basketball (FIBA 2026)

| # | Rule (article) | Status | Finding / fix |
|---|---|---|---|
| B1 | 4 × 10 min, overtimes of 5 min until there is a winner (Art. 8.1, 8.7) | ✅ | `basketball_fiba` preset |
| B2 | Intervals: 2 min (Q1–Q2, Q3–Q4, before each OT), **15 min half-time** (8.3, 8.4) | ❌ | A break exists, but with no countdown. Add an **interval countdown** to the board (rule `intervals: { short: 120, half: 900 }`) |
| B3 | Game clock shows **mm:ss**, and **ss.f (tenths) in the last minute** of each quarter / OT (Equipment §3.3) | ❌ | `formatClock` has no tenths. Add tenths, and the projector ticks every 100 ms only while under 1:00 |
| B4 | Time-outs 2 (1st half) / 3 (2nd half) / 1 per OT, not carried over (18.2.5–18.2.6) | ✅ | `timeoutLimits` |
| B5 | **At most 2 of the 2nd-half time-outs once the clock shows ≤ 2:00 in Q4** (18.2.5); the board shows the extra ones as taken (Equipment §3.3) | ❌ | Add this to `timeoutLimit()`: with ≤ 2:00 left in Q4, the limit becomes `min(3, taken + 2)` frozen at that moment. The snapshot stores `q4LateBase` |
| B6 | Time-out lasts **1 minute** (18.2.1); an optional timeout clock, separate from the game clock (Equipment §3.3) | ❌ | Same timeout countdown as volleyball, with `timeoutSeconds: 60` |
| B7 | Team-foul penalty **after 4 team fouls** in a quarter (42.1.1). The board shows 1–4, then a **red square** | ❌ off by one | The preset has `bonusAt: 5`, and `inBonus` fires at ≥ 5. FIBA says ≥ 4. Change the FIBA / NBA / school presets to `4`. Running matches keep their stored rules |
| B8 | **Team fouls in overtime count as 4th-quarter fouls** (42.1.3) | ❌ bug | `foulsReset: 'period'` sets fouls to zero at each OT. Add a new value `'quarter_ot_carry'`: reset each quarter, but carry Q4 fouls through every OT. Use it in the FIBA preset |
| B9 | Quarter shown 1–4, "O" for overtime | ✅ | `periodName` returns Q1…Q4 / OT |
| B10 | **Shot clock 24 / 14** (Art. 29, 50, 51) | ❌ | Optional (`shotClock: 24 \| null`). It runs and stops with the game clock and has **Reset 24** and **Reset 14** buttons. It is blanked when the game clock is below the shot clock. **On by default for FIBA, off for the school preset.** One phone can run both clocks; a second "clock operator" device is a later option |
| B11 | **Alternating possession arrow** (Art. 12) | ❌ | Snapshot field `possession: 'a' \| 'b' \| null`, a tap-to-flip button for the scorer, and an arrow on the board |
| B12 | Player fouls 1–5 (5th in red), player numbers and points (Level 1 board, Equipment §3.3) | ❌ | Needs rosters. Team entries already have members with squad numbers (`tournament_entry_members`). **Phase 3, optional:** a player-foul panel for the scorer and a player list on the board. It would only show members' public name and number |
| B13 | Team names, at least 3 characters | 🟡 | Covered by the short names in V1 |

### 2.3 Badminton (BWF)

| # | Rule | Status | Finding / fix |
|---|---|---|---|
| D1 | 21 points, win by 2, cap 30, best of 3 | ✅ | `badminton_21` |
| D2 | Rally-point scoring; serve from the right on an even score, left on odd; doubles service courts | ✅ | `serviceCall` (step F) |
| D3 | Interval at 11 (≤ 60 s); interval between games (≤ 120 s) | 🟡 | The reminder at 11 exists, but there is **no countdown**. Add interval countdowns: 60 s at 11, 120 s between games |
| D4 | Change ends after each game and at 11 in the third game | 🟡 | The reminder at 11 in the decider exists. Add a "Change ends" banner on the board at the start of every game |
| D5 | Doubles: both players' names, server and receiver marked | 🟡 | The scorer screen has this, but the board shows only the entry name. Show both member names and the server's name in bold |
| D6 | Match duration clock (shown on professional boards) | ❌ | Reuse the set clock from V2 as a **match clock** (it counts up from the first rally) |
| D7 | Misconduct cards (yellow / red / black) | ❌ | Optional counters (`cards`). Shown as a small coloured mark next to the name. **Owner decides whether it is needed** |

### 2.4 Table tennis (ITTF)

| # | Rule | Status | Finding / fix |
|---|---|---|---|
| T1 | 11 points, win by 2; best of 5 / 7 from the round | ✅ | `table_tennis_11` |
| T2 | Serve changes every 2 points, every point from 10–10; first server alternates each game | ✅ | `serveTurn` |
| T3 | Change ends in the deciding game at 5; doubles order A1→B1→A2→B2 with the receiver swap | ✅ | step F |
| T4 | **One time-out per player / pair per match**, up to 1 minute (3.4.4.3) | ❌ | `timeoutsPerSet` is per set. Add `timeoutScope: 'set' \| 'match'` (TT: `'match'`, 1) plus the 60 s countdown. The board shows a **"T"** mark once it is used, as professional TT boards do |
| T5 | Break between games up to 1 minute (3.4.4.1) | ❌ | Interval countdown, 60 s |
| T6 | Expedite system after 10 min in a game (unless 18+ points) (2.15) | ❌ | Optional, **off by default**. It uses the game clock; when it fires, the board shows "EXPEDITE" and the serve then alternates every point |
| T7 | Yellow / red cards | ❌ | Same optional counters as D7 |

### 2.5 Common gaps

- **No per-sport words:** the summary line says "Game" everywhere. Add a term map: volleyball **Set**, badminton / TT **Game**.
- **No interval / timeout countdowns** in any rally sport. One shared mechanism covers all four sports (§5.2).
- **No short names or team colours** for a scoreboard look.

---

## 3. Scoreboard designs (projector + in-app live screen)

Every board uses the same shared pieces (`live/src/boards/`). A pure layout model goes in the engine (`src/lib/live/scoreboard.ts`), so the app's preview and the projector render the same thing.
- **Classic LED theme** (default for these 4 sports): black background, team names in white, scores in red seven-segment-style digits, clocks in amber, small counters in green, as in the reference image. A **Modern** theme (the current card look) stays available.
- Digits use a bundled seven-segment / tabular font. Text never wraps: it shrinks to fit, then truncates to the short name.
- Single-match mode (`?match=` or one court) fills the screen. In multi-court mode, each tile renders a **compact** version of the same board.

### 3.1 Volleyball (from the owner's image, with the brief applied)

```
 ┌──────────────────────────────────────────────────────────────┐
 │  NUST EAGLES          ┌──────────────┐         FAST FALCONS  │
 │                       │    18:42     │  ← set duration      │
 │   ┌──────┐            │ (TIMEOUT 0:27)│  ← 30→0 during T/O   │
 │   │  12  │            └──────────────┘          ┌──────┐     │
 │   └──────┘                SET 4                 │  10  │     │
 │    ● ○  ← serve lights                         └──────┘     │
 │                                                  ○ ○         │
 │  1  25–18                                     3  20–25       │
 │  2  25–23        TIMEOUTS LEFT  [1]  [2]      4   –          │
 │                  SETS WON       [2]  [1]      5   –          │
 └──────────────────────────────────────────────────────────────┘
```
- The two serve lights sit under each team's score. The serving team's lights are on.
- The set counter and timeouts-left are moved lower, as asked. There is no fair-play light.
- There are as many set boxes as `bestOf` (3 or 5). The decider box says "to 15".

### 3.2 Basketball (FIBA)

```
 ┌──────────────────────────────────────────────────────────────┐
 │  EAGLES                  ┌─────────┐                FALCONS  │
 │  ┌──────┐                │  07:42  │  (ss.f under 1:00)       │
 │  │  68  │                └─────────┘                ┌──────┐ │
 │  └──────┘                 QTR  4 / O                │  71  │ │
 │                          ◄ POSSESSION                └──────┘ │
 │  FOULS ▮▮▮▢ (red ■ at 4)   SHOT 14      FOULS ▮▮▢▢           │
 │  T/O ●●○                (TIMEOUT 0:43)       T/O ●○○          │
 └──────────────────────────────────────────────────────────────┘
```
- Team fouls appear as 1–4 dots; from the 4th foul on, a **red square** shows, as the FIBA Equipment rules describe.
- Time-outs left appear as dots. In the last 2:00 of Q4, the surplus is shown as taken (B5).
- The shot clock appears only when it is switched on. Phase 3 adds the player rows (number, fouls 1–5 with the 5th in red).

### 3.3 Badminton / table tennis

```
 ┌──────────────────────────────────────────────────────────────┐
 │  COURT 2 · Men's Singles · Semi-final           ⏱ 0:34:12   │
 │                                                              │
 │  ● ALI RAZA        (club)      │ 21 │ 18 │ ▌ 9 ▐  │  GAMES 1 │
 │    HAMZA KHAN      (club)  T   │ 15 │ 21 │ ▌ 7 ▐  │  GAMES 1 │
 │                                                              │
 │          GAME 3 · MATCH POINT ALI RAZA · CHANGE ENDS         │
 │                    INTERVAL 0:42                              │
 └──────────────────────────────────────────────────────────────┘
```
- This is the TV-graphic style: rows, not halves. A ● marks the server (and the server's name in doubles). The finished games sit beside the current score, which is the largest.
- "T" means the time-out has been used (table tennis). Card marks are optional.
- The interval / break countdown appears in the banner line.

---

## 4. Organiser controls (from the organiser's phone)

These live in **Projector screen** (`ProjectorCard`, tournament manage), in a new **Scoreboard look** section with a **live preview** that uses the same layout code.

| Setting | Values | Default |
|---|---|---|
| Theme | Classic LED · Modern · Light (daylight halls) | Classic LED |
| Team / player name size | 70 % – 160 % slider (steps of 10) | 100 % |
| Score size | 70 % – 140 % | 100 % |
| Clock size | 70 % – 140 % | 100 % |
| Name style | Full · Short (auto or edited) · UPPERCASE on/off | Full, uppercase on |
| Side colours | 8 swatches per side (A / B) | red / red (LED), blue / orange (Modern) |
| Show | serve lights · timeouts · team fouls · set boxes · shot clock · possession arrow · match clock · interval countdown · cards | all on where the sport has them |
| Per-sport override | The settings above, overridden per sport (module) | inherit |

**Short names** are stored per entry. An organiser edits them from the entry sheet; the default is an automatic 3–12-character abbreviation.

**Per-screen override (phase 2):** `organization_screens.display` (jsonb) so that one venue TV can use bigger text than another. Screen settings win over tournament settings.

How it reaches the screens: the existing **`config` broadcast** already fires when `live_display` changes, so open projector screens change at once, with no reload.

---

## 5. Data and code changes

### 5.1 Migration `147_live_scoreboard_display.sql` (additive only)
- `_live_display_defaults()` gets a nested `board` object: `{ theme, name_scale, score_scale, clock_scale, name_style, uppercase, colors:{a,b}, show:{…}, modules:{<module_id>:{…}} }`.
- `_live_display_clean()` adds `board` to `v_known`. It validates ranges and enums and caps the size (jsonb ≤ 4 KB, ≤ 40 module overrides). **Old app builds never send `board`**, and their patches keep merging with `||`, so nothing breaks.
- Short names: `tournament_entries.short_name text null`. A trigger validates it on change only (1–12 characters; never a `CHECK`, see the AGENTS hardening rule). It is written through the existing entry RPCs as an **optional new parameter** (with default null, so old clients' calls keep matching). The board reads (`get_live_board`, `get_live_tournament_board`, `get_screen_board`) add `short` to each side. Edit the `_usage_inner_*` versions where they are wrapped.
- Phase 2: `organization_screens.display jsonb`, `org_set_screen_display`.
- Add `trg_org_suspended` to any new tournament table (none planned).
- SQL tests: extend `docs/live-match/sql-tests.sql` (valid / invalid `board` values, size cap, anon board still has no private fields).

### 5.2 Engine (`src/lib/live/`, pure TS, OTA)
New **optional** fields only, so snapshots and rules from older builds still load:
- `SetsRules`: `timeoutSeconds?`, `timeoutScope?: 'set'|'match'`, `intervals?: { mid?: {at, seconds}, between?: number }`, `clock?: 'set'|'match'|null`, `expedite?: {afterSeconds, unlessPoints} | null`, `term?: 'set'|'game'`.
- `SetsSnapshot`: `setClock?: ClockState`, `pause?: { kind: 'timeout'|'interval', side?: Side, startedAt: number, seconds: number } | null`, `matchTimeouts?: Pair`, `expedite?: boolean`, `cards?`.
- `TimedRules`: `shotClock?: 24|null`, `foulsReset` + `'quarter_ot_carry'`, `timeoutSeconds?`, `intervals?: {short, half}`, `lateQ4TimeoutCap?: 2|null`.
- `TimedSnapshot`: `shot?: ClockState & { base: 24|14 }`, `possession?: Side|null`, `pause?`, `q4LateBase?: Pair`, `players?` (phase 3).
- `formatClock(…, { tenths: true })`, used below 60 s for basketball.
- `scoreboard.ts`: `boardModel(snapshot, rules, display) → { sides, clock, pause, counters, boxes, banners }`. This is pure and tested, and both the app and `live/` use it.
- Preset fixes: FIBA/NBA/school `bonusAt: 4`, FIBA `foulsReset: 'quarter_ot_carry'`, TT `timeoutScope: 'match'` with 1 timeout, the timeout / interval seconds above, volleyball `term: 'set'`, a new `volleyball_15` preset.
- Countdowns are **never one message per second**. The snapshot stores `startedAt + seconds` once, and viewers count down locally (the same approach the clocks use today). This keeps within the Free-plan limits.

### 5.3 Scorer screens (app)
- `RallyPanel`: when the sport has a timeout countdown, a **Timeout** button replaces the ± counter. It also gets an interval banner with a "Skip" button and a "Start set clock" button (the clock also starts automatically on the first point).
- `TimedPanel`: shot clock strip (Reset 24 / Reset 14 / blank), a possession arrow toggle, a Timeout button (with a 60 s countdown), and the B5 late-Q4 limit shown on the chip.
- `RulesEditor`: the new fields, the volleyball "25 / 15 points" and "Sets to win 3 / 2" chips, and a best-of mismatch warning.

### 5.4 Projector (`live/`) and in-app viewer
- `live/src/boards/{VolleyBoard,BasketBoard,RacketBoard}.tsx`, chosen by `sport` + `family`. If the sport or snapshot is unknown, the board falls back to today's `Tile`.
- A seven-segment web font is bundled in `live/` (no network font).
- `useNow` ticks every 100 ms only while some board shows tenths; otherwise it ticks every 1 s.
- The app's live match screen uses the same `boardModel` with RN components (landscape full screen with a "Scoreboard view" toggle).

---

## 6. Backward compatibility and rollout

- Everything ships **OTA behind the existing `live_scoring` flag** plus a new sub-flag, **`pro_scoreboards`**. With it off, the old tile is used everywhere.
- Old scorer builds produce snapshots without the new fields, so the boards hide those parts. New rules keys sit on the module (`live_rules`), and old builds ignore unknown keys (`resolveRules` only copies keys the preset knows, and old presets don't know them).
- Running live rows keep the `rules` they started with, so the preset fixes (B7 / B8) apply only to matches started afterwards.
- No RPC signature change. The new entry-RPC parameter has a default. The `board` display key is additive.
- `live/` must not import RN or `@/`, and the engine stays pure.

---

## 7. Build steps

| Step | What | Size |
|---|---|---|
| S1 | Engine: rule fixes B7, B8, B5, T4, V8 term map + presets + hand tests in `engine-tests.cjs` | S |
| S2 | Engine: shared pause (timeout / interval countdown), set / match clock, tenths formatting, shot clock, possession | M |
| S3 | Scorer UI: Rally / Timed panel controls, RulesEditor fields and volleyball chips | M |
| S4 | `scoreboard.ts` model + tests | S |
| S5 | Migration 147: `board` display key, short names, board reads + SQL tests | M |
| S6 | Projector boards ×3 + LED theme + fonts + scaling | L |
| S7 | Organiser **Scoreboard look** section with live preview; short-name editing | M |
| S8 | In-app live match "Scoreboard view" | M |
| S9 | On-device rehearsal: one full volleyball, basketball, badminton and TT match on a projector | — |
| Phase 2 | Per-screen display override (`organization_screens.display`) | S |
| Phase 3 | Basketball player fouls / points by squad number (B12); cards (D7 / T7); TT expedite (T6) | M |

---

## 8. Owner decisions (2026-11-30)

| # | Question | Decision |
|---|---|---|
| 1 | Shot clock | **One phone** runs the game clock and the shot clock |
| 2 | Basketball player fouls | **Build now** (fouls 1–5 with the 5th in red, and points per player) |
| 3 | Racket-sport cards | Later (not selected) |
| 4 | Volleyball best-of | **The round wins**; show a clear warning when the sport rules disagree |
| 5 | Default look | **Classic LED for all four sports** |
| 6 | Per-TV size settings | Later (not selected) |

Also left for later: table-tennis expedite system (T6).

### Changes to the design made while building
- New engine rules are **new keys** (`otFoulsCarry`, `timeoutScope`, …) and never new values of existing keys, so an
  older app build that reads rules saved by a newer one keeps behaving as it did.
- Short names are written by their own RPC (`set_entry_short_name`) instead of a new parameter on the entry RPCs, so no
  existing function signature changes.
- Scoreboards are drawn from one pure layout (a list of shapes on a 1600 × 900 canvas; since Dec 2026 the canvas can be up to 1600 high so the board fills a near-square tile — [`PLAN-screen-fit.md`](PLAN-screen-fit.md)) rendered as SVG by both the
  projector and the app, so the organiser's preview is exactly what the hall shows. The seven-segment digits are drawn
  as shapes; no font file is needed.

## 9. Build log

Built 2026-11-30 on branch `dev`. Nothing is pushed, deployed or applied to the real database.

| Step | Commit | Result |
|---|---|---|
| Decisions | `1d0c53e` | §8 |
| S1 rule fixes | `70ac551` | B5, B7, B8, T4, V8, 15-point volleyball preset, upgrade of rules saved by older builds |
| S2 timers and counters | `6d3cb9f` | Timeout / interval countdowns, set and match timers, tenths, shot clock, possession, player fouls and points, doubles player order |
| S3 referee controls | `8d35abf` | Buttons for the above, best-of warning, new rule settings, volleyball quick choices |
| S4 board layouts | `5dbd6af` | Pure model + layout for the three boards, three themes |
| S5 server | `3d3c766` | Migration 147 + 31 database checks |
| S6 projector | `9218003` | New tiles when the flag is on |
| S7 organiser controls | `c3d65e1` | Look settings with live preview, short names |
| S8 phone viewer | `d67ca71` | Scoreboard + full screen on the live match screen |
| Review | `2dd2500` | Best-of change kept custom rules; quieter round warning; stale scorer noticed with a set timer |

**Checked:** engine tests (807), offline-sync tests (46), organization wizard and guest route tests, all database test
files on a local Postgres (migration 147 also re-applied), type check of the app and `live/`, lint. The boards, the
projector demo, the scoring panels, the look settings and the phone viewer were looked at in a desktop browser.

**Not checked:** an Android phone, a real projector / TV, a real match against the real database, live connection
updates of the new settings.

**Known limits**
- Cards (D7 / T7), table-tennis expedite (T6) and per-TV look settings are not built.
- The board shows 4 team fouls as the red square at once; FIBA shows it when the ball next becomes live.
- ~~Interval countdowns are not started for volleyball set breaks.~~ Fixed by [`PLAN-rules-audit.md`](PLAN-rules-audit.md) (3 min indoor, 1 min beach).
- A countdown or clock uploaded late (referee offline) shows from the moment it arrives until the next update.
- Signed-out guests see the plain live match view in the app (feature flags need a sign-in).
- ~~Badminton / table-tennis rules were taken from knowledge of the BWF / ITTF laws, not from a fetched copy.~~
  Checked against the ITTF Statutes 2026 and the BWF Laws 2025 + 2026 text in [`PLAN-rules-audit.md`](PLAN-rules-audit.md),
  which also fixes the volleyball next-set serve, the table-tennis doubles game-2 receiver, beach change of ends and
  switches the badminton default to 15 points on 4 Jan 2027.

## 10. Rollout and rehearsal (S9, owner)

Order matters: database → projector site → app → switch on.

- [ ] Apply `supabase/migrations/147_live_pro_scoreboards.sql` (safe to run twice). Run `docs/live-match/sql-tests.sql`
      only on a test database.
- [ ] Deploy the projector site (`live/`, Vercel project of the projector).
- [ ] Publish the app update (OTA: no native dependency was added; confirm the fingerprint is unchanged), and the web build.
- [ ] No edge function changed.
- [ ] Referee changes and rule fixes are live for anyone with `live_scoring` as soon as the update arrives. Tell scorers.
- [ ] Switch on `pro_scoreboards` (admin panel → Config → feature flags). Switching it off returns the old tiles.
- [ ] In each volleyball sport: Manage sport → check "points per set" and "sets to win", then **Set all rounds to best of N**.
- [ ] Enter team rosters (names, shirt numbers) for basketball; doubles pairs for badminton / table tennis.
- [ ] Organiser: Manage tournament → Scoreboard look: sizes, short names, player names on / off.
- [ ] Rehearse one full match per sport on the venue screen: read it from the back of the hall; check timeout and
      interval countdowns, set / quarter change, shot clock, a fouled-out player, and a scorer going offline.
