# Tournament brackets by hand: SQL runbook

Use this when an organiser hands you a fixed draw (a poster or a sheet) and the
bracket in the app has to match it exactly, instead of the one the
**Generate bracket** button makes. Run everything in the **Supabase SQL editor**
(it runs as `postgres`, so the app's admin checks don't apply).

Creating tournaments and modules and adding admins is in [owner-sql.md](owner-sql.md).
This file starts once a module exists.

> **Scope:** single elimination (knockout) modules for individual players. League,
> groups and double elimination modules: use the app's **Generate** button.

---

## 0. Quick facts (read once)

- **Module status flow:** `draft → open → seeding → in_progress → completed`.
  Results can only be entered in the app while the module is `in_progress`. The
  scripts below set that for you.
- **Don't press "Generate bracket" in the app afterwards.** It redraws from the
  seeds and throws your hand-made draw away. It only works in `seeding`, so a
  module left `in_progress` is safe.
- **Bracket shape:** match `n` of a round feeds match `(n+1)/2` of the next one.
  Odd `n` takes the top slot (A), even `n` the bottom slot (B). So M1 + M2 → QF1, QF1 + QF2 → SF1,
  and so on. Write your round-1 list **in bracket order, top to bottom**.
- **Bracket size** = the next power of two (8, 16, 32, 64). With fewer players the
  rest are **byes**: that player goes straight to round 2.
- **Match labels** (`code`): `QF1…`, `SF1/SF2`, `F`, `3P`. Earlier rounds default to
  `R1-1`, `R2-3`… You can rename them (e.g. `M1`), up to 12 characters.
- **Times** are stored in UTC. Always write them with `at time zone 'Asia/Karachi'`
  (PKT), as the scripts do.
- **Notifications:** if the tournament is **published**, setting or changing a match
  time sends "Match scheduled" to players **linked to a Sportron account**.
  Name-only players get nothing.
- **Deleting rounds** deletes their matches, results and live scores. Deleting a
  player clears them from every match.
- **Everything is one transaction.** If a `do $$ … $$` block raises an error, nothing
  is changed.

---

## 1. Find the module and look at it

```sql
-- module id, status, player count
select m.id as module_id, m.name as module, t.name as tournament,
       m.status, m.format, m.participant_type, m.third_place_match,
       (select count(*) from public.tournament_entries e
         where e.module_id = m.id and e.status = 'active') as players
from public.tournament_modules m
join public.tournaments t on t.id = m.tournament_id
where m.name ilike '%tekken%' or t.name ilike '%tekken%';   -- ← search word
```

```sql
-- players in the module
select id, name, seed, status
from public.tournament_entries
where module_id = '<MODULE_ID>'
order by seed nulls last, name;
```

```sql
-- the current bracket (use this after every change to check)
select tm.code, r.name as round, tm.round_number as rnd, tm.match_number as no,
       to_char(tm.scheduled_at at time zone 'Asia/Karachi', 'YYYY-MM-DD HH24:MI') as pkt,
       coalesce(a.name, '—') as player_a, coalesce(b.name, '—') as player_b,
       tm.status, w.name as winner, nx.code as winner_goes_to, tm.next_slot
from public.tournament_matches tm
join public.tournament_rounds r on r.id = tm.round_id
left join public.tournament_entries a on a.id = tm.entry_a_id
left join public.tournament_entries b on b.id = tm.entry_b_id
left join public.tournament_entries w on w.id = tm.winner_entry_id
left join public.tournament_matches nx on nx.id = tm.next_match_id
where tm.module_id = '<MODULE_ID>'
order by tm.is_third_place, tm.round_number, tm.match_number;
```

---

## 2. Build a bracket from a fixed draw (main recipe)

Fill in the **EDIT** block and run. It:

1. checks the module and the draw (bracket size is a power of two, no name twice);
2. **either** deletes all players and adds the names from the draw (name only,
   no CMS ID, phone, email or account link), **or** keeps the players already in the app
   and finds each name (spaces, dots and case are ignored; a part-name is accepted
   if it matches exactly one player);
3. deletes the old bracket and builds the new one with the app's own engine,
   so every "winner goes to" link is right;
4. puts the players into round 1 exactly as listed and moves bye players on to round 2;
5. keeps any "best of" or rules already set on rounds, labels round 1, and sets
   the module to `in_progress`.

