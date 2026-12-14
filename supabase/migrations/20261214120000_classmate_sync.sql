-- Classmate sync: tasks and the running timer, the same on the Mac, the iPhone and the web. Plus the auth log.
--
-- What changes from the first two migrations (and in the privacy policy, in the same change):
--  * The server now keeps the student's TASKS (title, due time, done) and the TIMER that's running, so they show up on
--    every device signed in to the account. Notes, memories, questions, answers, school, Google account, logins and
--    API keys still never leave the device.
--  * An auth log: every code sent, wrong code, sign-in, sign-up, sign-out, device removal and account deletion, with
--    the platform and time. No email, no IP. Kept 180 days.
--
-- How sync works (the client side is apps/mobile/src/lib/sync/engine.ts, shared by all three apps):
--  * Every write bumps accounts.sync_seq and stamps the changed row with it. A device asks "what changed since #N",
--    so it never misses a change and never downloads the same one twice.
--  * Per task, last write wins (updated_at, client epoch ms, clamped to the server's clock so a wrong clock can't win
--    forever). Deleted tasks stay as tombstones for 60 days so every device hears about the delete.
--  * After a write the database broadcasts an empty "changed" ping on a Realtime channel whose name is a 128-bit
--    secret only the account's signed-in devices get. The ping has no data in it; devices then pull over the API.
--
-- Nothing here is reachable with the anon key: RLS on, no policies, no grants; cm_* are service-role only.

-- ---------- iPhone sign-ins ----------
alter table public.sessions drop constraint if exists sessions_platform_check;
alter table public.sessions add constraint sessions_platform_check check (platform in ('mac', 'windows', 'linux', 'web', 'ios'));

-- ---------- sync state per account ----------
alter table public.accounts add column if not exists sync_seq bigint not null default 0;
alter table public.accounts add column if not exists sync_channel text;
-- Tombstones older than this seq have been purged: a device whose cursor is older must start over.
alter table public.accounts add column if not exists sync_purged_seq bigint not null default 0;

create table if not exists public.sync_tasks (
  account_id uuid not null references public.accounts (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{6,64}$'),
  title text not null default '' check (length(title) <= 300),
  at bigint, -- due / reminder time, epoch ms
  day_only boolean not null default false,
  done boolean not null default false,
  done_at bigint,
  source text not null default 'you' check (source in ('you', 'classmate', 'auto', 'classroom')),
  ref text check (ref is null or ref ~ '^[0-9]{1,24}/[0-9]{1,24}$'), -- Google Classroom course/work ids, never words
  created_at bigint not null,
  updated_at bigint not null,
  deleted boolean not null default false,
  seq bigint not null,
  primary key (account_id, id)
);
create index if not exists sync_tasks_seq_idx on public.sync_tasks (account_id, seq);

create table if not exists public.sync_timer (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) < 1024)),
  updated_at bigint not null default 0,
  seq bigint not null default 0
);

-- ---------- the auth log ----------
create table if not exists public.auth_events (
  id bigint generated always as identity primary key,
  account_id uuid references public.accounts (id) on delete set null,
  kind text not null check (kind in ('code_sent', 'code_wrong', 'code_expired', 'code_locked', 'rate_limited', 'signin', 'signup', 'signout', 'device_removed', 'account_deleted')),
  platform text,
  at timestamptz not null default now()
);
create index if not exists auth_events_at_idx on public.auth_events (at desc);
create index if not exists auth_events_account_idx on public.auth_events (account_id, at desc);

