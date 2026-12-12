-- Per-tournament welcome screen. See docs/live-match/PLAN-welcome-screen.md.
alter table public.tournaments add column live_welcome jsonb not null default '{}'::jsonb;

create function public._live_welcome_clean(p_welcome jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  k text;
  v jsonb;
  guest jsonb;
  guests jsonb := '[]'::jsonb;
  value_text text;
  max_chars int;
  cleaned jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_welcome) is distinct from 'object' then
    raise exception 'FIELD_INVALID:live_welcome';
  end if;

  for k, v in select * from jsonb_each(p_welcome) loop
    value_text := v #>> '{}';
    max_chars := case k when 'kicker' then 40 when 'title' then 80
                       when 'subtitle' then 120 when 'guests_label' then 40 end;
    if max_chars is not null then
      if jsonb_typeof(v) not in ('string', 'null') or char_length(value_text) > max_chars then
        raise exception 'FIELD_INVALID:%', k;
      end if;
      v := coalesce(to_jsonb(nullif(btrim(value_text), '')), 'null'::jsonb);
    elsif k in ('logo_url', 'image_url') then
      if jsonb_typeof(v) <> 'null' and
         (jsonb_typeof(v) <> 'string' or value_text not like 'https://res.cloudinary.com/_%') then
        raise exception 'FIELD_INVALID:%', k;
      end if;
    elsif k = 'guests' then
      if jsonb_typeof(v) <> 'array' then raise exception 'FIELD_INVALID:guests'; end if;
      if jsonb_array_length(v) > 6 then raise exception 'FIELD_INVALID:guests'; end if;
      for guest in select value from jsonb_array_elements(v) loop
        if jsonb_typeof(guest) <> 'object' then raise exception 'FIELD_INVALID:guests'; end if;
        if guest - 'name' - 'role' <> '{}'::jsonb
           or jsonb_typeof(guest -> 'name') is distinct from 'string'
           or btrim(guest ->> 'name') = '' or char_length(guest ->> 'name') > 60
           or coalesce(jsonb_typeof(guest -> 'role'), 'null') not in ('string', 'null')
           or char_length(guest ->> 'role') > 80 then
          raise exception 'FIELD_INVALID:guests';
        end if;
        guests := guests || jsonb_build_array(jsonb_build_object(
          'name', btrim(guest ->> 'name'), 'role', nullif(btrim(guest ->> 'role'), '')));
      end loop;
      v := guests;
    elsif not (
      (k = 'enabled' and jsonb_typeof(v) = 'boolean')
      or (k = 'mode' and v in ('"template"', '"image"'))
      or (k = 'background' and v in ('"night"', '"court"', '"sunrise"', '"light"', '"cover"'))
      or (k = 'image_fit' and v in ('"contain"', '"cover"'))
    ) then
      raise exception 'FIELD_INVALID:%', k;
    end if;
    cleaned := cleaned || jsonb_build_object(k, v);
  end loop;
  return cleaned;
end;
$$;

create function public._can_toggle_tournament_welcome(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    public.is_tournament_admin(p_tournament) or exists (
      select 1 from public.tournament_modules m
      where m.tournament_id = p_tournament and public.can_score_module(m.id)
    )
  );
$$;

-- Empty text follows the tournament, including subsequent edits to its name, dates or cover.
create function public._live_welcome_defaults(t public.tournaments)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'kicker', 'Welcome to',
    'title', t.name,
    'subtitle', concat_ws(' · ',
      nullif(concat_ws(' – ',
        to_char(coalesce(t.starts_at, t.ends_at) at time zone 'UTC', 'FMDD Mon YYYY'),
        case when (t.ends_at at time zone 'UTC')::date <> (t.starts_at at time zone 'UTC')::date
             then to_char(t.ends_at at time zone 'UTC', 'FMDD Mon YYYY') end), ''),
      nullif(btrim(t.location), '')),
    'guests_label', 'Chief guests',
    'cover_url', t.image_url
  );
$$;

create function public._live_welcome_public(t public.tournaments)
returns jsonb
language sql
stable
set search_path = public
as $$
  select case when t.live_welcome -> 'enabled' = 'true'::jsonb
    and not exists (select 1 from public.organizations o where o.id = t.organization_id and o.status = 'suspended') then
    public._live_welcome_defaults(t) || jsonb_strip_nulls(t.live_welcome) || jsonb_build_object(
      'mode', case when t.live_welcome ->> 'mode' = 'image' and t.live_welcome ->> 'image_url' is not null
                   then 'image' else 'template' end,
      'background', coalesce(t.live_welcome ->> 'background', 'night'),
      'image_fit', coalesce(t.live_welcome ->> 'image_fit', 'contain'),
      'guests', coalesce(t.live_welcome -> 'guests', '[]'::jsonb))
  end;
$$;

