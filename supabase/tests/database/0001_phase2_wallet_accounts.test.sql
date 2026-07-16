-- =========================================================================
-- Phase 2 wallet-identity database tests (pgTAP). Run with
-- `supabase test db --linked` against the hosted project ONLY after both
-- safety gates are explicitly opened for the invocation, and never against
-- real production player data — the whole file runs inside one rolled-back
-- transaction and uses only its own synthetic wallet accounts (well-known
-- 32-byte base58 program addresses, not real user wallets).
--
-- The plain-SQL mirror of this suite (supabase/tests/local/) executes
-- locally against a throwaway PostgreSQL cluster with no Docker.
-- =========================================================================
begin;
create extension if not exists pgtap with schema extensions;

select plan(46);

-- ----- fixtures -----------------------------------------------------------
-- Accounts are created exactly like production: through the server-only
-- register_wallet_account function (running here as the table owner, which
-- mirrors the RLS-bypassing service role).
create temporary table fixture as
select
  ((public.register_wallet_account(
    'So11111111111111111111111111111111111111112', 'devnet')) ->> 'accountId')::uuid
    as alice,
  ((public.register_wallet_account(
    '11111111111111111111111111111111', 'devnet')) ->> 'accountId')::uuid
    as bob;
grant select on fixture to anon, authenticated;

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

-- ----- structure (1–12) ----------------------------------------------------
select has_table('public', 'player_accounts', 'player_accounts table exists');
select has_table('public', 'account_wallets', 'account_wallets table exists');
select has_table('public', 'wallet_auth_challenges', 'wallet_auth_challenges table exists');
select has_table('public', 'wallet_sessions', 'wallet_sessions table exists');
select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'player_characters', 'player_characters table exists');
select has_table('public', 'referral_codes', 'referral_codes table exists');
select has_table('public', 'referral_code_history', 'referral_code_history table exists');
select has_table('public', 'referral_attributions', 'referral_attributions table exists');
select has_table('public', 'referral_events', 'referral_events table exists');
select has_table('public', 'account_audit_events', 'account_audit_events table exists');
select has_table('public', 'reserved_names', 'reserved_names table exists');

-- ----- RLS enabled on every Phase 2 table (13) -----------------------------
select ok(
  (select bool_and(rowsecurity) from pg_tables
   where schemaname = 'public' and tablename in (
     'player_accounts', 'account_wallets', 'wallet_auth_challenges',
     'wallet_sessions', 'profiles', 'player_characters', 'referral_codes',
     'referral_code_history', 'referral_attributions', 'referral_events',
     'account_audit_events', 'reserved_names')),
  'RLS is enabled on every Phase 2 table');

-- ----- wallet identity (14–18) ---------------------------------------------
select ok(
  ((public.register_wallet_account(
      'So11111111111111111111111111111111111111112', 'devnet')) ->> 'accountId')::uuid
    = (select alice from fixture),
  'repeat login with the same wallet loads the same account');
select ok(
  (select count(*) from public.player_accounts) >= 2,
  'different wallets created different accounts');
select throws_ok(
  format($f$insert into public.account_wallets (account_id, network, wallet_address)
          values ('%s', 'devnet', 'So11111111111111111111111111111111111111112')$f$,
         (select bob from fixture)),
  '23505', null, 'one wallet address can belong to only one account');
select throws_ok(
  format($f$insert into public.account_wallets (account_id, network, wallet_address)
          values ('%s', 'devnet', 'Vote111111111111111111111111111111111111111')$f$,
         (select alice from fixture)),
  '23505', null, 'only one primary wallet per account');
select throws_ok(
  format($f$insert into public.account_wallets (account_id, network, wallet_address, is_primary)
          values ('%s', 'devnet', 'bad-address-0OIl', false)$f$,
         (select alice from fixture)),
  '23514', null, 'malformed wallet addresses are rejected');

-- ----- challenge and session invariants (19–21) -----------------------------
insert into public.wallet_auth_challenges
  (wallet_address, nonce, origin, network, message, expires_at)
