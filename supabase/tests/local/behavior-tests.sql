-- Local behavioral verification of the Phase 2 wallet-identity migration
-- (plain SQL mirror of the pgTAP suite; every failed expectation raises).
--
-- Wallet addresses below are well-known valid 32-byte base58 strings; no
-- real user wallets are involved. Service-side operations run as the
-- table owner (postgres), exactly like the hosted service role which
-- bypasses RLS; user contexts run as `authenticated` with JWT claims.
\set ON_ERROR_STOP on

create temporary table accounts (name text primary key, id uuid, address text);

-- W1/W2) register_wallet_account: create, then get-or-create convergence ----
do $$
declare v jsonb; v2 jsonb; v3 jsonb;
begin
  v := public.register_wallet_account('So11111111111111111111111111111111111111112', 'devnet');
  if (v ->> 'created')::boolean is not true then raise exception 'W1 failed: %', v; end if;
  if (v ->> 'onboardingStatus') <> 'pending' then raise exception 'W1b failed: %', v; end if;
  insert into accounts values
    ('alice', (v ->> 'accountId')::uuid, 'So11111111111111111111111111111111111111112');

  v2 := public.register_wallet_account('So11111111111111111111111111111111111111112', 'devnet');
  if (v2 ->> 'created')::boolean then raise exception 'W2 failed: created twice'; end if;
  if (v2 ->> 'accountId') <> (v ->> 'accountId') then
    raise exception 'W2b failed: same wallet produced a different account';
  end if;

  v3 := public.register_wallet_account('11111111111111111111111111111111', 'devnet');
  if (v3 ->> 'accountId') = (v ->> 'accountId') then
    raise exception 'W3 failed: different wallet reused an account';
  end if;
  insert into accounts values
    ('bob', (v3 ->> 'accountId')::uuid, '11111111111111111111111111111111');
  raise notice 'W1-W3 ok: wallet get-or-create + distinct accounts per wallet';
end $$;

-- W4) wallet constraints: global uniqueness, one primary, address format ----
do $$
declare v_alice uuid;
begin
  select id into v_alice from accounts where name = 'alice';
  begin
    insert into public.account_wallets (account_id, network, wallet_address)
    values ((select id from accounts where name = 'bob'), 'devnet',
            'So11111111111111111111111111111111111111112');
    raise exception 'W4 failed: one wallet joined two accounts';
  exception when unique_violation then null;
  end;
  begin
    insert into public.account_wallets (account_id, network, wallet_address)
    values (v_alice, 'devnet', 'Vote111111111111111111111111111111111111111');
    raise exception 'W5 failed: second primary wallet accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.account_wallets (account_id, network, wallet_address, is_primary)
    values (v_alice, 'devnet', 'not-base58-0OIl', false);
    raise exception 'W6 failed: malformed address accepted';
  exception when check_violation then null;
  end;
  if (select count(*) from public.account_audit_events
      where account_id = v_alice
        and event_type in ('account_created', 'wallet_verified')) <> 2 then
    raise exception 'W7 failed: registration audit events missing';
  end if;
  raise notice 'W4-W7 ok: wallet uniqueness, single primary, format check, audit';
end $$;

-- W8) challenge nonce single-use semantics + session token hashing ----------
do $$
declare v_consumed integer;
begin
  insert into public.wallet_auth_challenges
    (wallet_address, nonce, origin, network, message, expires_at)
  values ('So11111111111111111111111111111111111111112', 'NONCE-1',
          'https://pokentara.example', 'devnet', 'msg', now() + interval '5 minutes');
  begin
    insert into public.wallet_auth_challenges
      (wallet_address, nonce, origin, network, message, expires_at)
    values ('So11111111111111111111111111111111111111112', 'NONCE-1',
            'https://pokentara.example', 'devnet', 'msg', now() + interval '5 minutes');
    raise exception 'W8 failed: duplicate nonce accepted';
  exception when unique_violation then null;
  end;

  -- Atomic consume: first attempt wins, the replay updates zero rows.
  update public.wallet_auth_challenges set consumed_at = now()
  where nonce = 'NONCE-1' and consumed_at is null;
  get diagnostics v_consumed = row_count;
  if v_consumed <> 1 then raise exception 'W9 failed: first consume affected %', v_consumed; end if;
  update public.wallet_auth_challenges set consumed_at = now()
  where nonce = 'NONCE-1' and consumed_at is null;
  get diagnostics v_consumed = row_count;
  if v_consumed <> 0 then raise exception 'W9b failed: replay consumed the nonce again'; end if;

  insert into public.wallet_sessions (account_id, token_hash, expires_at)
  values ((select id from accounts where name = 'alice'), repeat('a', 64),
          now() + interval '30 days');
  begin
    insert into public.wallet_sessions (account_id, token_hash, expires_at)
    values ((select id from accounts where name = 'bob'), repeat('a', 64),
            now() + interval '30 days');
    raise exception 'W10 failed: duplicate session hash accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.wallet_sessions (account_id, token_hash, expires_at)
    values ((select id from accounts where name = 'bob'), 'RAW-TOKEN-NOT-A-HASH',
            now() + interval '30 days');
    raise exception 'W11 failed: non-hash session token accepted';
  exception when check_violation then null;
  end;
  raise notice 'W8-W11 ok: nonce single-use, atomic consume, hashed session tokens';
