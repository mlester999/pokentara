-- Local behavioral verification of the Phase 3 multiplayer-world migration
-- (plain SQL mirror of the pgTAP suite; every failed expectation raises).
--
-- Service-side operations run as the table owner (postgres), exactly like
-- the hosted service role which bypasses RLS; player contexts run as
-- `authenticated` with JWT claims. No real player data is involved.
\set ON_ERROR_STOP on

create temporary table p3_accounts (name text primary key, id uuid, public_id uuid);

-- P1) public_id: backfilled, non-null, unique ------------------------------
do $$
declare v jsonb; v2 jsonb; v_pub uuid; v_pub2 uuid;
begin
  v := public.register_wallet_account('BPFLoaderUpgradeab1e11111111111111111111111', 'devnet');
  v2 := public.register_wallet_account('SysvarRent111111111111111111111111111111111', 'devnet');
  select public_id into v_pub from public.player_accounts
    where id = (v ->> 'accountId')::uuid;
  select public_id into v_pub2 from public.player_accounts
    where id = (v2 ->> 'accountId')::uuid;
  if v_pub is null or v_pub2 is null then raise exception 'P1 failed: public_id null'; end if;
  if v_pub = v_pub2 then raise exception 'P1b failed: public_id not unique'; end if;
  if v_pub = (v ->> 'accountId')::uuid then
    raise exception 'P1c failed: public_id equals the internal account id';
  end if;
  insert into p3_accounts values ('carol', (v ->> 'accountId')::uuid, v_pub);
  insert into p3_accounts values ('dave', (v2 ->> 'accountId')::uuid, v_pub2);
  raise notice 'P1 ok: public ids backfilled, unique, distinct from account ids';
end $$;

-- P2) player_world_states: service-role upsert works -----------------------
do $$
declare v_carol uuid;
begin
  select id into v_carol from p3_accounts where name = 'carol';
  insert into public.player_world_states
    (account_id, map_id, position_x, position_y, facing, saved_reason)
  values (v_carol, 'dawnroot-crossing', 264, 232, 's', 'checkpoint');
  update public.player_world_states
    set map_id = 'dawnroot-lodge', position_x = 100, position_y = 120,
        facing = 'n', saved_reason = 'transition'
    where account_id = v_carol;
  if (select map_id from public.player_world_states where account_id = v_carol)
      <> 'dawnroot-lodge' then
    raise exception 'P2 failed: world state update did not land';
  end if;
  raise notice 'P2 ok: service world-state upsert';
end $$;

-- P3) player_world_states constraints: map, coordinates, facing ------------
do $$
declare v_dave uuid;
begin
  select id into v_dave from p3_accounts where name = 'dave';
  begin
    insert into public.player_world_states (account_id, map_id, position_x, position_y)
    values (v_dave, 'mon-arena', 10, 10);
    raise exception 'P3 failed: unknown map accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.player_world_states (account_id, map_id, position_x, position_y)
    values (v_dave, 'dawnroot-crossing', 'NaN'::double precision, 10);
    raise exception 'P3b failed: NaN coordinate accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.player_world_states (account_id, map_id, position_x, position_y)
    values (v_dave, 'dawnroot-crossing', 10, 'Infinity'::double precision);
    raise exception 'P3c failed: infinite coordinate accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.player_world_states (account_id, map_id, position_x, position_y, facing)
    values (v_dave, 'dawnroot-crossing', 10, 10, 'up');
    raise exception 'P3d failed: invalid facing accepted';
  exception when check_violation then null;
  end;
  raise notice 'P3 ok: world-state constraints reject bad data';
end $$;

-- P4) RLS: players read only their own world state, and cannot write -------
select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from p3_accounts where name = 'carol';
set role authenticated;
do $$
declare v_count integer; v_other integer;
begin
  select count(*) into v_count from public.player_world_states;
  if v_count <> 1 then
    raise exception 'P4 failed: expected exactly own row, saw %', v_count;
  end if;
  begin
    update public.player_world_states set position_x = 99999;
    raise exception 'P4b failed: authenticated update was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.player_world_states;
    raise exception 'P4c failed: authenticated delete was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.player_world_states (account_id, map_id, position_x, position_y)
    values ((select id from p3_accounts where name = 'carol'), 'dawnroot-crossing', 1, 1);
    raise exception 'P4d failed: authenticated insert was allowed';
  exception when insufficient_privilege then null;
  end;
  raise notice 'P4 ok: world-state RLS read-own-row only, no client writes';
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- P5) chat_messages: server-only in both directions -------------------------
do $$
declare v_carol uuid; v_pub uuid;
begin
  select id, public_id into v_carol, v_pub from p3_accounts where name = 'carol';
  insert into public.chat_messages
    (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
  values (1, v_carol, v_pub, 'Carol', 'world', 'hello from the service path');
  insert into public.chat_messages
    (channel_id, map_id, account_id, public_sender_id, username_snapshot, scope, message_text)
  values (1, 'dawnroot-crossing', v_carol, v_pub, 'Carol', 'nearby', 'psst');
  begin
    insert into public.chat_messages
      (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
    values (1, v_carol, v_pub, 'Carol', 'nearby', 'nearby without a map');
    raise exception 'P5 failed: nearby message without map accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.chat_messages
      (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
    values (1, v_carol, v_pub, 'Carol', 'world', repeat('x', 301));
    raise exception 'P5b failed: 301-character message accepted';
  exception when check_violation then null;
  end;
  raise notice 'P5 ok: chat service inserts + constraints';
end $$;

select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from p3_accounts where name = 'carol';
set role authenticated;
do $$
begin
  begin
    perform count(*) from public.chat_messages;
    raise exception 'P6 failed: authenticated could read chat_messages directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chat_messages
      (channel_id, account_id, public_sender_id, username_snapshot, scope, message_text)
    values (1, (select id from p3_accounts where name = 'carol'),
            (select public_id from p3_accounts where name = 'carol'),
            'Carol', 'world', 'forged direct insert');
    raise exception 'P6b failed: authenticated chat insert was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fn_prune_chat_messages(14);
    raise exception 'P6c failed: authenticated could run the prune function';
  exception when insufficient_privilege then null;
  end;
  raise notice 'P6 ok: chat_messages is server-only in both directions';
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- P7) retention pruning ------------------------------------------------------
do $$
declare v_deleted integer; v_remaining integer;
begin
  update public.chat_messages set created_at = now() - interval '20 days'
  where message_text = 'psst';
  v_deleted := public.fn_prune_chat_messages(14);
  if v_deleted <> 1 then
    raise exception 'P7 failed: expected 1 pruned message, got %', v_deleted;
  end if;
  select count(*) into v_remaining from public.chat_messages
  where message_text = 'hello from the service path';
  if v_remaining <> 1 then raise exception 'P7b failed: fresh message pruned'; end if;
  begin
    perform public.fn_prune_chat_messages(0);
    raise exception 'P7c failed: invalid retention accepted';
  exception when others then
    if sqlerrm not like '%retention_invalid%' then raise; end if;
  end;
  raise notice 'P7 ok: retention pruning bounded and validated';
end $$;

do $$ begin raise notice 'Phase 3 behavioral tests passed.'; end $$;