do $$
declare t text;
begin
  foreach t in array array['sync_tasks','sync_timer','auth_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Logged by triggers, so every path that signs someone in or out is logged without each function remembering to.
create or replace function public.cm_log_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- A session opened within a second of the account being made is the sign-up itself.
    insert into public.auth_events (account_id, kind, platform)
    values (new.account_id, case when exists (select 1 from public.accounts a where a.id = new.account_id and a.created_at > now() - interval '5 seconds' and not exists (select 1 from public.sessions s where s.account_id = new.account_id and s.id <> new.id)) then 'signup' else 'signin' end, new.platform);
  elsif tg_op = 'UPDATE' and old.revoked_at is null and new.revoked_at is not null then
    insert into public.auth_events (account_id, kind, platform) values (new.account_id, 'signout', new.platform);
  end if;
  return null;
end $$;
drop trigger if exists cm_log_session on public.sessions;
create trigger cm_log_session after insert or update of revoked_at on public.sessions for each row execute function public.cm_log_session();

create or replace function public.cm_log_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auth_events (kind) values ('code_sent');
  delete from public.auth_events where at < now() - interval '180 days'; -- the log keeps 180 days
  return null;
end $$;
drop trigger if exists cm_log_code on public.otp_codes;
create trigger cm_log_code after insert on public.otp_codes for each row execute function public.cm_log_code();

create or replace function public.cm_log_account_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auth_events (kind) values ('account_deleted');
  return null;
end $$;
drop trigger if exists cm_log_account_delete on public.accounts;
create trigger cm_log_account_delete after delete on public.accounts for each row execute function public.cm_log_account_delete();

-- A device removed from another device: logged as its own kind (the revoke trigger logs it as a sign-out too).
create or replace function public.cm_device_revoke(p_account uuid, p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions set revoked_at = now() where id = p_session and account_id = p_account and revoked_at is null;
  if found then insert into public.auth_events (account_id, kind) values (p_account, 'device_removed'); end if;
  return found;
end $$;

-- Outcomes only the API knows (a wrong or expired code, a rate limit): it logs them here. Never an email or IP.
create or replace function public.cm_log(p_kind text, p_platform text) returns void
language sql security definer set search_path = '' as $$
  insert into public.auth_events (kind, platform) values (p_kind, left(p_platform, 16))
$$;

-- ---------- sync ----------
create or replace function public.cm_now_ms() returns bigint
language sql stable set search_path = '' as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

create or replace function public.cm_sync_channel(p_account uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare ch text;
begin
  select sync_channel into ch from public.accounts where id = p_account;
  if ch is null then
    ch := encode(extensions.gen_random_bytes(16), 'hex');
    update public.accounts set sync_channel = ch where id = p_account and sync_channel is null;
    select sync_channel into ch from public.accounts where id = p_account;
  end if;
  return ch;
end $$;

-- Everything that changed after p_since. p_since = 0 (a new device) gets every live task and no tombstones.
create or replace function public.cm_sync_pull(p_account uuid, p_since bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.accounts%rowtype;
  since bigint := greatest(coalesce(p_since, 0), 0);
  reset boolean := false;
begin
  select * into a from public.accounts where id = p_account;
  if not found then return null; end if;
  -- Asked for changes from the future (the server was restored) or older than the purged tombstones: start over.
  if since > a.sync_seq or (since > 0 and since < a.sync_purged_seq) then
    since := 0;
    reset := true;
  end if;
  return jsonb_build_object(
    'seq', a.sync_seq,
    'reset', reset,
    'channel', public.cm_sync_channel(p_account),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'at', t.at, 'dayOnly', t.day_only, 'done', t.done, 'doneAt', t.done_at,
        'source', t.source, 'ref', t.ref, 'createdAt', t.created_at, 'updatedAt', t.updated_at, 'deleted', t.deleted) order by t.seq)
      from (select * from public.sync_tasks where account_id = p_account and seq > since and (since > 0 or not deleted) order by seq limit 5000) t), '[]'::jsonb),
    'timer', (select case when since = 0 or tm.seq > since then jsonb_build_object('data', tm.data, 'updatedAt', tm.updated_at) end
              from public.sync_timer tm where tm.account_id = p_account)
  );
end $$;