values ('So11111111111111111111111111111111111111112', 'PGTAP-NONCE',
        'https://pokentara.example', 'devnet', 'msg', now() + interval '5 minutes');
select throws_ok(
  $$insert into public.wallet_auth_challenges
      (wallet_address, nonce, origin, network, message, expires_at)
    values ('So11111111111111111111111111111111111111112', 'PGTAP-NONCE',
            'https://pokentara.example', 'devnet', 'msg', now() + interval '5 minutes')$$,
  '23505', null, 'challenge nonces are unique');
update public.wallet_auth_challenges set consumed_at = now()
  where nonce = 'PGTAP-NONCE' and consumed_at is null;
do $$
declare v_replayed integer;
begin
  update public.wallet_auth_challenges set consumed_at = now()
  where nonce = 'PGTAP-NONCE' and consumed_at is null;
  get diagnostics v_replayed = row_count;
  create temporary table replay_result as select v_replayed as n;
end $$;
select is(
  (select n from replay_result),
  0, 'a consumed nonce cannot be consumed again (atomic single-use)');
select throws_ok(
  format($f$insert into public.wallet_sessions (account_id, token_hash, expires_at)
          values ('%s', 'RAW-TOKEN-NOT-A-HASH', now() + interval '30 days')$f$,
         (select alice from fixture)),
  '23514', null, 'session tokens must be stored as SHA-256 hashes');

-- ----- onboarding as alice (22–27) ------------------------------------------
select pg_temp.impersonate((select alice from fixture));
select is(
  (public.complete_onboarding('Alice',
    '{"version":1,"bodyVariant":"traveler","skinTone":"tone-honey","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb
  )) ->> 'status',
  'complete', 'atomic onboarding completes for alice');
select matches(
  (select code from public.referral_codes where is_active),
  '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$',
  'a random referral code was generated from the unambiguous alphabet');
select is(
  (public.complete_onboarding('AliceAgain',
    '{"version":1,"bodyVariant":"traveler","skinTone":"tone-honey","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb
  )) ->> 'status',
  'already-complete', 'onboarding retry is idempotent');
select pg_temp.as_service();
select is(
  (select count(*) from public.profiles), 1::bigint,
  'exactly one profile exists after retrying onboarding');
select is(
  (select onboarding_status from public.player_accounts
   where id = (select alice from fixture)),
  'complete', 'the account is marked complete only after all records exist');