Round-1 list: one row per match, **top to bottom**, `[player A, player B]`.
Use `null` for a bye: `['Ali Khan', null]`. The number of rows must be 1, 2, 4, 8, 16
or 32 (= half the bracket size).

```sql
do $$
declare
  -- ▼▼▼ EDIT ▼▼▼
  v_module   uuid    := '<MODULE_ID>';
  v_replace  boolean := true;     -- true = delete all players, add the names below (name only)
                                  -- false = use the players already in the app
  v_third    boolean := false;    -- 3rd-place match?
  v_label    text    := 'M';      -- round-1 labels: 'M' → M1, M2…; null = keep R1-1…
  v_pairs    text[]  := array[
    ['Player One',   'Player Two'],
    ['Player Three', 'Player Four'],
    ['Player Five',  null],                -- bye
    ['Player Six',   'Player Seven']
  ];
  -- ▲▲▲ ─── ▲▲▲

  v_mod     public.tournament_modules;
  v_rows    int := array_length(v_pairs, 1);
  v_n       int;
  v_names   text[] := '{}';
  v_ids     uuid[] := '{}';
  v_id      uuid;
  v_cnt     int;
  v_missing text := '';
  v_rounds  jsonb;
  v_name    text;
  v_m       record;
  i int; s int;
begin
  -- checks
  select * into v_mod from public.tournament_modules where id = v_module for update;
  if not found then raise exception 'Module % not found', v_module; end if;
  if v_mod.format <> 'single_elimination' then
    raise exception 'Module format is %, this recipe is for single_elimination', v_mod.format;
  end if;
  if v_mod.participant_type = 'team' then
    raise exception 'Team module: add teams in the app, this recipe adds individual players';
  end if;
  if v_rows is null or v_rows < 1 or (v_rows & (v_rows - 1)) <> 0 then
    raise exception 'Round-1 list has % rows; it must be 1, 2, 4, 8, 16 or 32', v_rows;
  end if;
  for i in 1..v_rows loop
    if v_pairs[i][1] is null and v_pairs[i][2] is null then
      raise exception 'Row % is empty (two byes)', i;
    end if;
    for s in 1..2 loop
      if v_pairs[i][s] is not null then
        v_names := v_names || btrim(v_pairs[i][s]);
      end if;
    end loop;
  end loop;
  v_n := array_length(v_names, 1);
  if v_n <= v_rows then   -- the engine sizes the bracket from the player count
    raise exception '% players fit a bracket with fewer rows than %; remove bye rows',
      v_n, v_rows;
  end if;
  if (select count(distinct lower(x)) from unnest(v_names) x) <> v_n then
    raise exception 'A name appears twice in the draw';
  end if;

  -- remember round settings
  select jsonb_object_agg(round_number::text,
           jsonb_build_object('best_of', best_of, 'rules_text', rules_text))
    into v_rounds
    from public.tournament_rounds
   where module_id = v_module and stage_number = 1
     and bracket_side = 'main' and not is_third_place;

  -- wipe the old bracket
  update public.tournament_modules
     set champion_entry_id = null, runner_up_entry_id = null, third_place_entry_id = null,
         current_stage = 1, third_place_match = v_third, bracket_generated_at = null
   where id = v_module;
  delete from public.tournament_groups where module_id = v_module;
  delete from public.tournament_rounds where module_id = v_module;

  -- players
  if v_replace then
    delete from public.tournament_entries where module_id = v_module;
    for i in 1..v_n loop
      insert into public.tournament_entries (module_id, tournament_id, name, seed, status)
      values (v_module, v_mod.tournament_id, v_names[i], i, 'active')
      returning id into v_id;
      v_ids := v_ids || v_id;
    end loop;
  else
    for i in 1..v_n loop
      v_name := v_names[i];
      select count(*), (array_agg(id))[1] into v_cnt, v_id
        from public.tournament_entries
       where module_id = v_module and status = 'active'
         and lower(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'))
           = lower(regexp_replace(v_name, '[^a-zA-Z0-9]', '', 'g'));
      if v_cnt = 0 then
        select count(*), (array_agg(id))[1] into v_cnt, v_id
          from public.tournament_entries
         where module_id = v_module and status = 'active'
           and (  position(lower(regexp_replace(v_name, '[^a-zA-Z0-9]', '', 'g'))
                           in lower(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'))) > 0
               or position(lower(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'))
                           in lower(regexp_replace(v_name, '[^a-zA-Z0-9]', '', 'g'))) > 0);
      end if;
      if v_cnt <> 1 then
        v_missing := v_missing || format('"%s" (%s found); ', v_name, v_cnt);
      else
        v_ids := v_ids || v_id;
      end if;
    end loop;
    if v_missing <> '' then
      raise exception 'Not matched: %  ||  App players not in the draw: %', v_missing,
        (select string_agg('"' || name || '"', ', ' order by name)
           from public.tournament_entries
          where module_id = v_module and status = 'active' and not (id = any (v_ids)));
    end if;
    if (select count(distinct x) from unnest(v_ids) x) <> v_n then
      raise exception 'Two draw names matched the same app player';
    end if;
    if (select count(*) from public.tournament_entries
         where module_id = v_module and status = 'active') <> v_n then
      raise exception 'The app has more active players than the draw. Withdraw the extras first (section 5)';
    end if;
    update public.tournament_entries set eliminated_round = null, eliminated_side = null,
           final_rank = null, seed = null
     where module_id = v_module;
    update public.tournament_entries e set seed = array_position(v_ids, e.id)
     where e.id = any (v_ids);
  end if;

  -- empty structure from the engine (correct links, round names, codes)
  perform public._build_single_elim(v_module, 1, v_ids, v_third);
  update public.tournament_matches
     set entry_a_id = null, entry_b_id = null, winner_entry_id = null, status = 'pending',
         completed_at = null, recorded_by = null, score_a = null, score_b = null,
         is_draw = false, auto_bye = false
   where module_id = v_module;
  update public.tournament_entries
     set eliminated_round = null, eliminated_side = null, final_rank = null
   where module_id = v_module;

  -- place round 1 exactly as listed (v_names/v_ids are in list order)
  v_cnt := 0;
  for i in 1..v_rows loop
    update public.tournament_matches set
      entry_a_id = case when v_pairs[i][1] is not null then v_ids[v_cnt + 1] end,
      entry_b_id = case when v_pairs[i][2] is not null
                        then v_ids[v_cnt + case when v_pairs[i][1] is not null then 2 else 1 end] end
    where module_id = v_module and bracket_side = 'main' and not is_third_place
      and round_number = 1 and match_number = i;
    v_cnt := v_cnt + (v_pairs[i][1] is not null)::int + (v_pairs[i][2] is not null)::int;
  end loop;

  -- byes: mark and move the player on to round 2
  for v_m in
    select id, coalesce(entry_a_id, entry_b_id) as w from public.tournament_matches
     where module_id = v_module and bracket_side = 'main' and not is_third_place
       and round_number = 1 and ((entry_a_id is null) <> (entry_b_id is null))
     order by match_number
  loop
    update public.tournament_matches
       set status = 'bye', winner_entry_id = v_m.w, completed_at = now()
     where id = v_m.id;
    perform public._advance_tournament_match(v_m.id);
  end loop;

  -- restore round settings, labels, status
  if v_rounds is not null then
    update public.tournament_rounds r
       set best_of    = coalesce((v_rounds -> r.round_number::text ->> 'best_of')::int, r.best_of),
           rules_text = coalesce(v_rounds -> r.round_number::text ->> 'rules_text', r.rules_text)
     where r.module_id = v_module;
  end if;
  if v_label is not null then
    update public.tournament_matches set code = v_label || match_number
     where module_id = v_module and bracket_side = 'main' and not is_third_place
       and round_number = 1;
  end if;
  update public.tournament_modules
     set bracket_generated_at = now(), status = 'in_progress'
   where id = v_module;

  raise notice 'Done: % players, % matches', v_n,
    (select count(*) from public.tournament_matches where module_id = v_module);
end $$;
```

