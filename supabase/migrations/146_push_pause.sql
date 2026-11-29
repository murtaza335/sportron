-- 146_push_pause.sql
-- Temporary, platform-wide pause of ALL push notifications, controlled from the admin panel (super admin).
-- ADDITIVE ONLY: no app build and no edge function change is needed.
--
-- How it works: every push starts in one of two trigger functions (035 / 051):
--   notify_fcm_push()       -> in_app_notifications rows (including streak / engagement crons, broadcasts)
--   notify_chat_fcm_push()  -> session / community chat messages
-- While paused, both return early without calling the edge function.
--
-- What is NOT affected: chat messages and Activity inbox rows are still saved.
-- Pushes skipped during a pause are dropped, never queued, so resuming does not flood anyone.
--
-- State: site_config 'push_pause' -> {"enabled": bool, "until": timestamptz | null}
-- (world-readable like every site_config row, so the admin's note goes to the audit log only).
-- A timed pause ends by itself when "until" passes; no cron job involved.
--
-- Emergency fallback (SQL editor):
--   update public.site_config set value = '{"enabled": false, "until": null}', updated_at = now()
--    where key = 'push_pause';

insert into public.site_config (key, value)
values ('push_pause', '{"enabled": false, "until": null}'::jsonb)
on conflict (key) do nothing;

-- ── 1. The check. It runs inside message / notification inserts, so it must never raise:
--       a hand-edited, unreadable value counts as "not paused".
create or replace function public._push_paused()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  select value into v from public.site_config where key = 'push_pause';
  if v is null or v ->> 'enabled' is distinct from 'true' then
    return false;
  end if;
  if v ->> 'until' is null then
    return true;
  end if;
  begin
    return (v ->> 'until')::timestamptz > now();
  exception when others then
    return false;
  end;
end $$;

-- ── 2. In-app notification pushes (035 body + the pause check)
create or replace function public.notify_fcm_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  service_key text;
  base_url text;
begin
  if public._push_paused() then
    return new;
  end if;

  select decrypted_secret into service_key
    from vault.decrypted_secrets
    where name = 'service_role_key';

  select decrypted_secret into base_url
    from vault.decrypted_secrets
    where name = 'supabase_url';

  if service_key is null or base_url is null then
    raise notice 'FCM push skipped for notification %: vault secrets service_role_key/supabase_url not configured', new.id;
    return new;
  end if;

  perform net.http_post(
    url := base_url || '/functions/v1/send-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_key
    ),
    body := jsonb_build_object('notification_id', new.id)
  );

  return new;
end;
$$;

-- ── 3. Chat pushes (051 body + the pause check)
create or replace function public.notify_chat_fcm_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  service_key text;
  base_url text;
  chat_type text;
  chat_id uuid;
begin
  if public._push_paused() then
    return new;
  end if;

  select decrypted_secret into service_key
    from vault.decrypted_secrets
    where name = 'service_role_key';

  select decrypted_secret into base_url
    from vault.decrypted_secrets
    where name = 'supabase_url';

  if service_key is null or base_url is null then
    raise notice 'FCM chat push skipped for message %: vault secrets service_role_key/supabase_url not configured', new.id;
    return new;
  end if;

  if tg_table_name = 'session_messages' then
    chat_type := 'session';
    chat_id := new.session_id;
  else
    chat_type := 'community';
    chat_id := new.community_id;
  end if;

  perform net.http_post(
    url := base_url || '/functions/v1/send-chat-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_key
    ),
    body := jsonb_build_object(
      'chat_type', chat_type,
      'chat_id', chat_id,
      'message_id', new.id,
      'sender_id', new.sender_id,
      'sender_username', new.sender_username,
      'content', new.content,
      'reply_to_id', new.reply_to_id
    )
  );

  return new;
end;
$$;

-- ── 4. Admin read / write (super admin only)
-- "active" is decided with the database clock, so the panel never depends on the staff member's clock.
create or replace function public.admin_get_push_pause()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_active boolean;
  v_until text;
begin
  perform public.assert_platform_role(array['super_admin']);
  v_active := public._push_paused();
  if v_active then
    select value ->> 'until' into v_until from public.site_config where key = 'push_pause';
  end if;
  return jsonb_build_object('active', v_active, 'until', v_until);
end $$;

-- p_minutes null = paused until someone resumes; otherwise 1 minute .. 7 days. Ignored when resuming.
create or replace function public.admin_set_push_pause(
  p_paused boolean,
  p_minutes int default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  perform public.assert_platform_role(array['super_admin']);
  if p_paused is null then
    raise exception 'FIELD_INVALID:enabled';
  end if;
  if p_paused and p_minutes is not null and (p_minutes < 1 or p_minutes > 10080) then
    raise exception 'FIELD_INVALID:duration';
  end if;

  select value into v_old from public.site_config where key = 'push_pause';
  v_new := jsonb_build_object(
    'enabled', p_paused,
    'until', case when p_paused and p_minutes is not null then now() + make_interval(mins => p_minutes) end
  );

  insert into public.site_config (key, value, updated_at)
  values ('push_pause', v_new, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  perform public.log_admin_action(
    'SET_PUSH_PAUSE', 'site_config', md5('site_config:push_pause')::uuid, v_old, v_new, p_note
  );
  return public.admin_get_push_pause();
end $$;

-- ── 5. Grants
revoke all on function public._push_paused() from public, anon, authenticated;
grant execute on function public._push_paused() to service_role;

do $$
declare
  f text;
begin
  foreach f in array array['admin_get_push_pause()', 'admin_set_push_pause(boolean, int, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