end $$;

grant select on accounts to authenticated;

-- 1) Onboarding happy path as alice ---------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from accounts where name = 'alice';
set role authenticated;
do $$
declare v jsonb;
begin
  v := public.complete_onboarding(
    'Alice',
    '{"version":1,"bodyVariant":"traveler","skinTone":"tone-honey","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb);
  if v ->> 'status' <> 'complete' then raise exception 'T1 failed: %', v; end if;
  if (v ->> 'referralCode') !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$' then
    raise exception 'T1b failed: bad code %', v ->> 'referralCode';
  end if;
  raise notice 'T1 ok: onboarding complete, code %', v ->> 'referralCode';
end $$;

-- 2) Idempotent retry -------------------------------------------------------
do $$
declare v jsonb;
begin
  v := public.complete_onboarding(
    'AliceAgain',
    '{"version":1,"bodyVariant":"traveler","skinTone":"tone-honey","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb);
  if v ->> 'status' <> 'already-complete' then raise exception 'T2 failed: %', v; end if;
  if (v ->> 'referralCode') is null then raise exception 'T2f failed: retry lost the code'; end if;
  raise notice 'T2 ok: retry idempotent (existing code returned)';
end $$;

reset role;
select set_config('request.jwt.claims', '', false);
do $$
begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'T2b failed'; end if;
  if (select count(*) from public.player_characters) <> 1 then raise exception 'T2c failed'; end if;
  if (select count(*) from public.referral_codes where is_active) <> 1 then raise exception 'T2d failed'; end if;
  if (select count(*) from public.account_audit_events where event_type = 'onboarding_completed') <> 1 then raise exception 'T2e failed'; end if;
  if (select onboarding_status from public.player_accounts
      where id = (select id from accounts where name = 'alice')) <> 'complete' then
    raise exception 'T2g failed: account not marked complete';
  end if;
  raise notice 'T2b-g ok: exactly one profile/character/code/audit row + completion';
end $$;

-- 3) Reserved username rejected atomically (bob) ----------------------------
select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from accounts where name = 'bob';
set role authenticated;
do $$
begin
  begin
    perform public.complete_onboarding(
      'ADMIN',
      '{"version":1,"bodyVariant":"traveler","skinTone":"tone-honey","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb);
    raise exception 'T3 failed: reserved username accepted';
  exception when others then
    if sqlerrm <> 'username_reserved' then raise; end if;
  end;
  raise notice 'T3 ok: reserved username rejected';
end $$;

-- 4) Invalid appearance rejected -------------------------------------------
do $$
begin
  begin
    perform public.complete_onboarding(
      'Bob',
      '{"version":1,"bodyVariant":"traveler","skinTone":"#ff0000","hairStyle":"crop","hairColor":"hair-brown","outfitPalette":"outfit-teal","accentColor":"accent-gold"}'::jsonb);
    raise exception 'T4 failed: invalid appearance accepted';
  exception when others then
    if sqlerrm <> 'appearance_invalid' then raise; end if;
  end;
  raise notice 'T4 ok: unknown appearance id rejected';
end $$;

-- 5) Atomic rollback left no partial bob rows -------------------------------
reset role;
select set_config('request.jwt.claims', '', false);
do $$
declare v_bob uuid;
begin
  select id into v_bob from accounts where name = 'bob';
  if exists (select 1 from public.profiles where account_id = v_bob) then
    raise exception 'T5 failed: partial profile row';
  end if;
  if exists (select 1 from public.player_characters where account_id = v_bob) then
    raise exception 'T5b failed: partial character row';
  end if;
  if exists (select 1 from public.referral_codes where account_id = v_bob) then
    raise exception 'T5c failed: partial code row';
  end if;
  if (select onboarding_status from public.player_accounts where id = v_bob) <> 'pending' then
    raise exception 'T5d failed: completion leaked through a failed onboarding';
  end if;
  raise notice 'T5 ok: failed onboarding rolled back atomically';
end $$;

-- 6) Case-insensitive collision + successful onboarding with attribution ----
-- The captured code is supplied by the trusted API gateway, not read by the
-- client — stash it as superuser first, exactly like the API would know it.
create temporary table alice_code as
  select code from public.referral_codes
  where account_id = (select id from accounts where name = 'alice') and is_active;