Then run the bracket query from section 1 and compare it with the poster.

**If it fails:**
- `Not matched: "X" (0 found)`: the app spells the name differently. The message
  lists the app players nobody matched. Copy the app's spelling into the draw and run it again.
- `"X" (2 found)`: the short name fits two players. Write the full name.
- `… fit a bracket with fewer rows …`: you have too many bye rows. A 9-player draw is a
  16-bracket with 8 rows, not 16.
- `Module format is …`: change the module to knockout in the app first, or use **Generate**.

---

## 3. Set match times

### 3a. From a poster (exact times per match)

`(round, match, 'HH:MI')`. Rounds count from 1 (round 1 = the first round in the
bracket, e.g. Round of 16). Leave byes out.

```sql
do $$
declare
  v_module uuid := '<MODULE_ID>';
  v_day    date := '2026-12-09';        -- match day (PKT)
begin
  update public.tournament_matches tm
     set scheduled_at = (v_day + sch.t::time) at time zone 'Asia/Karachi',
         status = case when tm.status in ('pending','scheduled') then
                    case when tm.entry_a_id is not null and tm.entry_b_id is not null
                         then 'scheduled' else 'pending' end
                  else tm.status end
    from (values
      (1,1,'11:40'),(1,2,'11:53'),(1,3,'12:06'),(1,4,'12:19'),
      (2,1,'12:32'),(2,2,'12:45'),
      (3,1,'12:58')
    ) as sch(rnd, num, t)
   where tm.module_id = v_module and tm.bracket_side = 'main' and not tm.is_third_place
     and tm.round_number = sch.rnd and tm.match_number = sch.num;

  update public.tournament_rounds r
     set scheduled_start = (select min(scheduled_at) from public.tournament_matches m
                             where m.round_id = r.id)
   where r.module_id = v_module;
end $$;
```

