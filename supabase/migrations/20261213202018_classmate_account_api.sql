-- The rest of the account API as database functions, so the server function only ever calls cm_* (service role).

create or replace function public.cm_signout(p_session uuid) returns void
language sql security definer set search_path = '' as $$
  update public.sessions set revoked_at = now() where id = p_session and revoked_at is null
$$;

create or replace function public.cm_me(p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account', jsonb_build_object('id', a.id, 'ageBand', a.age_band, 'plan', a.plan, 'createdAt', a.created_at, 'termsVersion', a.terms_version),
    'profile', jsonb_build_object('grade', p.grade, 'focusGoalMin', p.focus_goal_min),
    'settings', jsonb_build_object('data', coalesce(s.data, '{}'::jsonb), 'rev', coalesce(s.rev, 0)),
    'focus', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'minutes', d.minutes) order by d.day)
      from (select day, sum(minutes)::int as minutes from public.focus_sessions
            where account_id = a.id and day > current_date - 14 group by day) d), '[]'::jsonb)
  )
  from public.accounts a
  left join public.profiles p on p.account_id = a.id
  left join public.account_settings s on s.account_id = a.id
  where a.id = p_account
$$;

create or replace function public.cm_profile_put(p_account uuid, p_grade text, p_set_grade boolean, p_goal int, p_set_goal boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.profiles as p (account_id, grade, focus_goal_min)
  values (p_account, case when p_set_grade then p_grade end, case when p_set_goal then p_goal end)
  on conflict (account_id) do update set
    grade = case when p_set_grade then p_grade else p.grade end,
    focus_goal_min = case when p_set_goal then p_goal else p.focus_goal_min end,
    updated_at = now()
$$;

-- p_sessions: [{id, day, minutes}] already validated by the server function (rules.ts cleanFocus).
create or replace function public.cm_focus_add(p_account uuid, p_sessions jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.focus_sessions (id, account_id, day, minutes)
  select (x->>'id')::uuid, p_account, (x->>'day')::date, (x->>'minutes')::int from jsonb_array_elements(p_sessions) x
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.cm_devices(p_account uuid, p_current uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'platform', platform, 'appVersion', app_version, 'createdAt', created_at,
    'lastUsedAt', last_used_at, 'current', id = p_current) order by last_used_at desc), '[]'::jsonb)
  from public.sessions where account_id = p_account and revoked_at is null and expires_at > now()
$$;

create or replace function public.cm_device_revoke(p_account uuid, p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions set revoked_at = now() where id = p_session and account_id = p_account and revoked_at is null;
  return found;
end $$;

-- Everything the server holds about one account (the email fingerprint is left out: it's useless to anyone).
create or replace function public.cm_export(p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exportedAt', now(),
    'account', (select jsonb_build_object('id', id, 'ageBand', age_band, 'plan', plan, 'termsVersion', terms_version, 'termsAcceptedAt', terms_accepted_at, 'createdAt', created_at, 'lastActiveOn', last_active_on) from public.accounts where id = p_account),
    'profile', (select jsonb_build_object('grade', grade, 'focusGoalMin', focus_goal_min, 'updatedAt', updated_at) from public.profiles where account_id = p_account),
    'settings', (select jsonb_build_object('data', data, 'rev', rev, 'updatedAt', updated_at) from public.account_settings where account_id = p_account),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('platform', platform, 'appVersion', app_version, 'createdAt', created_at, 'lastUsedAt', last_used_at, 'signedOutAt', revoked_at)), '[]'::jsonb) from public.sessions where account_id = p_account),
    'focusSessions', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'minutes', minutes) order by day), '[]'::jsonb) from public.focus_sessions where account_id = p_account),
    'usage', (select coalesce(jsonb_agg(to_jsonb(u) - 'account_id' order by day), '[]'::jsonb) from public.usage_days u where account_id = p_account)
  )
$$;

create or replace function public.cm_account_delete(p_account uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.accounts where id = p_account
$$;

create or replace function public.cm_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from public.app_config
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