grant select on alice_code to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from accounts where name = 'bob';
set role authenticated;
do $$
declare v jsonb;
begin
  begin
    perform public.complete_onboarding(
      'ALICE',
      '{"version":1,"bodyVariant":"sturdy","skinTone":"tone-umber","hairStyle":"tied","hairColor":"hair-black","outfitPalette":"outfit-rust","accentColor":"accent-sky"}'::jsonb);
    raise exception 'T6 failed: casing collision accepted';
  exception when others then
    if sqlerrm <> 'username_taken' then raise; end if;
  end;
  raise notice 'T6 ok: case-insensitive username collision rejected';

  v := public.complete_onboarding(
    'Bob',
    '{"version":1,"bodyVariant":"sturdy","skinTone":"tone-umber","hairStyle":"tied","hairColor":"hair-black","outfitPalette":"outfit-rust","accentColor":"accent-sky"}'::jsonb,
    lower((select code from alice_code)), now() - interval '1 day');
  if v ->> 'status' <> 'complete' then raise exception 'T6b failed: %', v; end if;
  raise notice 'T6b ok: bob onboarded with captured code (lowercase input normalized)';
end $$;

reset role;
select set_config('request.jwt.claims', '', false);
do $$
begin
  if (select count(*) from public.referral_attributions
      where referred_account_id = (select id from accounts where name = 'bob')
        and referrer_account_id = (select id from accounts where name = 'alice')) <> 1 then
    raise exception 'T7 failed: attribution missing';
  end if;
  if (select count(*) from public.referral_events
      where referred_account_id = (select id from accounts where name = 'bob')
        and status = 'registered') <> 1 then
    raise exception 'T7b failed: registered event missing';
  end if;
  raise notice 'T7 ok: attribution + registered event recorded';
end $$;

-- 8) Self-referral + overwrite constraints (as superuser, direct writes) ----
do $$
declare v_alice_code text; v_alice uuid; v_bob uuid;
begin
  select id into v_alice from accounts where name = 'alice';
  select id into v_bob from accounts where name = 'bob';
  select code into v_alice_code from public.referral_codes
    where account_id = v_alice and is_active;
  begin
    insert into public.referral_attributions
      (referred_account_id, referrer_account_id, code, captured_at)
    values (v_alice, v_alice, v_alice_code, now());
    raise exception 'T8 failed: self-referral accepted';
  exception when check_violation then null;
  end;
  raise notice 'T8 ok: self-referral rejected by constraint';
  begin
    insert into public.referral_attributions
      (referred_account_id, referrer_account_id, code, captured_at)
    values (v_bob, v_alice, v_alice_code, now());
    raise exception 'T9 failed: duplicate attribution accepted';
  exception when unique_violation then null;
  end;
  raise notice 'T9 ok: attribution overwrite rejected';
end $$;

-- 10) Referral code change: reserved, claim, cooldown, history, reservation --
select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from accounts where name = 'alice';
set role authenticated;
do $$
declare v jsonb;
begin
  begin
    perform public.change_referral_code('ADMIN');
    raise exception 'T10 failed: reserved code accepted';
  exception when others then
    if sqlerrm <> 'referral_reserved' then raise; end if;
  end;
  raise notice 'T10 ok: reserved referral code rejected';

  v := public.change_referral_code('markyyester');
  if v ->> 'referralCode' <> 'MARKYYESTER' then raise exception 'T11 failed: %', v; end if;
  raise notice 'T11 ok: custom code normalized to uppercase and claimed';

  begin
    perform public.change_referral_code('SECONDTRY');
    raise exception 'T12 failed: cooldown not enforced';
  exception when others then
    if sqlerrm <> 'referral_cooldown' then raise; end if;
  end;
  raise notice 'T12 ok: 30-day referral cooldown enforced';
end $$;

reset role;
select set_config('request.jwt.claims', '', false);
do $$
declare v_old text;
begin
  select old_code into v_old from public.referral_code_history
    where account_id = (select id from accounts where name = 'alice');
  if v_old is null then raise exception 'T13 failed: history missing'; end if;
  if not public.resolve_referral_code(v_old) then
    raise exception 'T13b failed: historical code does not resolve';
  end if;
  raise notice 'T13 ok: history recorded, old code % still resolves', v_old;
end $$;

-- Stash alice's historical code where bob's RLS-restricted session can read it.
create temporary table stash as
  select old_code from public.referral_code_history
  where account_id = (select id from accounts where name = 'alice');
grant select on stash to authenticated;

