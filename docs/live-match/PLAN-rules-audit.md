# Rules audit fixes: badminton, table tennis, volleyball

Status: **Built** (Dec 2026). No migration, no flag; engine + referee panel only, ships OTA.
Follows [`PLAN-pro-scoreboards.md`](PLAN-pro-scoreboards.md).

## 1. Sources checked

| Sport | Source | Notes |
|---|---|---|
| Table tennis | ITTF Statutes 2026 (effective 1 Jan 2026), ch. 2 Laws + ch. 3 Regulations: 2.11–2.15, 3.4.4, 3.5.2 | Official PDF, documents.ittf.sport |
| Badminton | BWF Laws 2025 (adopted 26 Apr 2025) and **2026 text (adopted 25 Apr 2026, effective 4 Jan 2027)**, via worldbadminton.com | BWF's own site refuses automated downloads; worldbadminton.com republishes the BWF text |
| Basketball | FIBA Official Basketball Rules 2026 v1.1 + Basketball Equipment 2026 v1.0 (valid 1 Oct 2026) | Official PDFs, assets.fiba.basketball |
| Volleyball | Owner brief *Volleyball Live Scoring.docx*; FIVB Official Volleyball Rules 2025–2028 from knowledge | FIVB site returned an empty page |

## 2. Findings

Correct already: table-tennis game/serve/ends/timeout/interval rules; badminton 21-point scoring, service courts,
doubles court changes, intervals and ends; all FIBA timing, timeout, team-foul and overtime rules; the FIBA board's
clock tenths (last minute), shot-clock tenths (last 5 s), "O" for overtime, 5th player foul, possession arrow,
timeouts shown as charged (lit), separate timeout clock; all 7 points of the volleyball brief.

| # | Finding | Rule | Fix |
|---|---|---|---|
| F1 | BWF moves to **3 × 15** on 4 Jan 2027: 15 points, 2 clear from 14-all, 21st point wins at 20-all, interval and change of ends at 8. The app's default is still 21 points | BWF Laws 2026: 7.2, 7.4, 7.5, 8.1.3, 16.2.1 | The `badminton_15` preset already matches. Default badminton preset becomes `badminton_15` from 2027-01-04 (UTC); labels name the BWF edition |
| F2 | Volleyball: the next set's first serve goes to the **winner of the last set**. FIVB: the team that did not serve first in the previous set serves first; the deciding set has a new toss | FIVB 7.1, 12.2.2 (from knowledge, not fetched) | New rule key `nextSetServe: 'alternate'` on the volleyball presets |
| F3 | The referee cannot change who serves once the match has started (needed for the deciding-set toss and for corrections) | — | `setServer` works in the break between games and at 0–0 also fixes the game's first server. Referee panel: "⇄ serve" button at the start of a game; a "new toss" reminder before a volleyball deciding set |
| F4 | Volleyball: no countdown between sets | FIVB 18.1 (3 min indoor); beach 1 min | `breakSeconds` 180 (indoor), 60 (beach) on the presets |
| F5 | Table-tennis doubles, game 2+: if the serving pair picks its other player, the receiver stays the same. The first receiver must be the player who served to the chosen server in the previous game | ITTF 2.13.4 | From the second game, swapping either pair swaps both (the receiving order follows the server choice) |
| F6 | Beach volleyball changes ends only at 7 in the deciding set. Rule: every 7 points (sets 1–2) and every 5 points (set 3), combined score | FIVB Beach Volleyball Rules (from knowledge, not fetched) | New keys `changeEndsEvery` / `deciderChangeEndsEvery` (7 / 5); beach preset drops `changeEndsAt` |

Not changed (features, not bugs; listed as known limits): table-tennis expedite system (2.15), cards in table tennis
(3.5.2) and badminton (16.7), towelling pauses every 6 points (3.4.4.1.2), beach technical timeout, FIBA red square
appearing when the 4th foul is entered rather than when the ball is next live.

## 3. Compatibility

- Only **new optional keys** (`nextSetServe`, `changeEndsEvery`, `deciderChangeEndsEvery`); no new values of existing
  keys, no snapshot changes, no server change. Older builds ignore the keys and behave as before.
- Rules are stored on each live row at start, so running matches keep their rules.
- Rules saved by organisers in older builds lack the new keys, so they pick up the preset's value automatically.
  `breakSeconds` is an editor choice, so a saved value (including "None") is kept.
- F1 edge case: a badminton module with **no saved rules** whose tournament spans 4 Jan 2027 switches from 21 to 15
  points for matches started on or after that date. Organisers who want one format for the whole event should pick it
  in the module's scoring rules.

## 4. Steps

1. Types + presets (F1, F2, F4, F6).
2. Engine: next-set serve, `setServer` in the break / at 0–0, table-tennis doubles swap, change-ends-every notice (F2, F3, F5, F6).
3. Referee panel: serve switch + toss reminder (F3).
4. Engine hand tests for every finding; type check; lint.
5. Docs: known limits in `PLAN-pro-scoreboards.md`, AGENTS §20.
