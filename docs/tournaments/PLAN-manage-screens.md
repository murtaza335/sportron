# Plan: simplify "Manage tournament" and move screen settings to their own page

Status: **built (needs on-device check)**. App-only change (no migration, no edge function, no native module), so it can ship **OTA**.

## 1. Problem

`src/app/tournament/[id]/manage.tsx` is one long scroll that mixes four kinds of work:

| Group | What is there today | Where it comes from |
|---|---|---|
| Tournament | OrgLifecycle (org only), cover, name, description, organization, location, starts/ends, status, **Save** | `manage.tsx` |
| Setup | Entry form link, Sports list + Add sport, Discount codes | `manage.tsx`, `PromoManageSection` |
| **Screens** | Show on screen (venue TVs, org only), projector link + code + change-link sheet, scoreboard look, "What the screen shows" (7+ switches + title), courts & layout (courts, layout, per screen, final hold, preview), welcome screen editor | `ShowOnScreen`, `ProjectorCard` (471 lines, it also renders `ScoreboardLookSection` and `WelcomeSection`) |
| People | Co-organizers / tournament admins | `CoOrganizers` / inline |

The screen part is now **more than half the page**. It saves on every change, while the details form above it needs a **Save** button. Organisers who only want to fix a date have to scroll past it, and people who set up the hall screen have to scroll past the form.

## 2. Decisions (agreed)

1. **New route `/tournament/[id]/screens`** ("Screens") holds every screen feature. The manage page keeps **one row** that links to it.
2. **Manage page is grouped** into titled sections: **Details** (form + Save), **Setup**, **Screens** (the single row), **People**. Nothing else moves.
3. **Screens page uses collapsible cards**: the projector link card is always open at the top, and every other section is a card with a one-line summary that opens on tap.
4. **Access unchanged**: tournament admins only. The welcome editor still follows the server's `can_edit_welcome`. No server change.

## 3. Target layout

### Manage tournament (after)

```
[OrgLifecycle / SuspendedBanner]         (org tournaments, unchanged)

DETAILS
  Cover · Name · Description · (Organization) · Location · Starts · Ends · (Status)
  [Save changes]

SETUP
  Entry form                          ›
  SPORTS  3
    [TT] Singles  ● Live              ›
    ...
  [Add sport]
  Discount codes                         (PromoManageSection, unchanged)

SCREENS
  ▣ Screens & projector               ›
    Projector link on · seecs-open       (summary line, see §5.3)

PEOPLE
  Co-organizers / Tournament admins      (unchanged)
```

### Screens (new page)

```
VENUE TVS                               (org only, ShowOnScreen, hidden if no TVs)
  Main hall TV   Showing this tournament
  Court 2 TV     Nothing assigned   [Show here]

PROJECTOR LINK                          (always open)
  Projector link                [● On]
  sportron-live.../seecs-open   code SEECS-OPEN
  [Share link] [Change link]

▸ What the screen shows      School · Court · Up next · Footer
▸ Courts & layout            3 courts · Auto · 4 per screen · final 1 min
▸ Scoreboard look            Standard            (pro_scoreboards flag)
▸ Welcome screen             On · 2 guests       (can_edit_welcome)
```

Order: venue TVs first, because assigning a TV is the most common action on the day. Then the link, then the look settings.

## 4. Gating (must match today exactly)

| Piece | Shown when (today) | Stays |
|---|---|---|
| Venue TVs | `organizations` flag && `t.organization_id` && my org role && org not suspended && ≥1 screen | same (`ShowOnScreen` already checks all but the flag) |
| Projector link, What it shows, Courts & layout | `live_scoring` flag && live settings load (not `isLiveUnavailable`) | same; the two look cards are also hidden while the link is off (today they are not rendered then) |
| Scoreboard look | `live_scoring` && `pro_scoreboards` && `live_display.board !== undefined` | same |
| Welcome screen | `settings.can_edit_welcome && welcome_defaults && live_welcome` (shown even with `live_scoring` off) | same |

**Manage row visibility**: show the "Screens & projector" row when the Screens page would show at least one card:
`orgMode || (settings && (liveScoringFlag || settings.can_edit_welcome))`. While settings load, render the row only if `orgMode || liveScoringFlag` (no layout jump in the common case). If none apply, hide the row. The page itself shows an empty state ("Nothing to set up yet") if it is opened by a link anyway.

## 5. Implementation

### 5.1 Shared data hook: `src/hooks/useLiveSettings.ts` (new)

Pulls the data logic out of `ProjectorCard` so the page, its cards and the manage row share it.

