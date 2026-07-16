-- =========================================================================
-- Local verification shim: replicates the parts of a hosted Supabase
-- project that the Phase 2 wallet-identity migration relies on, so the
-- migration and the behavioral tests can execute against a plain
-- PostgreSQL instance with no Docker. Run against a THROWAWAY database
-- only — never a real project.
--
-- Usage (any PostgreSQL 15+; paths per your installation):
--   1. initdb + pg_ctl start on a free port
--   2. psql -f supabase/tests/local/supabase-shim.sql
--   3. psql -f supabase/migrations/20260716090000_phase2_wallet_accounts.sql
--   4. psql -f supabase/tests/local/behavior-tests.sql
-- =========================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Wallet identity needs no auth.users table — only the auth.uid() resolver.
-- Supabase resolves auth.uid() from the request JWT; the shim reads the
-- same request.jwt.claims setting the tests set via set_config().
create schema if not exists auth;
create or replace function auth.uid() returns uuid
language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

-- Hosted Supabase grants privileges on new public tables to the API roles
-- automatically (RLS then gates the rows); the migration's REVOKEs tighten
-- that baseline. Replicate it for the throwaway database. Hosted
-- service_role also bypasses RLS — replicate that too.
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;
alter role service_role bypassrls;