-- ----- onboarding as bob: reserved, collision, appearance, attribution -----
select pg_temp.impersonate((select bob from fixture));
select throws_ok(
  $$select public.complete_onboarding('ADMIN',
    '{"version":1,"bodyVariant":"traveler","skinTone":"tone-honey","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb)$$,
  'P0001', 'username_reserved', 'reserved usernames are rejected');
select throws_ok(
  $$select public.complete_onboarding('ALICE',
    '{"version":1,"bodyVariant":"sturdy","skinTone":"tone-umber","hairStyle":"tied","hairColor":"hair-black","outfitPalette":"outfit-rust","accentColor":"accent-sky"}'::jsonb)$$,
  'P0003', 'username_taken', 'username uniqueness is case-insensitive');
select throws_ok(
  $$select public.complete_onboarding('Bob',
    '{"version":1,"bodyVariant":"sturdy","skinTone":"#ff0000","hairStyle":"tied","hairColor":"hair-black","outfitPalette":"outfit-rust","accentColor":"accent-sky"}'::jsonb)$$,
  'P0005', 'appearance_invalid', 'unknown appearance identifiers are rejected');
select pg_temp.as_service();
select is(
  (select count(*) from public.profiles
   where account_id = (select bob from fixture)),
  0::bigint, 'failed onboarding rolled back atomically (no partial rows)');
select pg_temp.impersonate((select bob from fixture));
select is(
  (public.complete_onboarding('Bob',
    '{"version":1,"bodyVariant":"sturdy","skinTone":"tone-umber","hairStyle":"tied","hairColor":"hair-black","outfitPalette":"outfit-rust","accentColor":"accent-sky"}'::jsonb,
    null, null
  )) ->> 'status',
  'complete', 'bob onboards without an attribution code');
select pg_temp.as_service();
select is(
  (select count(*) from public.referral_attributions), 0::bigint,
  'no attribution without a captured code');
select throws_ok(
  format($f$insert into public.referral_attributions
          (referred_account_id, referrer_account_id, code, captured_at)
        values ('%1$s', '%1$s',
                (select code from public.referral_codes where account_id = '%1$s' and is_active),
                now())$f$,
         (select alice from fixture)),
  '23514', null, 'self-referral is rejected by constraint');

-- ----- attribution uniqueness (34–35) ---------------------------------------
insert into public.referral_attributions
  (referred_account_id, referrer_account_id, code, captured_at)
values ((select bob from fixture), (select alice from fixture),
        (select code from public.referral_codes
         where account_id = (select alice from fixture) and is_active),
        now());
select pg_temp.impersonate((select alice from fixture));
select is(
  (public.get_referral_overview()) ->> 'referralCount', '1',
  'the referral count is backed by the real attribution row');
select pg_temp.as_service();
select throws_ok(
  format($f$insert into public.referral_attributions
          (referred_account_id, referrer_account_id, code, captured_at)
        values ('%s', '%s',
                (select code from public.referral_codes
                 where account_id = '%s' and is_active), now())$f$,
         (select bob from fixture), (select alice from fixture),
         (select alice from fixture)),
  '23505', null, 'a second attribution for the same account is rejected');

-- ----- referral code change: cooldowns, history, reservation (36–39) --------
select pg_temp.impersonate((select alice from fixture));
select is(
  (public.change_referral_code('MARKYYESTER')) ->> 'referralCode',
  'MARKYYESTER', 'custom referral code claim works (uppercased)');
select throws_ok(
  $$select public.change_referral_code('SECONDTRY')$$,
  'P0008', 'referral_cooldown', 'referral cooldown is server-enforced');
-- Stash alice's historical code with service privileges: bob's RLS view
-- cannot see her history, exactly like production.
select pg_temp.as_service();
create temporary table stash as
  select old_code from public.referral_code_history limit 1;
grant select on stash to authenticated;
select pg_temp.impersonate((select bob from fixture));
select throws_ok(
  format($f$select public.change_referral_code('%s')$f$,
    (select old_code from stash)),
  'P0012', 'referral_taken', 'historical codes remain reserved');
select pg_temp.impersonate((select alice from fixture));
select throws_ok(
  $$select public.change_username('AliceTwo') , public.change_username('AliceThree')$$,
  'P0007', 'username_cooldown', 'username cooldown is server-enforced');

-- ----- two-account isolation under RLS (40–44) -------------------------------
select is((select count(*) from public.profiles), 1::bigint,
  'alice reads only her own profile under RLS');
select is((select count(*) from public.player_accounts), 1::bigint,
  'alice reads only her own account row under RLS');
select throws_ok(
  $$insert into public.account_audit_events (account_id, event_type)
    values ((select account_id from public.profiles limit 1), 'username_changed')$$,
  '42501', null, 'clients cannot insert audit events');
select throws_ok(
  $$select count(*) from public.wallet_sessions$$,
  '42501', null, 'clients cannot read wallet sessions');
select throws_ok(
  $$select public.register_wallet_account('Vote111111111111111111111111111111111111111', 'devnet')$$,
  '42501', null, 'clients cannot execute register_wallet_account');

-- ----- anon surface (45–46) ---------------------------------------------------
select pg_temp.as_service();
select set_config('role', 'anon', true);
select ok(public.resolve_referral_code('MARKYYESTER'),
  'anon may resolve a referral code to a boolean');
select throws_ok(
  $$select count(*) from public.profiles$$,
  '42501', null, 'anon cannot read profiles');

select * from finish();
rollback;