```ts
useLiveSettings(tournamentId, tournamentUpdatedAt?) => {
  settings: LiveSettings | null;
  unavailable: boolean;           // isLiveUnavailable(e)
  loading: boolean;
  setSettings: Dispatch<...>;     // for optimistic updates by the cards
  patchDisplay(p: Partial<LiveDisplaySettings>): Promise<void>; // optimistic + revert + toast (moved from ProjectorCard.patch)
  refresh(): Promise<void>;
}
```

- Same calls as today: `fetchLiveSettings`, `setLiveDisplay` from `services/tournamentsLive`.
- Keep the `alive` guard and the refetch on `tournamentUpdatedAt`.
- A small module cache (`Map<tournamentId, LiveSettings>`, same idea as `useCachedLoad`) so the manage row summary and then the Screens page open without a second spinner. Invalidate on every write.

### 5.2 Split `ProjectorCard.tsx` into focused pieces (`src/components/live/screens/`)

| New file | Content moved from `ProjectorCard` |
|---|---|
| `parts.tsx` | `Chip`, `SwitchRow`, `SCREEN_SHAPES`, `HOLD_OPTIONS`, shared styles |
| `SettingsCard.tsx` | **new** collapsible card: header (title, summary line, chevron) built on `PressableScale` + `Collapsible`; props `title`, `summary`, `open`/`onToggle` (controlled), `children`; haptic `selection` on toggle; reduced motion through `Collapsible` |
| `ProjectorLinkCard.tsx` | link switch + confirm, URL/code box, Share, Change link + the change-link `BottomSheet` (`toggleLink`, `changeCode`, `confirmChange`, `customValid`) |
| `ScreenContentCard.tsx` | "What the screen shows": school, extra public fields (max 2), sport name, court, up next, recent, footer (`promo_locked`), privacy note, title input |
| `CourtsLayoutCard.tsx` | courts list (move/remove/add, "Add Court 1–3"), layout, courts per screen, final hold, `Preview` + shape chips |
| `summaries.ts` | pure functions for the one-line summaries (testable, no RN imports) |

`ScoreboardLookSection` and `WelcomeSection` stay where they are. They are only wrapped in a `SettingsCard` on the new page. `ScoreboardLookSection` already opens its own sheet, so its card body is just its existing "Change the scoreboard look" button.

After the split, **delete `ProjectorCard.tsx`** (its only user is `manage.tsx`, checked with grep). Do not keep a re-export: nothing else imports it.

### 5.3 Summary lines (`summaries.ts`)

- **What it shows**: the names of the switches that are on, joined with ` · `, truncated to one line (`numberOfLines={1}`). With none on: "Names and scores only".
- **Courts & layout**: `"{n} courts · {Auto|Side by side|Grid} · {max} per screen · final {hold}"`; with no courts: "No courts pinned · Auto".
- **Scoreboard look**: "Standard" when `board` is empty, otherwise "Custom" (+ "· per sport" if `board.modules` has keys).
- **Welcome screen**: "On" / "Off" (+ " · N guests").
- **Manage row**: link on → `Projector link on · {code}`; link off → `Projector link off`; org with TVs and no live flag → `Venue TVs`.

### 5.4 New screen: `src/app/tournament/[id]/screens.tsx`

- Uses `useTournament(id)` for `detail` / `isTournamentAdmin` and the same "No access" view as `manage.tsx` (copy that block).
- `useLiveSettings(id, t.updated_at)`.
- Renders, in order: `ShowOnScreen` (when `orgMode`), `ProjectorLinkCard`, then the `SettingsCard`s according to §4.
- Card open state lives in the page (`useState<Set<string>>`). All cards start **closed**. If the link is off, only the link card is shown, the same as today.
- `ScrollView` + `keyboardShouldPersistTaps="handled"`, `MaxContentWidth`, safe-area bottom padding: copy the manage styles.

**Unsaved welcome draft** (the one card with its own Save button): `Collapsible` unmounts closed content, so collapsing would lose the draft.
- Add an optional `onDirtyChange?(dirty: boolean)` prop to `WelcomeSection` (additive, used nowhere else yet).
- When the welcome card is dirty and the user collapses it → `alert('Discard changes?', …)` from `@/lib/alert` (Cancel / Discard, destructive). No native dialogs.
- Same guard when leaving the page: `navigation.addListener('beforeRemove', …)` only while dirty. (Today the draft is lost silently on leaving the manage page, so this is an improvement.)

The title field in "What the screen shows" saves `onEndEditing`. Check on web and Android that collapsing the card while the field is focused still saves (blur fires before unmount). If it does not, save on `onBlur` as well.

### 5.5 Routing (follow the AGENTS.md new-route rules)

