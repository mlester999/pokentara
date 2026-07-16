-- =========================================================================
-- Pokentara Phase 2 — wallet-identity accounts, profiles, human characters,
-- referrals.
--
-- Identity source: public.player_accounts, established ONLY after the API
-- server cryptographically verifies a signed Solana wallet challenge. No
-- Supabase email Auth, no auth.users dependency, no passwords anywhere.
--
-- RLS identity: the API mints a short-lived JWT with sub = player_accounts.id
-- and role = authenticated (ES256-signed with the Pokentara-owned private
-- key; Supabase verifies it through its imported JWT signing key, exposing
-- only the public portion via JWKS), so
-- auth.uid() is the internal account id on every policy. Server-only tables
-- (challenges, sessions) have RLS enabled with NO policies — only the
-- service role touches them. Every user-facing mutation flows through a
-- SECURITY DEFINER function keyed on auth.uid(); client-provided account
-- ids are never trusted.
-- =========================================================================

create extension if not exists pgcrypto with schema extensions;

-- -------------------------------------------------------------------------
-- Reserved names (usernames and referral codes). Seeded here so the
-- database rejects reserved claims even if an application check is bypassed.
-- -------------------------------------------------------------------------
create table public.reserved_names (
  kind text not null check (kind in ('username', 'referral_code')),
  name text not null,
  primary key (kind, name)
);

insert into public.reserved_names (kind, name) values
  ('username', 'admin'), ('username', 'administrator'), ('username', 'mod'),
  ('username', 'moderator'), ('username', 'staff'), ('username', 'support'),
  ('username', 'system'), ('username', 'official'), ('username', 'pokentara'),
  ('username', 'kens'), ('username', 'gold'), ('username', 'null'),
  ('username', 'undefined'), ('username', 'everyone'), ('username', 'here'),
  ('username', 'developer'), ('username', 'owner'), ('username', 'security'),
  ('referral_code', 'ADMIN'), ('referral_code', 'ADMINISTRATOR'),
  ('referral_code', 'MOD'), ('referral_code', 'MODERATOR'),
  ('referral_code', 'STAFF'), ('referral_code', 'SUPPORT'),
  ('referral_code', 'SYSTEM'), ('referral_code', 'OFFICIAL'),
  ('referral_code', 'POKENTARA'), ('referral_code', 'KENS'),
  ('referral_code', 'GOLD'), ('referral_code', 'NULL'),
  ('referral_code', 'UNDEFINED'), ('referral_code', 'LOGIN'),
  ('referral_code', 'SIGNUP'), ('referral_code', 'REGISTER'),
  ('referral_code', 'AUTH'), ('referral_code', 'API'),
  ('referral_code', 'OWNER'), ('referral_code', 'DEVELOPER'),
  ('referral_code', 'SECURITY');

