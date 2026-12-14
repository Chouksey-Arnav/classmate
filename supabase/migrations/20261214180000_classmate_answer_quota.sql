-- Answers on Classmate's own model key (apps/web /api/chat) need a signed-in account and fit a daily cap that the
-- server counts itself. The client-reported usage_days can't be the cap: the app writes those numbers.
--
-- answer_days: one row per account per UTC day, the count only. Never the question, the answer or anything else.
-- Rows older than 30 days are dropped the next time that account asks. Deleting the account deletes them (cascade).
-- The cap is app_config 'daily_answers' (a number), so it can change without a deploy.

create table if not exists public.answer_days (
  account_id uuid not null references public.accounts (id) on delete cascade,
  day date not null,
  answers int not null default 0 check (answers >= 0),
  primary key (account_id, day)
);
alter table public.answer_days enable row level security;
revoke all on table public.answer_days from anon, authenticated;

insert into public.app_config (key, value) values ('daily_answers', '150') on conflict (key) do nothing;

-- Takes one answer for today if the account is under the cap. Atomic: two requests at once can't both take the last one.
create or replace function public.cm_answer_take(p_account uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'utc')::date;
  lim int;
  used int;
begin
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::int end into lim
    from public.app_config where key = 'daily_answers';
  lim := coalesce(lim, 150);
  delete from public.answer_days where account_id = p_account and day < d - 30;
  if lim <= 0 then
    return jsonb_build_object('ok', false, 'used', 0, 'limit', lim);
  end if;
  insert into public.answer_days as a (account_id, day, answers) values (p_account, d, 1)
  on conflict (account_id, day) do update set answers = a.answers + 1 where a.answers < lim
  returning answers into used;
  if used is null then
    select answers into used from public.answer_days where account_id = p_account and day = d;
    return jsonb_build_object('ok', false, 'used', coalesce(used, 0), 'limit', lim);
  end if;
  return jsonb_build_object('ok', true, 'used', used, 'limit', lim);
end $$;

-- The export carries the server's answer counts too (everything the server holds about the account).
create or replace function public.cm_export(p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exportedAt', now(),
    'account', (select jsonb_build_object('id', id, 'ageBand', age_band, 'plan', plan, 'termsVersion', terms_version, 'termsAcceptedAt', terms_accepted_at, 'createdAt', created_at, 'lastActiveOn', last_active_on) from public.accounts where id = p_account),
    'profile', (select jsonb_build_object('grade', grade, 'focusGoalMin', focus_goal_min, 'updatedAt', updated_at) from public.profiles where account_id = p_account),
    'settings', (select jsonb_build_object('data', data, 'rev', rev, 'updatedAt', updated_at) from public.account_settings where account_id = p_account),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('platform', platform, 'appVersion', app_version, 'createdAt', created_at, 'lastUsedAt', last_used_at, 'signedOutAt', revoked_at)), '[]'::jsonb) from public.sessions where account_id = p_account),
    'focusSessions', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'minutes', minutes) order by day), '[]'::jsonb) from public.focus_sessions where account_id = p_account),
    'usage', (select coalesce(jsonb_agg(to_jsonb(u) - 'account_id' order by day), '[]'::jsonb) from public.usage_days u where account_id = p_account),
    'answersCounted', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'answers', answers) order by day), '[]'::jsonb) from public.answer_days where account_id = p_account),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'at', at, 'dayOnly', day_only, 'done', done, 'doneAt', done_at, 'source', source, 'createdAt', created_at, 'updatedAt', updated_at) order by created_at), '[]'::jsonb) from public.sync_tasks where account_id = p_account and not deleted),
    'timer', (select data from public.sync_timer where account_id = p_account),
    'signInLog', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'platform', platform, 'at', at) order by at), '[]'::jsonb) from public.auth_events where account_id = p_account)
  )
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
