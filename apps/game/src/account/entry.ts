/**
 * Authoritative game-entry resolution, keyed on the EXPLICIT authentication
 * mode (never on whether an API URL happens to exist):
 *
 *  - `disabled` — the accepted Phase 1 local Wanderer mode, selected only
 *    by explicit configuration (or the documented development default) and
 *    clearly labeled as local development. Development builds only.
 *  - `hosted` / `fake` — the trusted API is the single authority. Before
 *    the Phaser runtime is created the client asks who this browser is and
 *    routes to the exact web step when blocked. Every failure fails CLOSED:
 *    network errors, 5xx responses and an API that reports itself
 *    unconfigured all show an error state — none of them fall back to
 *    Wanderer, so an outage can never bypass authentication.
 *  - `misconfigured` (production without a valid hosted setup) — a
 *    configuration-error state before anything else runs.
 *
 * Tokens never reach this module — the HttpOnly cookie stays with the API.
 */
import { parsePublicPlayer, resolveAccountRoute, type PublicPlayer } from '@pokentara/account-core';
import { gameAuthMode, gameEnv } from '../env';

export type GameEntry =
  | { kind: 'local' }
  | { kind: 'enter'; player: PublicPlayer; testMode: boolean }
  | { kind: 'redirect'; to: string }
  | { kind: 'expired'; signInUrl: string | null }
  | { kind: 'error'; reason: 'network' | 'service' | 'misconfigured' | 'no-web-origin' };

function webRedirect(path: string): GameEntry {
  if (!gameEnv.webUrl) return { kind: 'error', reason: 'no-web-origin' };
  const base = gameEnv.webUrl.replace(/\/$/, '');
  const returnTarget = encodeURIComponent(window.location.origin + window.location.pathname);
  return { kind: 'redirect', to: `${base}${path}?return=${returnTarget}` };
}

/** The website's connect-and-sign wallet step, with a safe return target. */
function connectUrl(expired: boolean): string | null {
  if (!gameEnv.webUrl) return null;
  const base = gameEnv.webUrl.replace(/\/$/, '');
  const returnTarget = encodeURIComponent(window.location.origin + window.location.pathname);
  return `${base}/auth/connect?${expired ? 'expired=1&' : ''}return=${returnTarget}`;
}

export async function resolveGameEntry(fetchImpl: typeof fetch = fetch): Promise<GameEntry> {
  if (gameAuthMode.mode === 'misconfigured') {
    return { kind: 'error', reason: 'misconfigured' };
  }
  if (gameAuthMode.mode === 'disabled') {
    return { kind: 'local' };
  }

  let response: Response;
  try {
    response = await fetchImpl(`${gameAuthMode.apiUrl}/auth/session`, {
      credentials: 'include',
    });
  } catch {
    return { kind: 'error', reason: 'network' };
  }

  // Any non-OK answer fails closed — including 503 auth-not-configured. An
  // API that lost its authentication configuration must read as an outage,
  // never as permission to enter without an account.
  if (!response.ok) return { kind: 'error', reason: 'service' };

  const body = (await response.json().catch(() => null)) as {
    authenticated?: boolean;
    expired?: boolean;
    onboardingComplete?: boolean;
    username?: string | null;
    appearance?: unknown;
  } | null;
  if (!body) return { kind: 'error', reason: 'service' };

  if (!body.authenticated) {
    if (body.expired) return { kind: 'expired', signInUrl: connectUrl(true) };
    return webRedirect('/auth/connect');
  }

  const route = resolveAccountRoute({
    authenticated: true,
    onboardingComplete: body.onboardingComplete ?? false,
  });
  if (route === 'onboarding') return webRedirect('/onboarding');

  // Only the minimum public bridge data may enter the game runtime.
  const parsed = parsePublicPlayer({
    username: body.username,
    appearance: body.appearance,
    onboardingStatus: 'complete',
  });
  if (!parsed.ok || !parsed.player) return { kind: 'error', reason: 'service' };
  return { kind: 'enter', player: parsed.player, testMode: gameAuthMode.mode === 'fake' };
}
