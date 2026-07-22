/**
 * DataGateway: the API's single seam to the Supabase database. Route
 * handlers depend on this interface only; the production implementation
 * wraps supabase-js and the tests/dev harness inject an in-memory fake.
 * Every method returns coarse, enumerable outcomes — raw provider errors
 * never leave this file.
 *
 * Two access paths, both server-side:
 *  - service-role client for the server-only tables (challenges, sessions,
 *    wallet registration, referral/audit events);
 *  - per-request clients supplying a freshly minted short-lived ES256
 *    account JWT (sub = account id) through the supabase-js `accessToken`
 *    boundary, so profile reads and account mutations run under the SAME
 *    Row Level Security a hosted user context gets. The service role is
 *    never used where RLS is the control being relied upon.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CharacterAppearance, OnboardingStatus, SolanaNetwork } from '@pokentara/account-core';
import type { Logger } from '@pokentara/observability';
import type { AccountEnv } from './env';
import { mintAccountJwt } from './jwt';

export interface ChallengeRecord {
  walletAddress: string;
  nonce: string;
  origin: string;
  network: SolanaNetwork;
  message: string;
  issuedAt: string;
  expiresAt: string;
}

export interface RegisteredAccount {
  accountId: string;
  created: boolean;
  onboardingStatus: OnboardingStatus;
}

export interface SessionRecord {
  accountId: string;
  tokenHash: string;
  rotatedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface WalletInfo {
  address: string;
  network: SolanaNetwork;
  verifiedAt: string | null;
  lastAuthenticatedAt: string | null;
}

export interface AccountRecord {
  onboardingStatus: OnboardingStatus;
  username: string | null;
  usernameChangedAt: string | null;
  appearance: CharacterAppearance | null;
  wallet: WalletInfo | null;
  /** Stable public identifier shared with other players (never the UUID). */
  publicId: string | null;
}

export type RpcResult =
  | { status: 'ok'; data: unknown }
  | { status: 'domain-error'; code: string }
  | { status: 'provider-error' };

export interface DataGateway {
  // ----- wallet authentication (service role) -----------------------------
  createChallenge(record: ChallengeRecord): Promise<'ok' | 'error'>;
  /** Atomically consume the nonce; null when unknown or already used. */
  takeChallenge(nonce: string): Promise<ChallengeRecord | null>;
  registerWalletAccount(
    walletAddress: string,
    network: SolanaNetwork,
  ): Promise<RegisteredAccount | null>;

  // ----- sessions (service role; raw tokens never stored) -----------------
  createSession(accountId: string, tokenHash: string, expiresAt: string): Promise<'ok' | 'error'>;
  findSession(tokenHash: string): Promise<SessionRecord | null>;
  /** Rotate to a new hash; false when the session vanished concurrently. */
  rotateSession(oldTokenHash: string, newTokenHash: string): Promise<boolean>;
  touchSession(tokenHash: string): Promise<void>;
  revokeSession(tokenHash: string): Promise<void>;
  revokeAllSessions(accountId: string): Promise<void>;

  // ----- account data under the account's OWN RLS identity ----------------
  getAccount(accountId: string): Promise<AccountRecord | null>;
  rpcAsAccount(accountId: string, fn: string, args: Record<string, unknown>): Promise<RpcResult>;

  // ----- referral plumbing -------------------------------------------------
  resolveReferralCode(code: string): Promise<boolean>;
  recordReferralEvent(code: string, status: 'captured' | 'rejected'): Promise<void>;
  recordAuditEvent(accountId: string, eventType: string): Promise<void>;
  /** Username availability pre-check (advisory only; DB arbitrates claims). */
  isUsernameTaken(normalizedUsername: string): Promise<boolean>;
}

/** Map Supabase RPC error messages (our raised names) to domain codes. */
function mapRpcError(message: string): RpcResult {
  const known = [
    'username_reserved',
    'username_taken',
    'username_invalid',
    'username_cooldown',
    'appearance_invalid',
    'referral_reserved',
    'referral_taken',
    'referral_invalid',
    'referral_cooldown',
    'referral_unchanged',
    'referral_missing',
    'referral_generation_failed',
    'profile_missing',
    'character_missing',
    'account_missing',
    'onboarding_conflict',
    'wallet_registration_conflict',
    'not_authenticated',
  ];
  const code = known.find((name) => message.includes(name));
  return code ? { status: 'domain-error', code } : { status: 'provider-error' };
}

