/**
 * Browser client for the Pokentara account API (services/api). All requests
 * carry credentials so the HttpOnly session cookie flows; every mutation
 * carries the custom CSRF header. Authentication is wallet-signature only:
 * the client requests a server challenge, the wallet signs it, the server
 * verifies. No tokens, no signatures and no secrets ever persist in
 * JavaScript — the opaque cookie is the only session carrier and it is not
 * readable here.
 */
import {
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  type CharacterAppearance,
  type SolanaNetwork,
} from '@pokentara/account-core';
import { webAuthMode, webEnv } from './env';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; code: string; status: number };

export interface WalletSummary {
  address: string;
  network: SolanaNetwork;
}

export interface SessionState {
  authenticated: boolean;
  expired?: boolean;
  onboardingComplete?: boolean;
  username?: string | null;
  appearance?: CharacterAppearance | null;
  wallet?: WalletSummary | null;
}

export interface ProfileState {
  username: string | null;
  usernameChangedAt: string | null;
  onboardingComplete: boolean;
  appearance: CharacterAppearance | null;
  wallet: {
    address: string;
    network: SolanaNetwork;
    verifiedAt: string | null;
    lastAuthenticatedAt: string | null;
  } | null;
}

export interface ReferralState {
  referralCode: string | null;
  referralUrl: string | null;
  referralCount: number;
  codeChangedAt: string | null;
}

export interface ChallengeState {
  message: string;
  nonce: string;
  expiresAt: string;
  network: SolanaNetwork;
}

/**
 * True when the account system is active for this deployment: the explicit
 * auth mode is `hosted` or `fake` — never inferred from URL presence.
 */
export function accountsConfigured(): boolean {
  return webAuthMode.mode === 'hosted' || webAuthMode.mode === 'fake';
}

/** True when this build's authentication configuration is broken (fail closed). */
export function accountsMisconfigured(): boolean {
  return webAuthMode.mode === 'misconfigured';
}

/** True in the fake development harness mode (labeled in the UI). */
export function accountsFakeMode(): boolean {
  return webAuthMode.mode === 'fake';
}

async function request<T>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {},
): Promise<ApiResult<T>> {
  if (!webEnv.apiUrl) return { ok: false, code: 'accounts-not-configured', status: 0 };
  const method = init.method ?? 'GET';
  try {
    const response = await fetch(`${webEnv.apiUrl}${path}`, {
      method,
      credentials: 'include',
      signal: init.signal,
      headers:
        method === 'GET'
          ? undefined
          : { 'content-type': 'application/json', [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (response.status === 204) return { ok: true, data: undefined as T };
    const body: unknown = await response.json().catch(() => ({}));
    const record = (body ?? {}) as Record<string, unknown>;
    if (!response.ok) {
      const code = typeof record.error === 'string' ? record.error : 'service-unavailable';
      return { ok: false, code, status: response.status };
    }
    return { ok: true, data: body as T };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { ok: false, code: 'aborted', status: 0 };
    }
    return { ok: false, code: 'network', status: 0 };
  }
}

export const accountApi = {
  session: (signal?: AbortSignal) => request<SessionState>('/auth/session', { signal }),

  /** Request a single-use signing challenge bound to this wallet + origin. */
  challenge: (address: string) =>
    request<ChallengeState>('/auth/challenge', { method: 'POST', body: { address } }),

  /** Submit the wallet's signature over the server's challenge message. */
  verifyWallet: (address: string, nonce: string, signature: string) =>
    request<{
      status: string;
      created: boolean;
      onboardingComplete: boolean;
      username: string | null;
    }>('/auth/verify', { method: 'POST', body: { address, nonce, signature } }),

  signOut: () => request<{ status: string }>('/auth/signout', { method: 'POST', body: {} }),

  signOutAll: () => request<{ status: string }>('/auth/signout-all', { method: 'POST', body: {} }),

  completeOnboarding: (username: string, appearance: CharacterAppearance) =>
    request<{ status: string }>('/onboarding/complete', {
      method: 'POST',
      body: { username, appearance },
    }),

  usernameAvailability: (username: string, signal?: AbortSignal) =>
    request<{ available: boolean; reason: string | null }>(
      `/account/username-availability?username=${encodeURIComponent(username)}`,
      { signal },
    ),

  changeUsername: (username: string) =>
    request<{ status: string }>('/account/username', { method: 'POST', body: { username } }),

  updateAppearance: (appearance: CharacterAppearance) =>
    request<{ status: string }>('/account/appearance', { method: 'POST', body: { appearance } }),

  profile: (signal?: AbortSignal) => request<ProfileState>('/account/profile', { signal }),

  referral: (signal?: AbortSignal) => request<ReferralState>('/account/referral', { signal }),

  changeReferralCode: (code: string) =>
    request<{ status: string; referralCode: string }>('/account/referral-code', {
      method: 'POST',
      body: { code },
    }),

  captureReferral: (code: string) =>
    request<undefined>('/referral/capture', { method: 'POST', body: { code } }),
};
