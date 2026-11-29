-- docs/admin-panel/sql-tests-push-pause.sql
-- DB tests for migration 146 (pause all pushes). Meant for the LOCAL harness
-- (docs/tournaments/local-db/run.sh): it replaces `vault` / `net` with fakes that count requests, so it
-- refuses to run where those schemas already exist (any real Supabase project).
-- Everything is rolled back; "ALL TESTS PASSED — rolled back, nothing saved" is the success message.

do $$
declare
  v_ids uuid[];
  v_r jsonb;
  v_n int;

begin
  if exists (select 1 from pg_namespace where nspname in ('vault', 'net')) then
    raise exception 'FAIL: local harness only (vault / net already exist)';
  end if;

  -- fakes: configured secrets + an http_post that only records the URL
  create schema vault;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  insert into vault.decrypted_secrets values ('service_role_key', 'test'), ('supabase_url', 'http://test');
  create schema net;
  create table net.calls (url text);
  execute $f$create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql
    as 'insert into net.calls values ($1); select 1::bigint'$f$;

  create trigger t146_inbox after insert on public.in_app_notifications
    for each row execute function public.notify_fcm_push();
  create trigger t146_session after insert on public.session_messages
    for each row execute function public.notify_chat_fcm_push();
  create trigger t146_community after insert on public.community_messages
    for each row execute function public.notify_chat_fcm_push();

  select array_agg(id) into v_ids from (select id from public.profiles order by created_at, id limit 2) s;
  insert into public.platform_admins (profile_id, role) values (v_ids[1], 'super_admin')
    on conflict do nothing;

  -- not allowed
  perform set_config('request.jwt.claims', json_build_object('sub', v_ids[2])::text, true);
  begin
    perform public.admin_set_push_pause(true, 60);
    raise exception 'FAIL: normal user could pause';
  exception when others then
    if sqlerrm not like 'NOT_ALLOWED%' then raise; end if;
  end;
  begin
    perform public.admin_get_push_pause();
    raise exception 'FAIL: normal user could read the pause';
  exception when others then
    if sqlerrm not like 'NOT_ALLOWED%' then raise; end if;
  end;
  if has_function_privilege('anon', 'public.admin_set_push_pause(boolean, int, text)', 'execute')
     or has_function_privilege('authenticated', 'public._push_paused()', 'execute') then
    raise exception 'FAIL: grants too wide';
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_ids[1])::text, true);

  -- on by default: one request per insert
  insert into public.in_app_notifications (user_id, type) values (v_ids[2], 'ping');
  insert into public.session_messages (content) values ('a');
  insert into public.community_messages (content) values ('a');
  select count(*) into v_n from net.calls;
  if v_n <> 3 then raise exception 'FAIL: expected 3 pushes when on, got %', v_n; end if;

  -- paused with no end: rows saved, no requests
  v_r := public.admin_set_push_pause(true);
  if (v_r ->> 'active')::boolean is not true or v_r ->> 'until' is not null then
    raise exception 'FAIL: indefinite pause state %', v_r;
  end if;
  insert into public.in_app_notifications (user_id, type) values (v_ids[2], 'ping');
  insert into public.session_messages (content) values ('b');
  insert into public.community_messages (content) values ('b');
  select count(*) into v_n from net.calls;
  if v_n <> 3 then raise exception 'FAIL: pushed while paused (% calls)', v_n; end if;
  select count(*) into v_n from public.session_messages where content = 'b';
  if v_n <> 1 then raise exception 'FAIL: message not saved while paused'; end if;

  -- resume: sends again, nothing replayed
  v_r := public.admin_set_push_pause(false, 60);
  if (v_r ->> 'active')::boolean is not false or v_r ->> 'until' is not null then
    raise exception 'FAIL: resume state %', v_r;
  end if;
  insert into public.session_messages (content) values ('c');
  select count(*) into v_n from net.calls;
  if v_n <> 4 then raise exception 'FAIL: expected 4 calls after resume, got %', v_n; end if;

  -- timed pause
  v_r := public.admin_set_push_pause(true, 60);
  if (v_r ->> 'until')::timestamptz <> now() + interval '60 minutes' then
    raise exception 'FAIL: until is wrong %', v_r;
  end if;

  -- expired pause resumes by itself
  update public.site_config set value = jsonb_build_object('enabled', true, 'until', now() - interval '1 second')
   where key = 'push_pause';
  if (public.admin_get_push_pause() ->> 'active')::boolean then raise exception 'FAIL: expired pause active'; end if;
  insert into public.community_messages (content) values ('d');
  select count(*) into v_n from net.calls;
  if v_n <> 5 then raise exception 'FAIL: expired pause blocked a push'; end if;

  -- an unreadable value never breaks an insert
  update public.site_config set value = '{"enabled": true, "until": "soon-ish"}' where key = 'push_pause';
  insert into public.community_messages (content) values ('e');
  select count(*) into v_n from net.calls;
  if v_n <> 6 then raise exception 'FAIL: bad value should count as not paused'; end if;

  -- duration limits
  foreach v_n in array array[0, 10081] loop
    begin
      perform public.admin_set_push_pause(true, v_n);
      raise exception 'FAIL: duration % accepted', v_n;
    exception when others then
      if sqlerrm not like 'FIELD_INVALID:duration%' then raise; end if;
    end;
  end loop;

  select count(*) into v_n from public.audit_logs where action ilike '%PUSH_PAUSE%';
  if v_n <> 3 then raise exception 'FAIL: expected 3 audit rows, got %', v_n; end if;

  raise exception 'ALL TESTS PASSED — rolled back, nothing saved';
end $$;
