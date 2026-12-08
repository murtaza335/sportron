-- 147_live_pro_scoreboards.sql
-- Professional scoreboards: organiser-controlled look, short names, rules + player lists on the live boards.
-- Plan: docs/live-match/PLAN-pro-scoreboards.md
--
-- BACKWARD COMPATIBILITY (AGENTS.md): ADDITIVE ONLY.
--  * tournament_entries.short_name is a new nullable column, written only by the new set_entry_short_name().
--  * live_display gains one optional key, "board". Installed builds never send it; their patches still merge.
--  * Board JSON only GROWS (rules, a.short, a.players, pro_boards, board_style). No function signature changes.
--  * Scoreboards are behind the new feature flag pro_scoreboards (OFF).
--  * No new anon-callable function. get_live_board / get_screen_board stay the only ones.
--
-- Privacy: player lists carry the public member name and shirt number only. On the projector basketball rosters are
-- omitted SERVER-SIDE unless the organiser switched "players" on; racket doubles pairs (whose names are already the
-- entry name) are included unless switched off.

insert into public.feature_flags (key, enabled, description) values
  ('pro_scoreboards', false, 'Professional scoreboards for volleyball, basketball, badminton and table tennis')
on conflict (key) do nothing;

-- ── Short names ─────────────────────────────────────────────────────────────────────────────────────
alter table public.tournament_entries add column if not exists short_name text;

-- Validated on change only (never a CHECK: it would be evaluated on every update of the row).
create or replace function public._entry_short_name_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.short_name is distinct from old.short_name then
    new.short_name := nullif(btrim(regexp_replace(coalesce(new.short_name, ''), '\s+', ' ', 'g')), '');
    if char_length(new.short_name) > 14 then
      raise exception 'FIELD_INVALID:short_name';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public._entry_short_name_guard() from public, anon, authenticated;

drop trigger if exists trg_entry_short_name on public.tournament_entries;
create trigger trg_entry_short_name before insert or update on public.tournament_entries
  for each row execute function public._entry_short_name_guard();

