/**
 * Explicit authentication modes — the single policy for how every Pokentara
 * surface decides between real accounts, the fake development harness and
 * the local Phase 1 Wanderer mode. Nothing may infer a mode from whether an
 * API URL happens to be set.
 *
 *  - `hosted`   — real services/api + hosted Supabase. The only mode legal
 *                 in production. Requires a valid API origin; every failure
 *                 (missing config, API outage, bad session) fails closed.
 *  - `fake`     — the in-memory development harness with documented fake
 *                 accounts. Development and test only; a production build or
 *                 runtime must reject it.
 *  - `disabled` — the accepted Phase 1 local Wanderer mode for art/map/
 *                 movement work. Development only, clearly labeled, never a
 *                 silent fallback and never presented as authenticated play.
 *
 * Missing-mode policy (documented repository default): development defaults
 * to `disabled` — callers log the default loudly; production resolves to
 * `misconfigured`, which every surface must treat as fail-closed.
 */

export const AUTH_MODES = ['hosted', 'fake', 'disabled'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];

export type ClientAuthResolution =
  | { mode: 'hosted'; apiUrl: string; defaulted: false }
  | { mode: 'fake'; apiUrl: string; defaulted: false }
  | { mode: 'disabled'; defaulted: boolean }
  | { mode: 'misconfigured'; problems: readonly string[] };

export interface ClientAuthModeInput {
  /** Raw mode value from the environment (may be unset or garbage). */
  rawMode: string | undefined;
  /** Already-validated API origin, or undefined when unset/invalid. */
  apiUrl: string | undefined;
  /** True for a production bundle/runtime of this surface. */
  production: boolean;
}

function isAuthMode(value: string): value is AuthMode {
  return (AUTH_MODES as readonly string[]).includes(value);
}

/**
 * Resolve the explicit client authentication mode for apps/web and
 * apps/game. Pure and total: every input produces either a usable mode or
 * `misconfigured` with human-readable problems (safe to display — they name
 * variables, never values).
 */
export function resolveClientAuthMode(input: ClientAuthModeInput): ClientAuthResolution {
  const raw = input.rawMode?.trim().toLowerCase() ?? '';

  if (raw === '') {
    if (input.production) {
      return {
        mode: 'misconfigured',
        problems: ['The authentication mode is not set for this production build.'],
      };
    }
    // Documented development default: the local Wanderer mode, loudly
    // labeled by the caller. Never influenced by apiUrl presence.
    return { mode: 'disabled', defaulted: true };
  }

  if (!isAuthMode(raw)) {
    return {
      mode: 'misconfigured',
      problems: ['The authentication mode is set to an unknown value.'],
    };
  }

  if (input.production && raw !== 'hosted') {
    return {
      mode: 'misconfigured',
      problems: [`Authentication mode "${raw}" is not allowed in production.`],
    };
  }

  if (raw === 'disabled') {
    return { mode: 'disabled', defaulted: false };
  }

  if (input.apiUrl === undefined) {
    return {
      mode: 'misconfigured',
      problems: [`Authentication mode "${raw}" requires a valid API URL.`],
    };
  }

  return raw === 'hosted'
    ? { mode: 'hosted', apiUrl: input.apiUrl, defaulted: false }
    : { mode: 'fake', apiUrl: input.apiUrl, defaulted: false };
}

/** Short, safe session label for each mode, shown in development UI. */
export function authModeLabel(mode: 'hosted' | 'fake' | 'disabled'): string {
  if (mode === 'hosted') return 'Signed in';
  if (mode === 'fake') return 'Test mode';
  return 'Local dev';
}
