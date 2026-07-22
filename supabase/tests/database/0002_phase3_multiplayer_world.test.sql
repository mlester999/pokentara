-- =========================================================================
-- Phase 3 multiplayer-world database tests (pgTAP). Run with
-- `supabase test db --linked` against the hosted project ONLY after both
-- safety gates are explicitly opened for the invocation. The whole file
-- runs inside one rolled-back transaction and uses only synthetic
-- accounts (well-known base58 program addresses, never real wallets).
--
-- The plain-SQL mirror (supabase/tests/local/behavior-tests-phase3.sql)
-- executes locally against a throwaway PostgreSQL cluster with no Docker.
-- =========================================================================
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

-- ----- fixtures -------------------------------------------------------------
create temporary table p3fixture as
select
  ((public.register_wallet_account(
    'BPFLoaderUpgradeab1e11111111111111111111111', 'devnet')) ->> 'accountId')::uuid
    as carol,
  ((public.register_wallet_account(
    'SysvarRent111111111111111111111111111111111', 'devnet')) ->> 'accountId')::uuid
    as dave;
grant select on p3fixture to anon, authenticated;

create or replace function pg_temp.impersonate(p_account uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create or replace function pg_temp.as_service()
returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- ----- structure (1–5) -------------------------------------------------------
select has_table('public', 'player_world_states', 'player_world_states table exists');
select has_table('public', 'chat_messages', 'chat_messages table exists');
select has_column('public', 'player_accounts', 'public_id', 'player_accounts.public_id exists');
select ok(
  (select bool_and(rowsecurity) from pg_tables
   where schemaname = 'public'
     and tablename in ('player_world_states', 'chat_messages')),
  'RLS is enabled on every Phase 3 table');
select ok(
  (select count(*) from public.player_accounts where public_id is null) = 0,
  'every account has a backfilled public id');

-- ----- public id uniqueness (6) ---------------------------------------------
select ok(
  (select count(distinct public_id) = count(*) from public.player_accounts),
  'public ids are unique');

-- ----- world state constraints (7–10) ----------------------------------------
select lives_ok(
  format($f$insert into public.player_world_states
          (account_id, map_id, position_x, position_y, facing, saved_reason)
          values ('%s', 'dawnroot-crossing', 264, 232, 's', 'checkpoint')$f$,
         (select carol from p3fixture)),
  'service world-state insert works');
select throws_ok(
  format($f$insert into public.player_world_states
          (account_id, map_id, position_x, position_y)
          values ('%s', 'mon-arena', 1, 1)$f$,
         (select dave from p3fixture)),
  '23514', null, 'unknown map ids are rejected');
select throws_ok(
  format($f$insert into public.player_world_states
          (account_id, map_id, position_x, position_y)
          values ('%s', 'dawnroot-crossing', 'NaN'::double precision, 1)$f$,
         (select dave from p3fixture)),
  '23514', null, 'NaN coordinates are rejected');
select throws_ok(
  format($f$insert into public.player_world_states
          (account_id, map_id, position_x, position_y, facing)
          values ('%s', 'dawnroot-crossing', 1, 1, 'up')$f$,
         (select dave from p3fixture)),
  '23514', null, 'invalid facings are rejected');

-- ----- world state RLS (11–14) ------------------------------------------------
select pg_temp.impersonate((select carol from p3fixture));
select ok(
  (select count(*) from public.player_world_states) = 1,
  'players see exactly their own world-state row');
select throws_ok(
  $$update public.player_world_states set position_x = 99999$$,
  '42501', null, 'players cannot update world state directly');
select throws_ok(
  $$delete from public.player_world_states$$,
  '42501', null, 'players cannot delete world state');
select throws_ok(
  format($f$insert into public.player_world_states
          (account_id, map_id, position_x, position_y)
          values ('%s', 'dawnroot-crossing', 1, 1)$f$,
         (select carol from p3fixture)),
  '42501', null, 'players cannot insert world state');
select pg_temp.as_service();

-- ----- chat archive (15–19) -----------------------------------------------------
select lives_ok(
  format($f$insert into public.chat_messages
          (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
          values (1, '%s',
                  (select public_id from public.player_accounts where id = '%s'),
                  'Carol', 'world', 'service-path message')$f$,
         (select carol from p3fixture), (select carol from p3fixture)),
  'service chat insert works');
select throws_ok(
  format($f$insert into public.chat_messages
          (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
          values (1, '%s',
                  (select public_id from public.player_accounts where id = '%s'),
                  'Carol', 'nearby', 'nearby without map')$f$,
         (select carol from p3fixture), (select carol from p3fixture)),
  '23514', null, 'nearby messages require a map id');
select throws_ok(
  format($f$insert into public.chat_messages
          (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
          values (1, '%s',
                  (select public_id from public.player_accounts where id = '%s'),
                  'Carol', 'world', repeat('x', 301))$f$,
         (select carol from p3fixture), (select carol from p3fixture)),
  '23514', null, 'oversized chat messages are rejected');
select pg_temp.impersonate((select carol from p3fixture));
select throws_ok(
  $$select count(*) from public.chat_messages$$,
  '42501', null, 'players cannot read the chat archive directly');
select throws_ok(
  $$select public.fn_prune_chat_messages(14)$$,
  '42501', null, 'players cannot run retention pruning');
select pg_temp.as_service();

-- ----- retention (20) -----------------------------------------------------------
select ok(
  (public.fn_prune_chat_messages(14)) = 0,
  'pruning a fresh archive removes nothing');

select * from finish();
rollback;
