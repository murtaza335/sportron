# Welcome screen on the projector — plan

Status: **implemented locally**. Production rollout is pending.

## 1. What it is

Before the matches start, or whenever nothing is live, the hall TV can show a full-screen **welcome screen** instead of
"No live matches right now". The organiser turns it on, sets it up in the app, and it goes away by itself when a match
goes live.

Decisions (agreed 2026-12-12):

| Question | Decision |
|---|---|
| When it shows | Automatically while **no match is live** on that screen; hides the moment a match is live |
| Default | **Off.** Off means today's behaviour (empty wall / waiting page), unchanged |
| Area | **Whole screen** only; no per-court welcome tiles |
| Content | **One** screen (no rotating slides yet) |
| Scope | **Per tournament** — every link / TV showing that tournament shows the same welcome |
| Who can switch it on/off | Tournament admins (incl. org admins), sport managers (module admins) **and scorers** |
| Who can edit the content | Tournament admins (incl. org admins) |
| Feature flag | **None** — it ships to everyone; off per tournament until someone turns it on |

## 2. What the hall sees

Two modes, chosen in the app:

**A. Template** — a built-in background + text:
- Background presets drawn by the projector site (CSS gradients, no hosted images): `night` (default), `court`,
  `sunrise`, `light`, plus `cover` = the tournament's cover photo darkened so text stays readable.
- Text (each field empty = automatic default, so a renamed tournament updates by itself):
  - Small line above: default **"Welcome to"**
  - Title: default **tournament name**
  - Subtitle: default **dates · location** from the tournament (dates use UTC)
  - Guests heading: default **"Chief guests"** (hidden when there are no guests)
  - Guests: up to 6 rows of *name* + *title/role* (e.g. "Dr. A. Khan — Rector, NUST")
  - Optional logo (uploaded image, shown above the title)
- Sportron mark stays small in the corner (same as the waiting page; required when the org is brand-locked).

**B. Own image** — an uploaded poster (e.g. made in Canva), 16:9 recommended. Fit option: **Show whole image**
(dark bars if the shape differs) or **Fill screen** (edges cropped). Sportron mark in the corner.

Where it replaces what:

| Link | Today when nothing is live | With welcome on |
|---|---|---|
| Tournament link `/<code>` | Wall header + "No live matches right now" + up-next footer | Full-screen welcome |
| Venue TV `/s/<code>`, event not started | `Waiting` page (org name, "Next on this screen…") | Welcome of the assigned tournament |
| Venue TV `/s/<code>`, event running, nothing live | Empty wall | Full-screen welcome |
| Any link, a match is live (or within its final hold) | Boards | Boards (unchanged) |

Transition: a short cross-fade (respecting reduced motion) so the TV doesn't flash when the first match starts.

## 3. Data (migration 148, additive)

- `tournaments.live_welcome jsonb not null default '{}'` — new column; old builds never read it.
  Shape (all keys optional; missing = default):
  ```json
  { "enabled": false, "mode": "template", "background": "night",
    "kicker": null, "title": null, "subtitle": null, "guests_label": null,
    "guests": [{ "name": "…", "role": "…" }], "logo_url": null,
    "image_url": null, "image_fit": "contain" }
  ```
- A separate column (not a new key inside `live_display`) because: scorers may switch it, which they must not be able
  to do for the other display settings, and `_live_display_clean` has already been text-patched by 145/147 — no third
  patch.
- `_live_welcome_clean(jsonb)` validates (`FIELD_INVALID:<key>`): known keys only; `mode` ∈ template|image;
  `background` ∈ the preset list; text lengths (kicker 40, title 80, subtitle 120, guests_label 40, guest name 60,
  role 80); ≤ 6 guests; `logo_url` / `image_url` must be `https://res.cloudinary.com/…` (same rule as 113);
  `image_fit` ∈ contain|cover; `mode = image` with no `image_url` is allowed to save but renders as template.
- RPCs (SECURITY DEFINER, `auth.uid()` guard, `revoke … from public, anon`, grant `authenticated`):
  - `set_tournament_live_welcome(p_tournament uuid, p_patch jsonb) returns jsonb` — content + enabled;
    `is_tournament_admin` only.
  - `set_tournament_welcome_enabled(p_tournament uuid, p_enabled boolean) returns boolean` — tournament admin, or
    admin/scorer of **any module of that tournament** (`can_score_module`).
  - `get_tournament_live_settings` (existing) gains a `live_welcome` key, plus `can_toggle_welcome` /
    `can_edit_welcome` booleans for the UI.
- Public reads: `get_live_board` and `get_screen_board` (the two anon functions) gain a `welcome` key — the resolved
  welcome object **only when enabled**, else `null`. Nothing private in it (all text is typed by the organiser for the
  public screen). `trg_org_suspended` already covers `tournaments`; a suspended org's TVs keep behaving as today.
- Realtime: changing the welcome sends the existing `config` broadcast on `live:<code>` so open TVs refetch
  immediately (screens on polling pick it up within the poll interval).
- Usage analytics: no new screen RPC → nothing to wrap.

## 4. App

- **Tournament manage screen → Projector card**: new *Welcome screen* section under the existing projector settings:
  on/off switch, mode segmented control (Template / Own image), background chips, text fields with the defaults
  shown as placeholders, guest list editor (add / remove / reorder, max 6), logo + poster upload via
  `lib/pickImage.ts` + `uploadImageFromUri` (Cloudinary), fit option, and a **live 16:9 preview** rendered with the
  same layout rules as the projector.
- **Scorers** (no manage screen access): a compact *Welcome screen on TV: On / Off* switch on the scorer's
  `/score` list (per tournament, including before the draw) and on the tournament *Live* screen when `can_toggle_welcome`. Toast on change;
  errors through `alert()`.
- No native modules → ships **OTA**. Old builds: no section; the column is ignored.

## 5. Projector site (`live/`)

- New `Welcome.tsx` (template + image renderer, preset backgrounds in `styles.css`), used by `Live` (when the board has
  zero live tiles and `welcome` is set) and by `Screen` (waiting or empty board + `welcome`).
- Text scales with the screen (clamp-based sizes) and works on 16:9, 4:3 and portrait TVs; long guest lists wrap to two
  columns.
- Stays free of RN / `@/` imports. **Needs a redeploy of the projector Vercel project.**

## 6. Tests

- `docs/live-match/sql-tests.sql`: validation (bad keys, long text, non-Cloudinary URL, 7 guests), permissions
  (admin edits; scorer toggles but cannot edit content; stranger / anon rejected), `get_live_board` / `get_screen_board`
  return `welcome` only when enabled, guest-mode test still finds no new anon function.
- Manual: TV link with nothing live → welcome; start a match → boards; finish + final hold → welcome returns;
  turn off from a scorer phone → TV switches within seconds.

## 7. Rollout

1. Apply migration 148; run `sql-tests.sql` via `docs/tournaments/local-db/run.sh`.
2. Deploy the projector site (`live/`).
3. OTA the app.
Order matters only loosely: an old projector site ignores `welcome`; an app without the section just can't turn it on.

## 8. V1 scope

- The welcome returns in gaps between matches, after the configured final-score hold.
- The welcome fills the screen, including the area normally used for the up-next strip.
- Future additions include rotating slides, per-TV content, per-court tiles, sponsor logos, and scheduled on/off times.