create or replace function public.set_entry_short_name(p_entry uuid, p_short text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_module uuid;
  v_tournament uuid;
  v_out text;
begin
  select e.module_id into v_module from public.tournament_entries e where e.id = p_entry;
  if not found or auth.uid() is null or not public.is_module_admin(v_module) then
    raise exception 'NOT_ALLOWED';
  end if;
  select m.tournament_id into v_tournament from public.tournament_modules m where m.id = v_module;
  perform public._tournament_assert_writable(v_tournament);
  update public.tournament_entries set short_name = p_short where id = p_entry returning short_name into v_out;
  return v_out;
end;
$$;
revoke all on function public.set_entry_short_name(uuid, text) from public, anon;
grant execute on function public.set_entry_short_name(uuid, text) to authenticated;

create or replace function public.get_module_short_names(p_module uuid)
returns table (entry_id uuid, short_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if auth.uid() is null or not public.can_view_module(p_module) then
    raise exception 'NOT_ALLOWED';
  end if;
  return query
  select e.id, e.short_name from public.tournament_entries e
  where e.module_id = p_module and e.short_name is not null;
end;
$$;
revoke all on function public.get_module_short_names(uuid) from public, anon;
grant execute on function public.get_module_short_names(uuid) to authenticated;

-- ── Scoreboard look (live_display.board) ────────────────────────────────────────────────────────────
-- Same ranges and names as src/lib/live/scoreboard/style.ts.
create or replace function public._live_board_style_clean(p_style jsonb, p_allow_modules boolean)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_swatches constant text[] := array['red','blue','orange','green','yellow','white','purple','teal'];
  v_parts constant text[] := array['serve','timeouts','fouls','sets','shot_clock','possession','clock','countdown','players'];
  v_key text;
  v_val jsonb;
  v_k2 text;
  v_v2 jsonb;
  v_modules jsonb;
  v_out jsonb := '{}'::jsonb;
begin
  if p_style is null or jsonb_typeof(p_style) <> 'object' or octet_length(p_style::text) > 12288 then
    raise exception 'FIELD_INVALID:board';
  end if;
  for v_key, v_val in select * from jsonb_each(p_style) loop
    if v_key = 'theme' then
      if jsonb_typeof(v_val) <> 'string' or (v_val #>> '{}') not in ('led','modern','light') then
        raise exception 'FIELD_INVALID:board';
      end if;
    elsif v_key in ('name_scale','score_scale','clock_scale') then
      if jsonb_typeof(v_val) <> 'number'
         or (v_val #>> '{}')::numeric not between 70 and (case when v_key = 'name_scale' then 160 else 140 end)
         or (v_val #>> '{}')::numeric <> trunc((v_val #>> '{}')::numeric) then
        raise exception 'FIELD_INVALID:board';
      end if;
    elsif v_key = 'name_style' then
      if jsonb_typeof(v_val) <> 'string' or (v_val #>> '{}') not in ('full','short') then
        raise exception 'FIELD_INVALID:board';
      end if;
    elsif v_key = 'uppercase' then
      if jsonb_typeof(v_val) <> 'boolean' then raise exception 'FIELD_INVALID:board'; end if;
    elsif v_key = 'colors' then
      if jsonb_typeof(v_val) <> 'object' then raise exception 'FIELD_INVALID:board'; end if;
      for v_k2, v_v2 in select * from jsonb_each(v_val) loop
        if v_k2 not in ('a','b')
           or not (jsonb_typeof(v_v2) = 'null' or (jsonb_typeof(v_v2) = 'string' and (v_v2 #>> '{}') = any (v_swatches))) then
          raise exception 'FIELD_INVALID:board';
        end if;
      end loop;
    elsif v_key = 'show' then
      if jsonb_typeof(v_val) <> 'object' then raise exception 'FIELD_INVALID:board'; end if;
      for v_k2, v_v2 in select * from jsonb_each(v_val) loop
        if not (v_k2 = any (v_parts)) or jsonb_typeof(v_v2) <> 'boolean' then
          raise exception 'FIELD_INVALID:board';
        end if;
      end loop;
    elsif v_key = 'modules' and p_allow_modules then
      if jsonb_typeof(v_val) <> 'object' or (select count(*) from jsonb_object_keys(v_val)) > 30 then
        raise exception 'FIELD_INVALID:board';
      end if;
      v_modules := '{}'::jsonb;
      for v_k2, v_v2 in select * from jsonb_each(v_val) loop
        if v_k2 !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'FIELD_INVALID:board';
        end if;
        v_modules := v_modules || jsonb_build_object(v_k2, public._live_board_style_clean(v_v2, false));
      end loop;
      v_val := v_modules;
    else
      raise exception 'FIELD_INVALID:board';
    end if;
    v_out := v_out || jsonb_build_object(v_key, v_val);
  end loop;
  return v_out;
end;
$$;
revoke all on function public._live_board_style_clean(jsonb, boolean) from public, anon, authenticated;

create or replace function public._live_display_defaults()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'show_school', false, 'show_fields', '[]'::jsonb, 'show_module', true, 'show_court', true,
    'show_up_next', true, 'show_recent', true, 'show_app_promo', true, 'title', null,
    'courts', '[]'::jsonb, 'layout', 'auto', 'max_per_page', 6, 'final_hold_seconds', 60,
    'board', '{}'::jsonb
  );
$$;
revoke all on function public._live_display_defaults() from public, anon, authenticated;

-- Teach the existing validator the new key (patched in place so its other rules stay exactly as they are).
do $do$
declare
  v_def text := pg_get_functiondef('public._live_display_clean(uuid, jsonb)'::regprocedure);
  r record;
begin
  for r in
    select * from (values
      ($a$'show_app_promo','title','courts','layout','max_per_page','final_hold_seconds'];$a$,
       $b$'show_app_promo','title','courts','layout','max_per_page','final_hold_seconds','board'];$b$),
      ($a$    if v_key in ('show_school','show_module','show_court','show_up_next','show_recent','show_app_promo') then$a$,
       $b$    if v_key = 'board' then
      v_out := v_out || jsonb_build_object('board', public._live_board_style_clean(v_val, true));
    elsif v_key in ('show_school','show_module','show_court','show_up_next','show_recent','show_app_promo') then$b$)
    ) as x(find, repl)
  loop
    if position(r.repl in v_def) > 0 then
      continue;                                            -- already patched
    end if;
    if position(r.find in v_def) = 0 then
      raise exception 'scoreboard patch: expected text not found in _live_display_clean';
    end if;
    v_def := replace(v_def, r.find, r.repl);
  end loop;
  execute v_def;
end
$do$;

-- ── What the boards carry ───────────────────────────────────────────────────────────────────────────
-- Entry as shown to viewers: now with the organiser's short name when there is one.
create or replace function public._live_side(p_entry uuid, p_tournament uuid, p_keys text[], p_with_profile boolean)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when e.id is null then null else
    jsonb_build_object('id', e.id, 'name', e.name)
    || case when e.short_name is not null then jsonb_build_object('short', e.short_name) else '{}'::jsonb end
    || case when p_with_profile then jsonb_build_object('profile_id', e.profile_id) else '{}'::jsonb end
    || jsonb_build_object('fields', coalesce((
         select jsonb_agg(jsonb_build_object('label', f.label, 'value', e.field_values ->> f.key) order by f.sort_order)
         from public.tournament_entry_fields f
         where f.tournament_id = p_tournament
           and f.key = any (coalesce(p_keys, '{}'))
           and f.is_public and f.archived_at is null
           and coalesce(e.field_values ->> f.key, '') <> ''
       ), '[]'::jsonb))
  end
  from public.tournament_entries e
  where e.id = p_entry;
$$;
revoke all on function public._live_side(uuid, uuid, text[], boolean) from public, anon, authenticated;

-- Team members for a scoreboard: public name + shirt number only, in the same order as get_module_entries.
create or replace function public._live_players(p_entry uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'name', m.name, 'number', m.squad_number, 'captain', m.is_captain)
         order by m.is_captain desc, m.squad_number asc nulls last, m.sort_order, m.created_at), '[]'::jsonb)
  from public.tournament_entry_members m
  where m.entry_id = p_entry;
$$;
revoke all on function public._live_players(uuid) from public, anon, authenticated;

create or replace function public._live_match_json(
  p_match public.tournament_matches,
  p_live public.tournament_live_scores,
  p_projector boolean,
  p_display jsonb,
  p_keys text[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mod public.tournament_modules;
  v_round text;
  v_out jsonb;
  v_show boolean;
  v_side text;
  v_entry uuid;
  v_players jsonb;
begin
  select * into v_mod from public.tournament_modules where id = p_match.module_id;
  select r.name into v_round from public.tournament_rounds r where r.id = p_match.round_id;
  v_out := jsonb_build_object(
    'match_id', p_match.id,
    'module_id', p_match.module_id,
    'sport', v_mod.sport,
    'custom_sport_name', v_mod.custom_sport_name,
    'scoring_mode', public._live_module_scoring_mode(v_mod),
    'stage_number', p_match.stage_number,
    'bracket_side', p_match.bracket_side,
    'round_number', p_match.round_number,
    'match_number', p_match.match_number,
    'round_name', v_round,
    'code', p_match.code,
    'status', p_match.status,
    'scheduled_at', p_match.scheduled_at,
    'venue', p_match.venue,
    'a', public._live_side(p_match.entry_a_id, v_mod.tournament_id, p_keys, not p_projector),
    'b', public._live_side(p_match.entry_b_id, v_mod.tournament_id, p_keys, not p_projector)
  );
  if not p_projector or coalesce((p_display ->> 'show_module')::boolean, true) then
    v_out := v_out || jsonb_build_object('module_name', v_mod.name);
  end if;
  if not p_projector or coalesce((p_display ->> 'show_court')::boolean, true) then
    v_out := v_out || jsonb_build_object('court', p_match.court);
  end if;
  if p_live.match_id is not null then
    v_out := v_out || jsonb_build_object(
      'rules', p_live.rules,
      'state', p_live.state, 'family', p_live.family, 'summary', p_live.summary,
      'snapshot', p_live.snapshot, 'seq', p_live.seq, 'updated_at', p_live.updated_at,
      'started_at', p_live.started_at, 'finished_at', p_live.finished_at);
    -- Player lists for the scoreboards that show them (only on matches that are or were live).
    if v_mod.sport in ('basketball', 'badminton', 'table_tennis') then
      -- the sport's own setting wins over the tournament's
      v_show := coalesce((p_display #>> array['board', 'modules', v_mod.id::text, 'show', 'players'])::boolean,
                         (p_display #>> array['board', 'show', 'players'])::boolean);
      foreach v_side in array array['a', 'b'] loop
        v_entry := case v_side when 'a' then p_match.entry_a_id else p_match.entry_b_id end;
        continue when jsonb_typeof(v_out -> v_side) is distinct from 'object';
        v_players := public._live_players(v_entry);
        continue when jsonb_array_length(v_players) = 0;
        if not p_projector
           or v_show
           or (v_show is null and v_mod.sport <> 'basketball' and jsonb_array_length(v_players) = 2) then
          v_out := jsonb_set(v_out, array[v_side, 'players'], v_players);
        end if;
      end loop;
    end if;
  end if;
  return v_out;
end;
$$;
revoke all on function public._live_match_json(public.tournament_matches, public.tournament_live_scores, boolean, jsonb, text[])
  from public, anon, authenticated;

create or replace function public._pro_scoreboards_on()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select f.enabled from public.feature_flags f where f.key = 'pro_scoreboards'), false);
$$;
revoke all on function public._pro_scoreboards_on() from public, anon, authenticated;

-- The board says whether the new scoreboards are on (the projector has no signed-in user to ask for flags), and the
-- single-match read says how the organiser wants it to look. Patched in place: later migrations already patched
-- _live_board (145) and renamed get_live_match to its usage-analytics inner (136).
do $do$
declare
  v_fn regprocedure;
  v_def text;
  r record;
begin
  for r in
    select * from (values
      ('public._live_board(uuid, boolean)', null,
       $a$'display', v_disp,$a$,
       $b$'pro_boards', public._pro_scoreboards_on(), 'display', v_disp,$b$),
      ('public._usage_inner_get_live_match(uuid)', 'public.get_live_match(uuid)',
       $a$'scorer_id', ls.scorer_id,$a$,
       $b$'scorer_id', ls.scorer_id, 'board_style', (select t.live_display -> 'board' from public.tournaments t where t.id = v_tid),$b$)
    ) as x(fn, fallback, find, repl)
  loop
    v_fn := coalesce(to_regprocedure(r.fn), to_regprocedure(r.fallback));
    v_def := pg_get_functiondef(v_fn);
    if position(r.repl in v_def) > 0 then
      continue;                                            -- already patched
    end if;
    if position(r.find in v_def) = 0 then
      raise exception 'scoreboard patch: expected text not found in %', v_fn;
    end if;
    execute replace(v_def, r.find, r.repl);
  end loop;
end
$do$;