create function public.set_tournament_live_welcome(p_tournament uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_patch jsonb;
  v_welcome jsonb;
begin
  if auth.uid() is null or not public.is_tournament_admin(p_tournament) then
    raise exception 'NOT_ALLOWED';
  end if;
  perform public._tournament_assert_writable(p_tournament);
  v_patch := public._live_welcome_clean(p_patch);
  update public.tournaments set live_welcome = live_welcome || v_patch
  where id = p_tournament returning live_welcome into v_welcome;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  return v_welcome;
end;
$$;

create function public.set_tournament_welcome_enabled(p_tournament uuid, p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._can_toggle_tournament_welcome(p_tournament) then
    raise exception 'NOT_ALLOWED';
  end if;
  perform public._tournament_assert_writable(p_tournament);
  if p_enabled is null then raise exception 'FIELD_INVALID:enabled'; end if;
  update public.tournaments set live_welcome = jsonb_set(live_welcome, '{enabled}', to_jsonb(p_enabled))
  where id = p_tournament;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  return p_enabled;
end;
$$;

revoke all on function public._live_welcome_clean(jsonb),
  public._can_toggle_tournament_welcome(uuid), public._live_welcome_defaults(public.tournaments),
  public._live_welcome_public(public.tournaments) from public, anon, authenticated;
revoke all on function public.set_tournament_live_welcome(uuid, jsonb),
  public.set_tournament_welcome_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_tournament_live_welcome(uuid, jsonb),
  public.set_tournament_welcome_enabled(uuid, boolean) to authenticated;

create or replace function public.get_tournament_live_settings(p_tournament uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.tournaments;
  v_base text;
begin
  if not public._can_toggle_tournament_welcome(p_tournament) then
    raise exception 'NOT_ALLOWED';
  end if;
  if not public.is_tournament_admin(p_tournament) then
    select * into strict v_t from public.tournaments where id = p_tournament;
    return jsonb_build_object(
      'live_welcome', jsonb_build_object('enabled', coalesce(v_t.live_welcome -> 'enabled', 'false'::jsonb)),
      'can_toggle_welcome', true, 'can_edit_welcome', false);
  end if;
  perform public._ensure_live_code(p_tournament);
  select * into v_t from public.tournaments where id = p_tournament;
  select rc.value #>> '{}' into v_base from public.remote_config rc where rc.key = 'live_projector_base_url';
  return jsonb_build_object(
    'live_public', v_t.live_public,
    'live_code', v_t.live_code,
    'live_display', public._live_display_resolved(v_t.live_display)
      || case when public._org_brand_locked(v_t.organization_id)
              then '{"show_app_promo": true}'::jsonb else '{}'::jsonb end,
    'promo_locked', public._org_brand_locked(v_t.organization_id),
    'base_url', coalesce(v_base, 'https://sportron-live-sigma.vercel.app'),
    'live_welcome', v_t.live_welcome,
    'welcome_defaults', public._live_welcome_defaults(v_t),
    'can_toggle_welcome', true, 'can_edit_welcome', true
  );
end;
$$;

create or replace function public.get_live_board(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_t public.tournaments;
begin
  select * into v_t from public.tournaments where lower(live_code) = lower(btrim(coalesce(p_code, '')));
  if not found or v_t.status <> 'published' or not v_t.live_public or v_t.hidden_at is not null then
    return jsonb_build_object('active', false, 'server_now', now(), 'welcome', null);
  end if;
  return public._live_board(v_t.id, true) || jsonb_build_object('welcome', public._live_welcome_public(v_t));
end;
$$;

create or replace function public.get_screen_board(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.organization_screens;
  o public.organizations;
  t public.tournaments;
  v_board jsonb;
  v_next jsonb;
  v_base jsonb;
  v_showable boolean;
begin
  select * into s from public.organization_screens
   where lower(code) = lower(btrim(coalesce(p_code, ''))) and archived_at is null;
  if not found then
    return jsonb_build_object('found', false, 'waiting', true, 'server_now', now(), 'welcome', null);
  end if;
  select * into o from public.organizations where id = s.organization_id;
  select * into t from public.tournaments where id = s.tournament_id;

  v_base := jsonb_build_object(
    'found', true,
    'screen', jsonb_build_object('name', s.name, 'venue', s.venue, 'courts', to_jsonb(s.courts), 'layout', s.layout),
    'org', jsonb_build_object('name', o.name, 'short_name', o.short_name),
    'server_now', now(), 'welcome', null);

  -- the tournament must still belong to this organization and be publicly viewable
  v_showable := o.status = 'active' and t.id is not null and t.organization_id = o.id
                and t.status = 'published' and t.live_public and t.hidden_at is null;
  if not v_showable then
    return v_base || jsonb_build_object('waiting', true, 'live_code', null, 'board', null);
  end if;

  v_board := public._live_board(t.id, true);
  if s.courts is not null then
    v_board := v_board || jsonb_build_object(
      'live', public._screen_court_filter(v_board -> 'live', s.courts, false),
      'recent', public._screen_court_filter(v_board -> 'recent', s.courts, false),
      'up_next', public._screen_court_filter(v_board -> 'up_next', s.courts, true));
    v_board := jsonb_set(v_board, '{display,courts}', to_jsonb(s.courts));
  end if;
  if s.layout is not null then
    v_board := jsonb_set(v_board, '{display,layout}', to_jsonb(s.layout));
  end if;

  -- not started yet and nothing in play: a waiting page that announces it
  if t.starts_at > now() and jsonb_array_length(coalesce(v_board -> 'live', '[]'::jsonb)) = 0 then
    v_next := jsonb_build_object('name', t.name, 'starts_at', t.starts_at);
  end if;
  return v_base || jsonb_build_object(
    'waiting', v_next is not null, 'next', v_next, 'live_code', t.live_code, 'board', v_board,
    'welcome', public._live_welcome_public(t));
end;
$$;

-- Reuse the config broadcast so both link types refetch, including metadata used as defaults.
create trigger trg_live_welcome_config_broadcast
  after update of live_welcome, name, starts_at, ends_at, location, image_url on public.tournaments
  for each row
  when (old.live_welcome is distinct from new.live_welcome
        or (new.live_welcome -> 'enabled' = 'true'::jsonb
            and (old.name, old.starts_at, old.ends_at, old.location, old.image_url)
              is distinct from (new.name, new.starts_at, new.ends_at, new.location, new.image_url)))
  execute function public._live_tournament_config_broadcast();

-- A scorer can operate the welcome even before fixtures exist or after the last match.
create or replace function public.get_my_scoring_matches()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rows jsonb;
  v_welcome_tournaments jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_ALLOWED';
  end if;
  begin
    perform public._usage_track('to_score', null);
  exception when undefined_function then
    null;
  end;

  with mine as (
    select s.module_id, 'scorer'::text as role, 2 as rank
      from public.tournament_module_scorers s where s.profile_id = v_uid
    union all
    select a.module_id, 'manager', 1
      from public.tournament_module_admins a where a.profile_id = v_uid
    union all
    select m.id, 'manager', 1
      from public.tournament_admins ta
      join public.tournament_modules m on m.tournament_id = ta.tournament_id
     where ta.profile_id = v_uid
  ), roles as (
    select distinct on (module_id) module_id, role from mine order by module_id, rank
  ), open_matches as (
    select
      tm.id as match_id, m.id as module_id, t.id as tournament_id,
      t.name as tournament_name, m.name as module_name, m.sport, m.custom_sport_name,
      r.name as round_name,
      ea.name as a_name, eb.name as b_name,
      tm.scheduled_at, coalesce(tm.venue, m.venue) as venue, tm.court, tm.match_number,
      case when ls.state in ('live', 'break') then ls.state end as live_state,
      case when ls.state in ('live', 'break') then ls.updated_at end as live_updated_at,
      case when ls.state in ('live', 'break') then sp.username end as scorer_name,
      coalesce(ls.state in ('live', 'break') and ls.scorer_id = v_uid, false) as mine,
      roles.role as my_role
    from roles
    join public.tournament_modules m on m.id = roles.module_id
    join public.tournaments t on t.id = m.tournament_id
    join public.tournament_matches tm on tm.module_id = m.id
    join public.tournament_rounds r on r.id = tm.round_id
    join public.tournament_entries ea on ea.id = tm.entry_a_id
    join public.tournament_entries eb on eb.id = tm.entry_b_id
    left join public.tournament_live_scores ls on ls.match_id = tm.id
    left join public.public_profiles sp on sp.id = ls.scorer_id
    where t.status = 'published'
      and m.status = 'in_progress'
      and tm.status not in ('completed', 'walkover', 'bye', 'cancelled')
      and not (tm.bracket_side is not distinct from 'group' and m.current_stage = 2)
    order by (ls.state in ('live', 'break')) desc nulls last,
             coalesce(ls.scorer_id = v_uid, false) desc,
             tm.scheduled_at asc nulls last,
             t.name, m.sort_order, tm.match_number
    limit 100
  ), welcome_tournaments as (
    select t.id, t.name, coalesce((t.live_welcome ->> 'enabled')::boolean, false) as enabled
    from public.tournaments t
    where t.status = 'published' and t.hidden_at is null
      and t.id in (
        select m.tournament_id from roles join public.tournament_modules m on m.id = roles.module_id
        union all
        select ta.tournament_id from public.tournament_admins ta where ta.profile_id = v_uid
        union all
        select ot.id from public.organization_members om
        join public.tournaments ot on ot.organization_id = om.organization_id
        where om.profile_id = v_uid and om.role = 'admin' and om.removed_at is null
          and public._org_role(om.organization_id, v_uid) = 'admin'
      )
  )
  select coalesce(jsonb_agg(to_jsonb(o) - 'match_number'
           order by (o.live_state is not null) desc, o.mine desc, o.scheduled_at asc nulls last,
                    o.tournament_name, o.module_name, o.match_number), '[]'::jsonb),
    (select coalesce(jsonb_agg(to_jsonb(w) order by w.name, w.id), '[]'::jsonb) from welcome_tournaments w)
    into v_rows, v_welcome_tournaments
  from open_matches o;

  return jsonb_build_object('matches', v_rows, 'welcome_tournaments', v_welcome_tournaments, 'server_now', now());
end;
$$;
