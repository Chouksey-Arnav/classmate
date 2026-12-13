-- Classmate accounts: the whole server side of Classmate's sign-in, profile and sync.
--
-- What the server keeps, and what it never does (docs/PRODUCT.md "Accounts", the privacy policy):
--  * NO email address. An account is keyed by an HMAC-SHA256 "fingerprint" of the lower-cased email with a secret
--    pepper that lives in Supabase Vault. The plain address is only in memory while a code is emailed.
--  * NO name, school, classes, teachers, notes, tasks, questions, photos, passwords or API keys. Those stay on the
--    student's computer. The settings sync takes an allow-list of switches (see ALLOWED in functions/api).
--  * NO raw IP addresses: rate limits use a fingerprint of the IP, deleted after a day.
--  * Sign-in codes and session tokens are stored only as hashes.
--
-- Nobody but the server function can read or write any of it: RLS is on with no policies, and anon/authenticated
-- have no grants. The function uses the service role and calls the cm_* functions below (also service-role only).

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  email_fp bytea not null unique,
  age_band text not null check (age_band in ('13-17', '18+')),
  plan text not null default 'free' check (plan in ('free', 'plus')),
  terms_version text not null check (length(terms_version) <= 32),
  terms_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_active_on date not null default current_date
);

create table if not exists public.profiles (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  grade text check (grade in ('6', '7', '8', '9', '10', '11', '12', 'college', 'other')),
  focus_goal_min int check (focus_goal_min between 0 and 600),
  updated_at timestamptz not null default now()
);

create table if not exists public.account_settings (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 8192),
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  token_hash bytea not null unique,
  platform text not null check (platform in ('mac', 'windows', 'linux', 'web')),
  app_version text check (length(app_version) <= 32),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  revoked_at timestamptz
);
create index if not exists sessions_account_idx on public.sessions (account_id);

create table if not exists public.otp_codes (
  id uuid primary key default gen_random_uuid(),
  email_fp bytea not null,
  code_hash bytea not null,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  consumed_at timestamptz
);
create index if not exists otp_codes_fp_idx on public.otp_codes (email_fp, created_at desc);

create table if not exists public.signup_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_hash bytea not null unique,
  email_fp bytea not null,
  expires_at timestamptz not null default now() + interval '20 minutes',
  used_at timestamptz
);

create table if not exists public.rate_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  key bytea not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_idx on public.rate_events (bucket, key, at desc);

create table if not exists public.focus_sessions (
  id uuid primary key, -- made by the client, so a retried upload is never counted twice
  account_id uuid not null references public.accounts (id) on delete cascade,
  day date not null,
  minutes int not null check (minutes between 1 and 240),
  created_at timestamptz not null default now()
);
create index if not exists focus_sessions_account_day_idx on public.focus_sessions (account_id, day);

create table if not exists public.usage_days (
  account_id uuid not null references public.accounts (id) on delete cascade,
  day date not null,
  answers int not null default 0 check (answers >= 0),
  light int not null default 0 check (light >= 0),
  standard int not null default 0 check (standard >= 0),
  heavy int not null default 0 check (heavy >= 0),
  tokens bigint not null default 0 check (tokens >= 0),
  auto_runs int not null default 0 check (auto_runs >= 0),
  primary key (account_id, day)
);

create table if not exists public.app_config (
  key text primary key,
  value jsonb not null
);
insert into public.app_config (key, value) values
  ('terms_version', '"2026-12-13"'),
  ('min_desktop_version', '"0.1.0"')
on conflict (key) do nothing;

