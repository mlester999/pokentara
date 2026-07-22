-- ===========================================================================
-- POKENTARA PHASE 3 — AUTHORITATIVE MULTIPLAYER WORLD STATE
-- ===========================================================================
-- Adds the durable state behind the realtime game server:
--
--   1. player_accounts.public_id — the stable PUBLIC player identifier
--      broadcast to other players. The internal account UUID (auth.uid()
--      / player_accounts.id) never leaves the trusted server boundary.
--   2. player_world_states — one durable authoritative world position per
--      account. Written EXCLUSIVELY by the game server (service role):
--      RLS grants players read-only access to their own row and no write
--      path exists for any client role.
--   3. chat_messages — append-only archive of accepted chat messages,
--      written exclusively by the game server. NO client policies at all:
--      live chat and bounded history flow through the realtime protocol,
--      so even a player's own rows are not directly queryable.
--   4. fn_prune_chat_messages — retention pruning (service-role only).
--      The documented Phase 3 retention is 14 days (CHAT_RETENTION_DAYS).
--
-- Live movement, presence and channel membership are NEVER stored here —
-- the game server owns them in memory; this schema holds only durable
-- checkpoints. No Mon, battle, inventory, GOLD or KENS tables exist.
-- ===========================================================================

-- -------------------------------------------------------------------------
-- 1. Public player identifier.
-- -------------------------------------------------------------------------
alter table public.player_accounts
  add column public_id uuid not null default gen_random_uuid();

create unique index player_accounts_public_id_key
  on public.player_accounts (public_id);

-- -------------------------------------------------------------------------
-- 2. Durable authoritative world position (server-only mutation).
--    Coordinate checks reject NaN and infinities (NaN compares greater
--    than any number in PostgreSQL, so `<=` fails it; infinities fall
--    outside the closed range). Valid map ids are a closed set — future
--    maps arrive with their own migration.
-- -------------------------------------------------------------------------
create table public.player_world_states (
  account_id uuid primary key references public.player_accounts (id) on delete cascade,
  map_id text not null
    check (map_id in ('dawnroot-crossing', 'dawnroot-lodge')),
  position_x double precision not null
    check (position_x >= -100000 and position_x <= 100000),
  position_y double precision not null
    check (position_y >= -100000 and position_y <= 100000),
  facing text not null default 's'
    check (facing in ('n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw')),
  state_version integer not null default 1 check (state_version >= 1),
  saved_reason text not null default 'unknown'
    check (saved_reason in
      ('transition', 'channel-switch', 'disconnect', 'checkpoint', 'shutdown', 'unknown')),
  saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger player_world_states_set_updated_at
  before update on public.player_world_states
  for each row execute function public.tg_set_updated_at();

-- -------------------------------------------------------------------------
-- 3. Chat archive (append-only, server-only).
-- -------------------------------------------------------------------------
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id integer not null check (channel_id >= 1),
  map_id text
    check (map_id is null or map_id in ('dawnroot-crossing', 'dawnroot-lodge')),
  account_id uuid not null references public.player_accounts (id) on delete cascade,
  public_sender_id uuid not null,
  username_snapshot text not null
    check (char_length(username_snapshot) between 1 and 32),
  scope text not null check (scope in ('world', 'nearby')),
  message_text text not null
    check (char_length(message_text) between 1 and 300),
  moderation_status text not null default 'visible'
    check (moderation_status in ('visible', 'hidden', 'removed')),
  metadata_version integer not null default 1 check (metadata_version >= 1),
  created_at timestamptz not null default now(),
  -- Nearby messages always carry their map context.
  constraint chat_messages_nearby_has_map
    check (scope <> 'nearby' or map_id is not null)
);

create index chat_messages_channel_created
  on public.chat_messages (channel_id, created_at desc);
create index chat_messages_account_created
  on public.chat_messages (account_id, created_at desc);
create index chat_messages_created
  on public.chat_messages (created_at);

-- -------------------------------------------------------------------------
-- Row Level Security. player_world_states: read-your-own-row only; no
-- client write policies exist, so the browser cannot forge position.
-- chat_messages: RLS enabled with NO policies — server-only in both
-- directions.
-- -------------------------------------------------------------------------
alter table public.player_world_states enable row level security;
alter table public.chat_messages enable row level security;

create policy player_world_states_select_own on public.player_world_states
  for select to authenticated using (account_id = (select auth.uid()));

-- Default grants on new tables must be tightened exactly like Phase 2.
revoke all on public.player_world_states from anon;
revoke insert, update, delete on public.player_world_states from authenticated;
revoke all on public.chat_messages from anon;
revoke all on public.chat_messages from authenticated;

-- -------------------------------------------------------------------------
-- 4. Chat retention pruning. Service-role only; the worker (or a manual
--    owner task) invokes it. Documented Phase 3 retention: 14 days.
-- -------------------------------------------------------------------------
create or replace function public.fn_prune_chat_messages(p_retention_days integer default 14)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer;
begin
  if p_retention_days is null or p_retention_days < 1 or p_retention_days > 365 then
    raise exception 'retention_invalid';
  end if;
  delete from public.chat_messages
  where created_at < now() - make_interval(days => p_retention_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.fn_prune_chat_messages(integer)
  from public, anon, authenticated;