export function createSupabaseGateway(env: AccountEnv, logger: Logger): DataGateway {
  const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } } as const;
  const admin = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, clientOptions);

  /**
   * Per-request client under a freshly minted ES256 account JWT (RLS
   * applies). The token flows through supabase-js's accessToken boundary —
   * the supported external-JWT integration — and the anon key stays the
   * apikey; the service-role key never appears on this path.
   */
  function asAccount(accountId: string): SupabaseClient {
    const jwt = mintAccountJwt(accountId, env.accountJwt);
    return createClient(env.supabaseUrl, env.supabaseAnonKey, {
      accessToken: async () => jwt,
    });
  }

  return {
    async createChallenge(record) {
      const { error } = await admin.from('wallet_auth_challenges').insert({
        wallet_address: record.walletAddress,
        nonce: record.nonce,
        origin: record.origin,
        network: record.network,
        message: record.message,
        issued_at: record.issuedAt,
        expires_at: record.expiresAt,
      });
      if (error) {
        logger.warn('challenge insert failed', { code: error.code ?? 'unknown' });
        return 'error';
      }
      return 'ok';
    },

    async takeChallenge(nonce) {
      // Single-statement conditional update: exactly one caller can ever
      // consume a nonce, concurrent verifications lose atomically.
      const { data, error } = await admin
        .from('wallet_auth_challenges')
        .update({ consumed_at: new Date().toISOString() })
        .eq('nonce', nonce)
        .is('consumed_at', null)
        .select()
        .maybeSingle();
      if (error || !data) return null;
      return {
        walletAddress: data.wallet_address as string,
        nonce: data.nonce as string,
        origin: data.origin as string,
        network: data.network as SolanaNetwork,
        message: data.message as string,
        issuedAt: data.issued_at as string,
        expiresAt: data.expires_at as string,
      };
    },

    async registerWalletAccount(walletAddress, network) {
      const { data, error } = await admin.rpc('register_wallet_account', {
        p_wallet_address: walletAddress,
        p_network: network,
      });
      if (error || !data) {
        logger.warn('wallet registration failed', { code: error?.code ?? 'unknown' });
        return null;
      }
      const record = data as { accountId?: string; created?: boolean; onboardingStatus?: string };
      if (typeof record.accountId !== 'string') return null;
      return {
        accountId: record.accountId,
        created: record.created === true,
        onboardingStatus: record.onboardingStatus === 'complete' ? 'complete' : 'pending',
      };
    },

    async createSession(accountId, tokenHash, expiresAt) {
      const { error } = await admin.from('wallet_sessions').insert({
        account_id: accountId,
        token_hash: tokenHash,
        expires_at: expiresAt,
      });
      if (error) {
        logger.warn('session insert failed', { code: error.code ?? 'unknown' });
        return 'error';
      }
      return 'ok';
    },

    async findSession(tokenHash) {
      const { data, error } = await admin
        .from('wallet_sessions')
        .select('account_id, token_hash, rotated_at, expires_at, revoked_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      if (error || !data) return null;
      return {
        accountId: data.account_id as string,
        tokenHash: data.token_hash as string,
        rotatedAt: data.rotated_at as string,
        expiresAt: data.expires_at as string,
        revokedAt: (data.revoked_at as string | null) ?? null,
      };
    },

    async rotateSession(oldTokenHash, newTokenHash) {
      const now = new Date().toISOString();
      const { data, error } = await admin
        .from('wallet_sessions')
        .update({ token_hash: newTokenHash, rotated_at: now, last_used_at: now })
        .eq('token_hash', oldTokenHash)
        .is('revoked_at', null)
        .select('id')
        .maybeSingle();
      return !error && data !== null;
    },

    async touchSession(tokenHash) {
      await admin
        .from('wallet_sessions')
        .update({ last_used_at: new Date().toISOString() })
        .eq('token_hash', tokenHash);
    },

    async revokeSession(tokenHash) {
      await admin
        .from('wallet_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('token_hash', tokenHash)
        .is('revoked_at', null);
    },

    async revokeAllSessions(accountId) {
      await admin
        .from('wallet_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('account_id', accountId)
        .is('revoked_at', null);
    },

    async getAccount(accountId) {
      const client = asAccount(accountId);
      const [accountRes, profileRes, characterRes, walletRes] = await Promise.all([
        client
          .from('player_accounts')
          .select('onboarding_status, last_authenticated_at, public_id')
          .maybeSingle(),
        client.from('profiles').select('username, username_changed_at').maybeSingle(),
        client
          .from('player_characters')
          .select(
            'appearance_version, body_variant, skin_tone, hair_style, hair_color, outfit_palette, accent_color',
          )
          .maybeSingle(),
        client
          .from('account_wallets')
          .select('wallet_address, network, verified_at')
          .eq('is_primary', true)
          .maybeSingle(),
      ]);
      if (accountRes.error || !accountRes.data) return null;
      const character = characterRes.data;
      return {
        publicId: (accountRes.data.public_id as string | null) ?? null,
        onboardingStatus: accountRes.data.onboarding_status === 'complete' ? 'complete' : 'pending',
        username: profileRes.data?.username ?? null,
        usernameChangedAt: profileRes.data?.username_changed_at ?? null,
        appearance: character
          ? {
              version: character.appearance_version as 1,
              bodyVariant: character.body_variant,
              skinTone: character.skin_tone,
              hairStyle: character.hair_style,
              hairColor: character.hair_color,
              outfitPalette: character.outfit_palette,
              accentColor: character.accent_color,
            }
          : null,
        wallet: walletRes.data
          ? {
              address: walletRes.data.wallet_address as string,
              network: walletRes.data.network as SolanaNetwork,
              verifiedAt: (walletRes.data.verified_at as string | null) ?? null,
              lastAuthenticatedAt: (accountRes.data.last_authenticated_at as string | null) ?? null,
            }
          : null,
      };
    },

    async rpcAsAccount(accountId, fn, args) {
      const { data, error } = await asAccount(accountId).rpc(fn, args);
      if (error) return mapRpcError(error.message ?? '');
      return { status: 'ok', data };
    },

    async resolveReferralCode(code) {
      const { data, error } = await admin.rpc('resolve_referral_code', { p_code: code });
      if (error) return false;
      return data === true;
    },

    async recordReferralEvent(code, status) {
      const { error } = await admin.from('referral_events').insert({ code, status });
      if (error) logger.warn('referral event insert failed', { code: error.code ?? 'unknown' });
    },

    async recordAuditEvent(accountId, eventType) {
      const { error } = await admin
        .from('account_audit_events')
        .insert({ account_id: accountId, event_type: eventType });
      if (error) logger.warn('audit event insert failed', { code: error.code ?? 'unknown' });
    },

    async isUsernameTaken(normalizedUsername) {
      const { data, error } = await admin
        .from('profiles')
        .select('account_id')
        .eq('username_normalized', normalizedUsername)
        .maybeSingle();
      if (error) return false;
      return data !== null;
    },
  };
}