select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from accounts where name = 'bob';
set role authenticated;
do $$
begin
  begin
    perform public.change_referral_code((select old_code from stash));
    raise exception 'T14 failed: claimed a historical code';
  exception when others then
    if sqlerrm <> 'referral_taken' then raise; end if;
  end;
  raise notice 'T14 ok: historical codes stay reserved against other accounts';
end $$;
reset role;

-- 15) Username change + cooldown ---------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from accounts where name = 'alice';
set role authenticated;
do $$
declare v jsonb;
begin
  v := public.change_username('AliceTwo');
  if v ->> 'status' <> 'changed' then raise exception 'T15 failed: %', v; end if;
  begin
    perform public.change_username('AliceThree');
    raise exception 'T16 failed: cooldown not enforced';
  exception when others then
    if sqlerrm <> 'username_cooldown' then raise; end if;
  end;
  raise notice 'T15/T16 ok: username change works, cooldown enforced';
end $$;

-- 17) RLS isolation ------------------------------------------------------------
do $$
declare v_alice uuid;
begin
  select id into v_alice from accounts where name = 'alice';
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'T17 failed: alice sees % profiles', (select count(*) from public.profiles);
  end if;
  if (select count(*) from public.player_accounts) <> 1 then
    raise exception 'T17b failed: alice sees other accounts';
  end if;
  if (select count(*) from public.account_wallets) <> 1 then
    raise exception 'T17c failed: alice sees other wallets';
  end if;
  raise notice 'T17 ok: alice sees only her own account/profile/wallet';
  begin
    update public.profiles set username = 'Hacked' where account_id = v_alice;
    raise exception 'T18 failed: direct profile update allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.account_audit_events (account_id, event_type)
    values (v_alice, 'username_changed');
    raise exception 'T19 failed: client inserted audit event';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.referral_code_history (account_id, old_code, new_code, actor_account_id)
    values (v_alice, 'AAA', 'BBB', v_alice);
    raise exception 'T20 failed: client inserted referral history';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.referral_attributions) <> 0 then
    raise exception 'T21 failed: attribution rows readable by client';
  end if;
  begin
    update public.player_characters set hair_style = 'long' where account_id = v_alice;
    raise exception 'T22 failed: direct character update allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.account_wallets set account_id = v_alice where true;
    raise exception 'T22b failed: client reassigned a wallet';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.wallet_sessions;
    raise exception 'T22c failed: client read wallet sessions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.wallet_auth_challenges;
    raise exception 'T22d failed: client read wallet challenges';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.register_wallet_account('Vote111111111111111111111111111111111111111', 'devnet');
    raise exception 'T22e failed: client executed register_wallet_account';
  exception when insufficient_privilege then null;
  end;
  raise notice 'T18-T22 ok: direct writes denied; sessions/challenges/register are server-only';
end $$;

-- 23) Appearance update through the definer function ----------------------------
do $$
declare v jsonb;
begin
  v := public.update_character_appearance(
    '{"version":1,"bodyVariant":"sturdy","skinTone":"tone-ebony","hairStyle":"long","hairColor":"hair-slate","outfitPalette":"outfit-plum","accentColor":"accent-mint"}'::jsonb);
  if v ->> 'status' <> 'updated' then raise exception 'T23 failed: %', v; end if;
  begin
    perform public.update_character_appearance(
      '{"version":1,"bodyVariant":"sturdy","skinTone":"tone-ebony","hairStyle":"mohawk","hairColor":"hair-slate","outfitPalette":"outfit-plum","accentColor":"accent-mint"}'::jsonb);
    raise exception 'T24 failed: invalid id accepted';
  exception when others then
    if sqlerrm <> 'appearance_invalid' then raise; end if;
  end;
  raise notice 'T23/T24 ok: appearance updates validated through the function';
end $$;

-- 25) anon surface ---------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
do $$
begin
  begin
    perform count(*) from public.profiles;
    raise exception 'T25 failed: anon read profiles';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.wallet_sessions;
    raise exception 'T25b failed: anon read wallet sessions';
  exception when insufficient_privilege then null;
  end;
  if not public.resolve_referral_code('MARKYYESTER') then
    raise exception 'T26 failed: anon cannot resolve a valid code';
  end if;
  if public.resolve_referral_code('NOSUCHCODE') then
    raise exception 'T26b failed: invalid code resolved';
  end if;
  begin
    perform public.change_username('AnonName');
    raise exception 'T27 failed: anon executed change_username';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.register_wallet_account('Vote111111111111111111111111111111111111111', 'devnet');
    raise exception 'T27b failed: anon executed register_wallet_account';
  exception when insufficient_privilege then null;
  end;
  raise notice 'T25-T27 ok: anon sees nothing except the boolean code resolver';
end $$;
reset role;

select 'ALL BEHAVIOR TESTS PASSED' as result;