-- ---------- lock it all down ----------
do $$
declare t text;
begin
  foreach t in array array['accounts','profiles','account_settings','sessions','otp_codes','signup_tickets','rate_events','focus_sessions','usage_days','app_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------- the pepper (made inside the database, never seen by a person or a file) ----------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'classmate_email_pepper') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'classmate_email_pepper', 'HMAC pepper for email/IP fingerprints and code hashes. Rotating it signs everyone out and orphans accounts.');
  end if;
end $$;

create or replace function public.cm_pepper() returns bytea
language sql stable security definer set search_path = '' as $$
  select convert_to(decrypted_secret, 'utf8') from vault.decrypted_secrets where name = 'classmate_email_pepper' limit 1
$$;

create or replace function public.cm_fp(p_kind text, p_value text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.hmac(convert_to(p_kind || ':' || p_value, 'utf8'), public.cm_pepper(), 'sha256')
$$;

create or replace function public.cm_email_fp(p_email text) returns bytea
language sql stable security definer set search_path = '' as $$
  select public.cm_fp('email', lower(btrim(p_email)))
$$;

create or replace function public.cm_token_hash(p_token text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(convert_to(p_token, 'utf8'), 'sha256')
$$;

create or replace function public.cm_new_token() returns text
language sql volatile set search_path = '' as $$
  select 'cm_' || translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_')
$$;

-- Counts an event and says whether it's within the limit. Old events are cleaned as we go.
create or replace function public.cm_rate(p_bucket text, p_key bytea, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.rate_events where at < now() - interval '1 day';
  select count(*) into n from public.rate_events where bucket = p_bucket and key = p_key and at > now() - p_window;
  if n >= p_max then return false; end if;
  insert into public.rate_events (bucket, key) values (p_bucket, p_key);
  return true;
end $$;

-- ---------- sign-in: step 1, a code ----------
-- Returns {ok, code} (the function emails the code and never stores it) or {error, retry_after}.
create or replace function public.cm_otp_start(p_email text, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fp bytea := public.cm_email_fp(p_email);
  ipfp bytea := public.cm_fp('ip', coalesce(p_ip, ''));
  last_at timestamptz;
  code text;
begin
  -- housekeeping
  delete from public.otp_codes where expires_at < now() - interval '1 day';
  delete from public.signup_tickets where expires_at < now() - interval '1 day';
  delete from public.sessions where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days';

  select max(created_at) into last_at from public.otp_codes where email_fp = fp;
  if last_at > now() - interval '45 seconds' then
    return jsonb_build_object('error', 'too_soon', 'retry_after', ceil(extract(epoch from (last_at + interval '45 seconds' - now()))));
  end if;
  if not public.cm_rate('otp_email', fp, 5, interval '1 hour') then return jsonb_build_object('error', 'too_many', 'retry_after', 3600); end if;
  if not public.cm_rate('otp_ip', ipfp, 20, interval '1 hour') then return jsonb_build_object('error', 'too_many', 'retry_after', 3600); end if;

  -- a new code replaces any earlier one
  update public.otp_codes set consumed_at = now() where email_fp = fp and consumed_at is null;
  -- 6 digits from 4 random bytes (modulo bias ~0.02%)
  code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint & 4294967295) % 1000000)::text, 6, '0');
  insert into public.otp_codes (email_fp, code_hash) values (fp, public.cm_fp('code:' || encode(fp, 'hex'), code));
  return jsonb_build_object('ok', true, 'code', code);
end $$;

create or replace function public.cm_session_open(p_account uuid, p_platform text, p_version text) returns text
language plpgsql security definer set search_path = '' as $$
declare tok text := public.cm_new_token();
begin
  insert into public.sessions (account_id, token_hash, platform, app_version)
  values (p_account, public.cm_token_hash(tok), p_platform, left(p_version, 32));
  update public.accounts set last_active_on = current_date where id = p_account;
  return tok;
end $$;

-- ---------- sign-in: step 2, check the code ----------
-- Returns {token, account_id} for an existing account, {signup_ticket} for a new email, or {error}.
create or replace function public.cm_otp_verify(p_email text, p_code text, p_ip text, p_platform text, p_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fp bytea := public.cm_email_fp(p_email);
  oc public.otp_codes%rowtype;
  acct uuid;
  ticket text;
begin
  if not public.cm_rate('verify_ip', public.cm_fp('ip', coalesce(p_ip, '')), 40, interval '1 hour') then
    return jsonb_build_object('error', 'too_many');
  end if;
  select * into oc from public.otp_codes
   where email_fp = fp and consumed_at is null and expires_at > now()
   order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('error', 'expired'); end if;
  if oc.attempts >= 5 then
    update public.otp_codes set consumed_at = now() where id = oc.id;
    return jsonb_build_object('error', 'too_many_tries');
  end if;
  update public.otp_codes set attempts = attempts + 1 where id = oc.id;
  if p_code !~ '^[0-9]{6}$' or public.cm_fp('code:' || encode(fp, 'hex'), p_code) <> oc.code_hash then
    return jsonb_build_object('error', 'wrong_code', 'tries_left', greatest(0, 4 - oc.attempts));
  end if;
  update public.otp_codes set consumed_at = now() where id = oc.id;

  select id into acct from public.accounts where email_fp = fp;
  if acct is not null then
    return jsonb_build_object('token', public.cm_session_open(acct, p_platform, p_version), 'account_id', acct);
  end if;
  ticket := public.cm_new_token();
  insert into public.signup_tickets (ticket_hash, email_fp) values (public.cm_token_hash(ticket), fp);
  return jsonb_build_object('signup_ticket', ticket);
end $$;

-- ---------- sign-up: a verified new email finishes the account ----------
create or replace function public.cm_signup(p_ticket text, p_age_band text, p_terms text, p_platform text, p_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.signup_tickets%rowtype;
  acct uuid;
begin
  select * into t from public.signup_tickets where ticket_hash = public.cm_token_hash(p_ticket) for update;
  if not found or t.used_at is not null or t.expires_at < now() then return jsonb_build_object('error', 'expired'); end if;
  update public.signup_tickets set used_at = now() where id = t.id;
  insert into public.accounts (email_fp, age_band, terms_version) values (t.email_fp, p_age_band, p_terms)
  on conflict (email_fp) do nothing returning id into acct;
  if acct is null then select id into acct from public.accounts where email_fp = t.email_fp; end if;
  insert into public.profiles (account_id) values (acct) on conflict do nothing;
  insert into public.account_settings (account_id) values (acct) on conflict do nothing;
  return jsonb_build_object('token', public.cm_session_open(acct, p_platform, p_version), 'account_id', acct);
end $$;

-- ---------- every signed-in request ----------
-- Returns the account and session for a token, or nothing. Slides the 90-day expiry at most once an hour.
create or replace function public.cm_auth(p_token text) returns table (account_id uuid, session_id uuid)
language plpgsql security definer set search_path = '' as $$
declare s public.sessions%rowtype;
begin
  select * into s from public.sessions where token_hash = public.cm_token_hash(p_token);
  if not found or s.revoked_at is not null or s.expires_at < now() then return; end if;
  if s.last_used_at < now() - interval '1 hour' then
    update public.sessions set last_used_at = now(), expires_at = now() + interval '90 days' where id = s.id;
    update public.accounts set last_active_on = current_date where id = s.account_id;
  end if;
  account_id := s.account_id;
  session_id := s.id;
  return next;
end $$;

-- Usage for a day only ever goes up (the client sends running totals; a retry or an older copy can't lower them).
create or replace function public.cm_usage_put(p_account uuid, p_day date, p_answers int, p_light int, p_standard int, p_heavy int, p_tokens bigint, p_auto int) returns void
language sql security definer set search_path = '' as $$
  insert into public.usage_days as u (account_id, day, answers, light, standard, heavy, tokens, auto_runs)
  values (p_account, p_day, p_answers, p_light, p_standard, p_heavy, p_tokens, p_auto)
  on conflict (account_id, day) do update set
    answers = greatest(u.answers, excluded.answers), light = greatest(u.light, excluded.light),
    standard = greatest(u.standard, excluded.standard), heavy = greatest(u.heavy, excluded.heavy),
    tokens = greatest(u.tokens, excluded.tokens), auto_runs = greatest(u.auto_runs, excluded.auto_runs)
$$;

-- Settings: last write wins, but only if the writer had seen the current revision (else it gets the newer copy back).
create or replace function public.cm_settings_put(p_account uuid, p_data jsonb, p_base_rev bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur public.account_settings%rowtype;
begin
  select * into cur from public.account_settings where account_id = p_account for update;
  if not found then
    insert into public.account_settings (account_id, data, rev) values (p_account, p_data, 1);
    return jsonb_build_object('rev', 1, 'data', p_data);
  end if;
  if p_base_rev is not null and p_base_rev < cur.rev then
    return jsonb_build_object('conflict', true, 'rev', cur.rev, 'data', cur.data);
  end if;
  update public.account_settings set data = p_data, rev = cur.rev + 1, updated_at = now() where account_id = p_account;
  return jsonb_build_object('rev', cur.rev + 1, 'data', p_data);
end $$;

-- Only the server's service role may call any of this.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