### 3b. Back to back (start time + minutes per match)

Gives every real match a slot in bracket order: all of round 1, then round 2, and so on.
Byes are skipped. A 3rd-place match goes just before the final.

```sql
do $$
declare
  v_module  uuid      := '<MODULE_ID>';
  v_start   timestamp := '2026-12-09 11:40';   -- first match, PKT
  v_minutes int       := 13;                   -- per match
begin
  with ordered as (
    select id, row_number() over (
             order by round_number, is_third_place desc, match_number) - 1 as slot
      from public.tournament_matches
     where module_id = v_module and bracket_side = 'main' and status <> 'bye'
  )
  update public.tournament_matches tm
     set scheduled_at = (v_start + o.slot * make_interval(mins => v_minutes))
                          at time zone 'Asia/Karachi',
         status = case when tm.status in ('pending','scheduled') then
                    case when tm.entry_a_id is not null and tm.entry_b_id is not null
                         then 'scheduled' else 'pending' end
                  else tm.status end
    from ordered o
   where tm.id = o.id;

  update public.tournament_rounds r
     set scheduled_start = (select min(scheduled_at) from public.tournament_matches m
                             where m.round_id = r.id)
   where r.module_id = v_module;
end $$;
```

### 3c. Move the whole module to another day (times unchanged)

```sql
-- example: 10 Dec → 9 Dec. Use '+ interval' to move later.
update public.tournament_matches
   set scheduled_at = scheduled_at - interval '1 day'
 where module_id = '<MODULE_ID>'
   and (scheduled_at at time zone 'Asia/Karachi')::date = date '2026-12-10';

update public.tournament_rounds
   set scheduled_start = scheduled_start - interval '1 day'
 where module_id = '<MODULE_ID>'
   and (scheduled_start at time zone 'Asia/Karachi')::date = date '2026-12-10';
```

The `where … = date` line makes it safe to run twice.

### 3d. Clear all times

```sql
update public.tournament_matches
   set scheduled_at = null,
       status = case when status = 'scheduled' then 'pending' else status end
 where module_id = '<MODULE_ID>';
update public.tournament_rounds set scheduled_start = null where module_id = '<MODULE_ID>';
```

---

## 4. Small fixes to a draw that's already built

### 4a. Swap two players (before either has played)

Works for any two round-1 slots, e.g. to make two players meet in round 1.
Swapping a bye player is not supported here: rebuild with section 2 instead.