1. `src/lib/tournamentRoutes.ts`: `screens: (id) => h(\`/tournament/${id}/screens\`)`.
2. `src/app/_layout.tsx`: `<Stack.Screen name="tournament/[id]/screens" options={{ ...pushOptions, title: 'Screens' }} />` next to `manage`.
3. `vercel.json`: rewrite `/tournament/:id/screens` → `/tournament/[id]/screens`, placed **before** the `/tournament/:id` catch rule.
4. Back with no history: `parentOf('/tournament/<id>/screens')` = `/tournament/<id>`, which is a real screen, so no `NON_SCREEN_PARENTS` change is needed. Better: pass `fallback={tournamentRoutes.manage(id)}` through the header so a refresh + Back lands on Manage.
5. Guest mode: **do not** add it to `isGuestRoute`. It stays login-gated by default.

### 5.6 Manage page changes (`manage.tsx`)

- Remove the `ProjectorCard` and `ShowOnScreen` imports and their JSX.
- Add section headings with the existing `SectionLabel`: **Details**, **Setup**, **Screens**, **People**. Wrap each group in `<View style={{ gap: Spacing.md }}>` so the space between groups (`Spacing.lg` + heading) is clearly larger than the space inside a group.
- Move the "Entry form" row under **Setup** (it already sits after Save; it just gets the heading).
- Add the **Screens** row (same `linkRow` style as Entry form, icon `MonitorPlay` or `Tv` from lucide, title + muted summary line from §5.3, `ChevronRight`), gated by §4.
- The **People** heading replaces the current "Tournament admins" label in the non-org branch. `CoOrganizers` keeps its own heading, so in org mode do not add a second one (check its markup first).
- Nothing changes in the form logic, `save()`, `dirty` or the status handling.

### 5.7 Second entry point (Live page)

`src/app/tournament/[id]/live/index.tsx` already shows `WelcomeToggle` to admins. Next to it, under the same condition, add a small "Screen settings ›" link to `tournamentRoutes.screens(id)`. Organisers are usually on the Live page on match day.

## 6. Backward compatibility

- No change to the DB, RPCs or edge functions, and no new native dependency, so the build fingerprint is unchanged and this is an OTA update.
- Old builds keep the old long manage page. They use the same RPCs, so settings stay in sync both ways.
- A web link to `/tournament/<id>/screens` opened in an old **native** build would hit Unmatched Route. That is acceptable because we never send that link in pushes or shares.

## 7. Build order (each step leaves the app working)

1. `useLiveSettings` hook + `components/live/screens/parts.tsx`. Make `ProjectorCard` use them, with no visible change.
2. Split `ProjectorCard` into `ProjectorLinkCard`, `ScreenContentCard` and `CourtsLayoutCard`, rendered in the same order inside `ProjectorCard`, with no visible change. Check on device.
3. `SettingsCard` + `summaries.ts`.
4. New `screens.tsx` route + routes helper + Stack registration + `vercel.json` rewrite.
5. `WelcomeSection.onDirtyChange` + discard guard (collapse + `beforeRemove`).
6. Manage page: remove the screen parts, add section headings and the Screens row. Delete `ProjectorCard.tsx`.
7. Live page link.
8. AGENTS.md: add `screens.tsx` to the tournament route list (Project Structure + Routing), point §15's "`ProjectorCard` on the tournament manage screen" at the new page, and note `useLiveSettings`.

## 8. Verification

- `npx tsc --noEmit`, `npm run lint`.
- Route sanity: every route's `parentOf` is a real screen, and a `vercel.json` rewrite exists for `screens`.
- Manual checklist (web + Android, light + dark):
  - [ ] Manage: four headed sections; editing details + Save works as before; the Screens row summary is correct (link on/off, code).
  - [ ] Flags: `live_scoring` off + no welcome rights + non-org → no Screens row. `live_scoring` off + `can_edit_welcome` → row shown, page shows only the Welcome card. `pro_scoreboards` off → no Scoreboard look card.
  - [ ] Link off → only the link card (+ TVs/welcome). Turning it on shows the cards. Turning it off asks for confirmation through the in-app dialog.
  - [ ] Every switch, chip and court edit saves optimistically, survives a reload, and an error reverts with a toast (test with airplane mode).
  - [ ] Change link: random + custom code, invalid code error inline, old link stops working.
  - [ ] Welcome: edit → collapse → "Discard changes?" → Cancel keeps the draft. Edit → Back → same prompt.
  - [ ] Title field saves when the card is collapsed while focused.
  - [ ] Org tournament: Venue TVs "Show here" works; suspended org hides it.
  - [ ] Hard reload of `/tournament/<id>/screens` on the Vercel build loads; Back goes to Manage.
  - [ ] Non-admin opening the URL sees "No access"; a guest is sent to login.
  - [ ] Reduced motion: cards open without animation.

## 9. Out of scope

- Server permission changes (scorers / module admins editing screens).
- Per-TV look overrides, splitting the details form into its own page, moving Discount codes.