-- p_tasks: [{id, title, at, dayOnly, done, doneAt, source, ref, createdAt, updatedAt, deleted}] already validated by
-- the server function (rules.ts cleanTasks). p_timer: {data, updatedAt} or null for "no timer change".
-- Returns {seq, applied}: how many rows were newer than what the server had.
create or replace function public.cm_sync_push(p_account uuid, p_tasks jsonb, p_timer jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  now_ms bigint := public.cm_now_ms();
  x jsonb;
  ts bigint;
  n int := 0;
  seq bigint;
  live int;
  ch text;
begin
  -- One writer per account at a time: the row lock orders seq numbers the same way the rows commit.
  select sync_seq into seq from public.accounts where id = p_account for update;
  if not found then return null; end if;

  for x in select * from jsonb_array_elements(coalesce(p_tasks, '[]'::jsonb)) loop
    ts := least(coalesce((x->>'updatedAt')::bigint, now_ms), now_ms);
    if exists (select 1 from public.sync_tasks where account_id = p_account and id = x->>'id' and updated_at >= ts) then continue; end if;
    seq := seq + 1;
    insert into public.sync_tasks as t (account_id, id, title, at, day_only, done, done_at, source, ref, created_at, updated_at, deleted, seq)
    values (p_account, x->>'id', coalesce(x->>'title', ''), (x->>'at')::bigint, coalesce((x->>'dayOnly')::boolean, false), coalesce((x->>'done')::boolean, false),
            (x->>'doneAt')::bigint, coalesce(x->>'source', 'you'), x->>'ref', coalesce((x->>'createdAt')::bigint, ts), ts, coalesce((x->>'deleted')::boolean, false), seq)
    on conflict (account_id, id) do update set
      title = excluded.title, at = excluded.at, day_only = excluded.day_only, done = excluded.done, done_at = excluded.done_at,
      source = excluded.source, ref = excluded.ref, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq,
      created_at = least(t.created_at, excluded.created_at);
    n := n + 1;
  end loop;

  if p_timer is not null and jsonb_typeof(p_timer) = 'object' then
    ts := least(coalesce((p_timer->>'updatedAt')::bigint, now_ms), now_ms);
    if not exists (select 1 from public.sync_timer where account_id = p_account and updated_at >= ts) then
      seq := seq + 1;
      insert into public.sync_timer as tm (account_id, data, updated_at, seq)
      values (p_account, case when jsonb_typeof(p_timer->'data') = 'object' then p_timer->'data' end, ts, seq)
      on conflict (account_id) do update set data = excluded.data, updated_at = excluded.updated_at, seq = excluded.seq;
      n := n + 1;
    end if;
  end if;

  if n > 0 then
    -- Keep an account to 3000 live tasks (oldest finished ones go first) and tombstones to 60 days.
    select count(*) into live from public.sync_tasks where account_id = p_account and not deleted;
    if live > 3000 then
      delete from public.sync_tasks where account_id = p_account and (account_id, id) in (
        select account_id, id from public.sync_tasks where account_id = p_account and not deleted order by done desc, coalesce(done_at, created_at) asc limit live - 3000);
    end if;
    update public.accounts set sync_purged_seq = greatest(sync_purged_seq, coalesce((select max(t.seq) from public.sync_tasks t where t.account_id = p_account and t.deleted and t.updated_at < now_ms - 60::bigint * 86400000), 0))
     where id = p_account;
    delete from public.sync_tasks where account_id = p_account and deleted and updated_at < now_ms - 60::bigint * 86400000;
    update public.accounts set sync_seq = seq, last_active_on = current_date where id = p_account;
    -- An empty "changed" ping. No data: devices pull what changed over the API with their own token.
    ch := public.cm_sync_channel(p_account);
    begin
      perform realtime.send(jsonb_build_object('seq', seq), 'changed', 'cm-sync-' || ch, false);
    exception when others then null; -- a ping that can't go out never fails the write; devices still poll
    end;
  end if;
  return jsonb_build_object('seq', seq, 'applied', n);
end $$;

-- The export now carries tasks, the timer and the auth log too (everything the server holds about the account).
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