```sql
do $$
declare
  v_module uuid := '<MODULE_ID>';
  v_p1 uuid; v_p2 uuid; v_s1 int; v_s2 int;
begin
  select id, seed into strict v_p1, v_s1 from public.tournament_entries
   where module_id = v_module and status = 'active' and name ilike 'Mahnoor Taimoor';   -- ← player 1
  select id, seed into strict v_p2, v_s2 from public.tournament_entries
   where module_id = v_module and status = 'active' and name ilike 'Hanzalah Farhan';   -- ← player 2

  if exists (select 1 from public.tournament_matches
              where module_id = v_module and v_p1 in (entry_a_id, entry_b_id, winner_entry_id)
                    and status not in ('pending','scheduled')
             union all
             select 1 from public.tournament_matches
              where module_id = v_module and v_p2 in (entry_a_id, entry_b_id, winner_entry_id)
                    and status not in ('pending','scheduled')) then
    raise exception 'One of them already has a result or a bye; rebuild instead';
  end if;

  -- swap them in every match they appear in (works even if they meet each other)
  update public.tournament_matches set
    entry_a_id = case entry_a_id when v_p1 then v_p2 when v_p2 then v_p1 else entry_a_id end,
    entry_b_id = case entry_b_id when v_p1 then v_p2 when v_p2 then v_p1 else entry_b_id end
  where module_id = v_module and (entry_a_id in (v_p1, v_p2) or entry_b_id in (v_p1, v_p2));

  update public.tournament_entries set seed = v_s2 where id = v_p1;
  update public.tournament_entries set seed = v_s1 where id = v_p2;
end $$;
```

### 4b. Rename a player

```sql
update public.tournament_entries set name = 'Correct Name'
 where module_id = '<MODULE_ID>' and name = 'Wrong Name';
```

### 4c. Replace a player who dropped out (before they played)

Renaming is the easiest way: the slot stays and the new name shows everywhere.
Use 4b. If the old player was linked to an account, also clear the link:

```sql
update public.tournament_entries
   set name = 'New Player', profile_id = null, field_values = '{}'::jsonb
 where module_id = '<MODULE_ID>' and name = 'Old Player';
```

If they drop out **during** the event, enter a walkover in the app (match → Walkover).

### 4d. Rename a match label

```sql
update public.tournament_matches set code = 'M9'     -- ≤ 12 characters
 where module_id = '<MODULE_ID>' and round_number = 1 and match_number = 9
   and bracket_side = 'main' and not is_third_place;
```

### 4e. Best-of for a round

```sql
update public.tournament_rounds set best_of = 3      -- 1, 3, 5 or 7
 where module_id = '<MODULE_ID>' and round_number = 4 and not is_third_place;
```

---

## 5. Players without rebuilding the bracket

```sql
-- add one (name only); the bracket does NOT pick them up, rebuild with section 2 (v_replace = false)
insert into public.tournament_entries (module_id, tournament_id, name, status)
select id, tournament_id, 'New Player', 'active'
from public.tournament_modules where id = '<MODULE_ID>';

-- withdraw one (stays in history, leaves the active list)
update public.tournament_entries set status = 'withdrawn'
 where module_id = '<MODULE_ID>' and name = 'Player Name';
```

---

## 6. Start over

### 6a. Back to "seeding" with no bracket (players kept)

This does the same as **Reset** in the app, after which **Generate** works again.

```sql
do $$
declare v_module uuid := '<MODULE_ID>';
begin
  delete from public.tournament_groups where module_id = v_module;
  delete from public.tournament_rounds where module_id = v_module;   -- deletes matches + results
  update public.tournament_entries
     set eliminated_round = null, eliminated_side = null, final_rank = null
   where module_id = v_module;
  update public.tournament_modules
     set bracket_generated_at = null, current_stage = 1, status = 'seeding',
         champion_entry_id = null, runner_up_entry_id = null, third_place_entry_id = null
   where id = v_module;
end $$;
```

### 6b. Undo one result

Use the app (match → **Reset**). It refuses when a later match already has a result,
which keeps the bracket consistent. Don't edit `winner_entry_id` by hand.

---

## 7. Checklist for a new tournament

1. The tournament and module exist and the module is a knockout ([owner-sql.md](owner-sql.md) or the app).
2. Section 1: get the module id and check the player count and names.
3. Section 2: build the draw (`v_replace = true` if you only have a poster).
4. Section 3: set the times (3a from a poster, 3b back to back).
5. Section 1 bracket query: compare with the poster.
6. Open the module in the app (pull to refresh) and check the bracket and **Today** view.
7. Results are entered in the app during the event (match → Enter result / Walkover).