-- -------------------------------------------------------------------------
-- Internal Pokentara account identity. Rows are created exclusively by the
-- trusted API (service role) after wallet-signature verification.
-- -------------------------------------------------------------------------
create table public.player_accounts (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'active' check (status in ('active')),
  onboarding_status text not null default 'pending'
    check (onboarding_status in ('pending', 'complete')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_authenticated_at timestamptz
);

-- -------------------------------------------------------------------------
-- Verified wallet identities. One wallet address belongs to exactly one
-- account, forever (base58 is case-sensitive; the canonical form IS the
-- validated address string). The schema supports multiple wallets per
-- account later; the current version enforces exactly one primary.
-- -------------------------------------------------------------------------
create table public.account_wallets (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.player_accounts (id) on delete cascade,
  chain text not null default 'solana' check (chain = 'solana'),
  network text not null check (network in ('mainnet-beta', 'devnet', 'testnet')),
  wallet_address text not null check (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  -- Canonical comparison form. For Solana this equals the exact validated
  -- base58 string; the column exists so future chains with case-insensitive
  -- addresses use the same uniqueness machinery.
  wallet_address_normalized text generated always as (wallet_address) stored,
  is_primary boolean not null default true,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- A wallet key is one account, regardless of network.
create unique index account_wallets_address_key
  on public.account_wallets (chain, wallet_address_normalized);
create unique index account_wallets_one_primary_per_account
  on public.account_wallets (account_id)
  where is_primary;

-- -------------------------------------------------------------------------
-- Server-only authentication tables. RLS is enabled with NO policies:
-- exclusively the service role reads or writes them.
-- -------------------------------------------------------------------------
create table public.wallet_auth_challenges (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null check (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  nonce text not null unique,
  origin text not null,
  chain text not null default 'solana' check (chain = 'solana'),
  network text not null check (network in ('mainnet-beta', 'devnet', 'testnet')),
  message text not null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create index wallet_auth_challenges_expiry on public.wallet_auth_challenges (expires_at);

create table public.wallet_sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.player_accounts (id) on delete cascade,
  -- SHA-256 hex of the opaque session token; the raw token exists only in
  -- the player's HttpOnly cookie and is never stored or logged.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index wallet_sessions_account on public.wallet_sessions (account_id);

-- -------------------------------------------------------------------------
-- Profiles: one per account. Username display casing is preserved;
-- uniqueness is enforced on the generated lowercase form.
-- -------------------------------------------------------------------------
create table public.profiles (
  account_id uuid primary key references public.player_accounts (id) on delete cascade,
  username text not null,
  username_normalized text generated always as (lower(username)) stored,
  username_changed_at timestamptz,
  referral_code_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (
    username ~ '^[A-Za-z0-9_]{3,16}$'
    and username !~ '^_'
    and username !~ '_$'
    and username !~ '__'
  )
);

create unique index profiles_username_normalized_key
  on public.profiles (username_normalized);

-- -------------------------------------------------------------------------
-- Human characters: exactly one per account, appearance as validated
-- versioned identifiers only (no paths, no URLs, no free-form colors).
-- -------------------------------------------------------------------------
create table public.player_characters (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references public.player_accounts (id) on delete cascade,
  appearance_version integer not null check (appearance_version = 1),
  body_variant text not null check (body_variant in ('traveler', 'sturdy')),
  skin_tone text not null check (skin_tone in (
    'tone-porcelain', 'tone-sand', 'tone-honey',
    'tone-amber', 'tone-umber', 'tone-ebony')),
  hair_style text not null check (hair_style in ('crop', 'fringe', 'tied', 'long')),
  hair_color text not null check (hair_color in (
    'hair-black', 'hair-brown', 'hair-chestnut',
    'hair-blond', 'hair-copper', 'hair-slate')),
  outfit_palette text not null check (outfit_palette in (
    'outfit-teal', 'outfit-rust', 'outfit-moss',
    'outfit-plum', 'outfit-sand', 'outfit-slate')),
  accent_color text not null check (accent_color in (
    'accent-gold', 'accent-coral', 'accent-sky',
    'accent-lilac', 'accent-mint', 'accent-ash')),
  initial_map_id text not null default 'dawnroot-crossing'
    check (initial_map_id = 'dawnroot-crossing'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -------------------------------------------------------------------------
-- Referral codes. Every code ever claimed stays a row forever (the primary
-- key keeps historical codes reserved); exactly one row per account is
-- active. Chosen product behavior, tested below: historical codes continue
-- to resolve to their original owner.
-- -------------------------------------------------------------------------
create table public.referral_codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,12}$'),
  account_id uuid not null references public.player_accounts (id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index referral_codes_one_active_per_account
  on public.referral_codes (account_id)
  where is_active;

create table public.referral_code_history (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.player_accounts (id) on delete cascade,
  old_code text not null,
  new_code text not null,
  actor_account_id uuid not null,
  created_at timestamptz not null default now()
);

-- One attribution per referred account (primary key), never self-referred.
create table public.referral_attributions (
  referred_account_id uuid primary key
    references public.player_accounts (id) on delete cascade,
  referrer_account_id uuid not null references public.player_accounts (id) on delete cascade,
  code text not null references public.referral_codes (code),
  captured_at timestamptz not null,
  registered_at timestamptz not null default now(),
  constraint referral_no_self check (referred_account_id <> referrer_account_id)
);

-- Phase 2 statuses only: no qualification or reward engine exists.
create table public.referral_events (
  id uuid primary key default gen_random_uuid(),
  code text,
  referred_account_id uuid,
  status text not null check (status in ('captured', 'registered', 'rejected')),
  detail text,
  created_at timestamptz not null default now()
);

create table public.account_audit_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.player_accounts (id) on delete cascade,
  event_type text not null check (event_type in (
    'account_created', 'wallet_verified', 'onboarding_completed',
    'username_changed', 'referral_code_changed', 'all_sessions_signed_out')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- -------------------------------------------------------------------------
-- updated_at maintenance.
-- -------------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger player_accounts_set_updated_at
  before update on public.player_accounts
  for each row execute function public.tg_set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.tg_set_updated_at();

create trigger player_characters_set_updated_at
  before update on public.player_characters
  for each row execute function public.tg_set_updated_at();

-- -------------------------------------------------------------------------
-- Row Level Security. Default posture: everything denied; users may read
-- only their own rows; every write flows through a definer function or the
-- server-only service role. Challenge and session tables have NO policies.
-- -------------------------------------------------------------------------
alter table public.reserved_names enable row level security;
alter table public.player_accounts enable row level security;
alter table public.account_wallets enable row level security;
alter table public.wallet_auth_challenges enable row level security;
alter table public.wallet_sessions enable row level security;
alter table public.profiles enable row level security;
alter table public.player_characters enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referral_code_history enable row level security;
alter table public.referral_attributions enable row level security;
alter table public.referral_events enable row level security;
alter table public.account_audit_events enable row level security;

create policy player_accounts_select_own on public.player_accounts
  for select to authenticated using (id = (select auth.uid()));

create policy account_wallets_select_own on public.account_wallets
  for select to authenticated using (account_id = (select auth.uid()));

create policy profiles_select_own on public.profiles
  for select to authenticated using (account_id = (select auth.uid()));

create policy player_characters_select_own on public.player_characters
  for select to authenticated using (account_id = (select auth.uid()));

create policy referral_codes_select_own on public.referral_codes
  for select to authenticated using (account_id = (select auth.uid()));

create policy referral_code_history_select_own on public.referral_code_history
  for select to authenticated using (account_id = (select auth.uid()));

create policy account_audit_events_select_own on public.account_audit_events
  for select to authenticated using (account_id = (select auth.uid()));

-- referral_attributions, referral_events, wallet_auth_challenges and
-- wallet_sessions: no client policies at all. Referral counts are exposed
-- through get_referral_overview() so referred players' ids never leak, and
-- session/challenge state belongs exclusively to the trusted server.

-- Tighten table privileges: authenticated may only select (RLS narrows the
-- rows); anon touches nothing. All writes go through definer functions or
-- the server-side service role.
revoke all on all tables in schema public from anon;
revoke insert, update, delete on all tables in schema public from authenticated;
revoke all on public.wallet_auth_challenges from authenticated;
revoke all on public.wallet_sessions from authenticated;

-- -------------------------------------------------------------------------
-- Helpers (not exposed): reserved-name checks and code generation.
-- -------------------------------------------------------------------------
create or replace function public.fn_is_reserved(p_kind text, p_name text)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.reserved_names
    where kind = p_kind and name = case
      when p_kind = 'username' then lower(p_name)
      else upper(p_name)
    end
  );
$$;

-- Cryptographically random default code over the unambiguous 32-character
-- alphabet (no I, O, 0, 1). One byte masked to 5 bits per character: uniform.
create or replace function public.fn_generate_referral_code()
returns text
language plpgsql
volatile
set search_path = public, extensions, pg_temp
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
begin
  v_bytes := extensions.gen_random_bytes(7);
  v_code := '';
  for i in 0..6 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) & 31) + 1, 1);
  end loop;
  return v_code;
end;
$$;

revoke execute on function public.fn_is_reserved(text, text) from public, anon, authenticated;
revoke execute on function public.fn_generate_referral_code() from public, anon, authenticated;

-- -------------------------------------------------------------------------
-- register_wallet_account: SERVER-ONLY (service role). Get-or-create the
-- account for a wallet address whose ownership the API has just verified
-- cryptographically. Concurrency-safe: simultaneous first logins with the
-- same wallet converge on one account through the unique address index.
-- -------------------------------------------------------------------------
create or replace function public.register_wallet_account(
  p_wallet_address text,
  p_network text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_wallet public.account_wallets%rowtype;
  v_account uuid;
  v_created boolean := false;
begin
  select * into v_wallet
  from public.account_wallets
  where chain = 'solana' and wallet_address_normalized = p_wallet_address;

  if found then
    v_account := v_wallet.account_id;
    update public.account_wallets
    set last_used_at = now()
    where id = v_wallet.id;
  else
    insert into public.player_accounts default values returning id into v_account;
    begin
      insert into public.account_wallets (account_id, network, wallet_address, last_used_at)
      values (v_account, p_network, p_wallet_address, now());
      v_created := true;
      insert into public.account_audit_events (account_id, event_type, detail)
      values
        (v_account, 'account_created', '{}'::jsonb),
        (v_account, 'wallet_verified', jsonb_build_object('network', p_network));
    exception when unique_violation then
      -- A concurrent verification won the wallet: discard the extra account
      -- and converge on the winner's.
      delete from public.player_accounts where id = v_account;
      select account_id into v_account
      from public.account_wallets
      where chain = 'solana' and wallet_address_normalized = p_wallet_address;
      if v_account is null then
        raise exception 'wallet_registration_conflict' using errcode = 'P0020';
      end if;
    end;
  end if;

  update public.player_accounts
  set last_authenticated_at = now()
  where id = v_account;

  return jsonb_build_object(
    'accountId', v_account,
    'created', v_created,
    'onboardingStatus',
      (select onboarding_status from public.player_accounts where id = v_account)
  );
end;
$$;

revoke execute on function public.register_wallet_account(text, text)
  from public, anon, authenticated;
grant execute on function public.register_wallet_account(text, text) to service_role;

-- -------------------------------------------------------------------------
-- complete_onboarding: the single atomic operation that establishes the
-- profile, the human character, the generated referral code, the preserved
-- referral attribution (when valid) and the audit record. Idempotent: a
-- retry after success returns the existing state. The acting account is
-- always auth.uid(); the captured code/time parameters are supplied by the
-- trusted API gateway from its HttpOnly attribution cookie, never by the
-- browser directly. Completion is recorded LAST — a failure at any earlier
-- step rolls the whole operation back.
-- -------------------------------------------------------------------------
create or replace function public.complete_onboarding(
  p_username text,
  p_appearance jsonb,
  p_captured_code text default null,
  p_captured_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_account uuid;
  v_code text;
  v_attempts integer := 0;
  v_referrer uuid;
  v_normalized_capture text;
begin
  v_account := auth.uid();
  if v_account is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.player_accounts where id = v_account) then
    raise exception 'account_missing' using errcode = 'P0002';
  end if;

  -- Idempotent retry: onboarding already completed → return existing state.
  if exists (
    select 1 from public.player_accounts
    where id = v_account and onboarding_status = 'complete'
  ) then
    select code into v_code
    from public.referral_codes where account_id = v_account and is_active;
    return jsonb_build_object('status', 'already-complete', 'referralCode', v_code);
  end if;

  if public.fn_is_reserved('username', p_username) then
    raise exception 'username_reserved' using errcode = 'P0001';
  end if;

  -- Profile first: the CHECK constraints validate the username shape and
  -- the unique index arbitrates simultaneous claims of the same name.
  begin
    insert into public.profiles (account_id, username)
    values (v_account, p_username);
  exception
    when unique_violation then
      if exists (select 1 from public.profiles where account_id = v_account) then
        raise exception 'onboarding_conflict' using errcode = 'P0002';
      end if;
      raise exception 'username_taken' using errcode = 'P0003';
    when check_violation then
      raise exception 'username_invalid' using errcode = 'P0004';
  end;

  -- Character: CHECK constraints re-validate every appearance identifier.
  begin
    insert into public.player_characters (
      account_id, appearance_version, body_variant, skin_tone,
      hair_style, hair_color, outfit_palette, accent_color
    ) values (
      v_account,
      (p_appearance ->> 'version')::integer,
      p_appearance ->> 'bodyVariant',
      p_appearance ->> 'skinTone',
      p_appearance ->> 'hairStyle',
      p_appearance ->> 'hairColor',
      p_appearance ->> 'outfitPalette',
      p_appearance ->> 'accentColor'
    );
  exception
    when check_violation or not_null_violation or invalid_text_representation then
      raise exception 'appearance_invalid' using errcode = 'P0005';
  end;

  -- Default referral code with collision retry.
  loop
    v_code := public.fn_generate_referral_code();
    begin
      insert into public.referral_codes (code, account_id) values (v_code, v_account);
      exit;
    exception when unique_violation then
      v_attempts := v_attempts + 1;
      if v_attempts >= 10 then
        raise exception 'referral_generation_failed' using errcode = 'P0006';
      end if;
    end;
  end loop;

  -- Preserved first-touch attribution, revalidated here. Invalid, missing,
  -- or self-referring codes are recorded as rejected and never block
  -- onboarding. Historical (inactive) codes still resolve to their owner.
  if p_captured_code is not null then
    v_normalized_capture := upper(p_captured_code);
    select account_id into v_referrer
    from public.referral_codes
    where code = v_normalized_capture;

    if v_referrer is null or v_referrer = v_account then
      insert into public.referral_events (code, referred_account_id, status, detail)
      values (
        v_normalized_capture,
        v_account,
        'rejected',
        case when v_referrer is null then 'unknown-code' else 'self-referral' end
      );
    else
      insert into public.referral_attributions (
        referred_account_id, referrer_account_id, code, captured_at
      )
      values (v_account, v_referrer, v_normalized_capture, coalesce(p_captured_at, now()))
      on conflict (referred_account_id) do nothing;

      insert into public.referral_events (code, referred_account_id, status)
      values (v_normalized_capture, v_account, 'registered');
    end if;
  end if;

  insert into public.account_audit_events (account_id, event_type, detail)
  values (v_account, 'onboarding_completed', jsonb_build_object('username', p_username));

  -- Completion is the LAST step: it can never precede the required records.
  update public.player_accounts
  set onboarding_status = 'complete'
  where id = v_account;

  return jsonb_build_object('status', 'complete', 'referralCode', v_code);
end;
$$;

-- -------------------------------------------------------------------------
-- change_username: server-enforced 30-day cooldown + reserved list +
-- unique-index arbitration of simultaneous claims. Audited.
-- -------------------------------------------------------------------------
create or replace function public.change_username(p_new_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_profile public.profiles%rowtype;
begin
  v_account := auth.uid();
  if v_account is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_profile from public.profiles where account_id = v_account for update;
  if not found then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;

  if v_profile.username_changed_at is not null
     and v_profile.username_changed_at > now() - interval '30 days' then
    raise exception 'username_cooldown' using errcode = 'P0007';
  end if;

  if public.fn_is_reserved('username', p_new_username) then
    raise exception 'username_reserved' using errcode = 'P0001';
  end if;

  begin
    update public.profiles
    set username = p_new_username, username_changed_at = now()
    where account_id = v_account;
  exception
    when unique_violation then
      raise exception 'username_taken' using errcode = 'P0003';
    when check_violation then
      raise exception 'username_invalid' using errcode = 'P0004';
  end;

  insert into public.account_audit_events (account_id, event_type, detail)
  values (v_account, 'username_changed', jsonb_build_object(
    'from', v_profile.username, 'to', p_new_username));

  return jsonb_build_object('status', 'changed');
end;
$$;

-- -------------------------------------------------------------------------
-- change_referral_code: claims are concurrency-safe through the primary
-- key (historical codes stay reserved forever); the old code is preserved,
-- deactivated and recorded in history. 30-day cooldown, audited.
-- -------------------------------------------------------------------------
create or replace function public.change_referral_code(p_new_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_profile public.profiles%rowtype;
  v_old_code text;
  v_new_code text;
begin
  v_account := auth.uid();
  if v_account is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_profile from public.profiles where account_id = v_account for update;
  if not found then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.player_accounts
    where id = v_account and onboarding_status = 'complete'
  ) then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;

  if v_profile.referral_code_changed_at is not null
     and v_profile.referral_code_changed_at > now() - interval '30 days' then
    raise exception 'referral_cooldown' using errcode = 'P0008';
  end if;

  v_new_code := upper(p_new_code);
  if public.fn_is_reserved('referral_code', v_new_code) then
    raise exception 'referral_reserved' using errcode = 'P0009';
  end if;

  select code into v_old_code
  from public.referral_codes
  where account_id = v_account and is_active
  for update;
  if v_old_code is null then
    raise exception 'referral_missing' using errcode = 'P0010';
  end if;
  if v_old_code = v_new_code then
    raise exception 'referral_unchanged' using errcode = 'P0011';
  end if;

  begin
    insert into public.referral_codes (code, account_id, is_active)
    values (v_new_code, v_account, false);
  exception
    when unique_violation then
      raise exception 'referral_taken' using errcode = 'P0012';
    when check_violation then
      raise exception 'referral_invalid' using errcode = 'P0013';
  end;

  -- Swap active flags (partial unique index allows only one active row).
  update public.referral_codes set is_active = false where code = v_old_code;
  update public.referral_codes set is_active = true where code = v_new_code;

  update public.profiles
  set referral_code_changed_at = now()
  where account_id = v_account;

  insert into public.referral_code_history (account_id, old_code, new_code, actor_account_id)
  values (v_account, v_old_code, v_new_code, v_account);

  insert into public.account_audit_events (account_id, event_type, detail)
  values (v_account, 'referral_code_changed', jsonb_build_object(
    'from', v_old_code, 'to', v_new_code));

  return jsonb_build_object('status', 'changed', 'referralCode', v_new_code);
end;
$$;

-- -------------------------------------------------------------------------
-- update_character_appearance: the only way a client changes appearance.
-- Column CHECK constraints re-validate every identifier.
-- -------------------------------------------------------------------------
create or replace function public.update_character_appearance(p_appearance jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
begin
  v_account := auth.uid();
  if v_account is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  begin
    update public.player_characters set
      appearance_version = (p_appearance ->> 'version')::integer,
      body_variant = p_appearance ->> 'bodyVariant',
      skin_tone = p_appearance ->> 'skinTone',
      hair_style = p_appearance ->> 'hairStyle',
      hair_color = p_appearance ->> 'hairColor',
      outfit_palette = p_appearance ->> 'outfitPalette',
      accent_color = p_appearance ->> 'accentColor'
    where account_id = v_account;
  exception
    when check_violation or not_null_violation or invalid_text_representation then
      raise exception 'appearance_invalid' using errcode = 'P0005';
  end;

  if not found then
    raise exception 'character_missing' using errcode = 'P0014';
  end if;

  return jsonb_build_object('status', 'updated');
end;
$$;

-- -------------------------------------------------------------------------
-- resolve_referral_code: validity check for landing capture. Returns only
-- a boolean — never the owner — so no private referrer information leaks.
-- Historical codes resolve (chosen product behavior).
-- -------------------------------------------------------------------------
create or replace function public.resolve_referral_code(p_code text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.referral_codes where code = upper(p_code)
  );
$$;

-- -------------------------------------------------------------------------
-- get_referral_overview: the account's own referral state including a REAL
-- attribution-backed referral count, without exposing referred accounts.
-- -------------------------------------------------------------------------
create or replace function public.get_referral_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_code text;
  v_count bigint;
  v_changed_at timestamptz;
begin
  v_account := auth.uid();
  if v_account is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select code into v_code
  from public.referral_codes where account_id = v_account and is_active;

  select count(*) into v_count
  from public.referral_attributions where referrer_account_id = v_account;

  select referral_code_changed_at into v_changed_at
  from public.profiles where account_id = v_account;

  return jsonb_build_object(
    'referralCode', v_code,
    'referralCount', v_count,
    'codeChangedAt', v_changed_at
  );
end;
$$;

-- -------------------------------------------------------------------------
-- Function privileges: nothing is callable by default; authenticated users
-- get exactly the account functions, anonymous visitors get only the
-- boolean code resolver (used by the landing capture path).
-- -------------------------------------------------------------------------
revoke execute on function public.complete_onboarding(text, jsonb, text, timestamptz)
  from public, anon;
revoke execute on function public.change_username(text) from public, anon;
revoke execute on function public.change_referral_code(text) from public, anon;
revoke execute on function public.update_character_appearance(jsonb) from public, anon;
revoke execute on function public.get_referral_overview() from public, anon;
revoke execute on function public.resolve_referral_code(text) from public;

grant execute on function public.complete_onboarding(text, jsonb, text, timestamptz)
  to authenticated;
grant execute on function public.change_username(text) to authenticated;
grant execute on function public.change_referral_code(text) to authenticated;
grant execute on function public.update_character_appearance(jsonb) to authenticated;
grant execute on function public.get_referral_overview() to authenticated;
grant execute on function public.resolve_referral_code(text)
  to anon, authenticated, service_role;
