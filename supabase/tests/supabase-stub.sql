-- Stand-ins for what a Supabase project already has (roles, extensions schema, Vault), for local tests only.
create role anon; create role authenticated; create role service_role;
create schema extensions; create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text, d text) returns uuid language sql as $$ insert into vault.secrets(name, secret, description) values (n, s, d) returning id $$;
