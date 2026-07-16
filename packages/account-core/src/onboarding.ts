/**
 * Account-state routing. The API is the single authority for this state —
 * the client renders whatever route this resolver picks and can never
 * shortcut into the game by editing frontend state, because the game itself
 * re-checks the same authoritative session endpoint.
 *
 * Wallet-only authentication: there is no email-verification step. An
 * account is either unauthenticated (connect + sign), authenticated but
 * without a character (onboarding), or fully onboarded (game).
 */

export const ONBOARDING_STATUSES = ['pending', 'complete'] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export interface AccountState {
  authenticated: boolean;
  onboardingComplete: boolean;
}

export type AccountRoute = 'connect' | 'onboarding' | 'game';

/** Where a player belongs given their authoritative account state. */
export function resolveAccountRoute(state: AccountState): AccountRoute {
  if (!state.authenticated) return 'connect';
  if (!state.onboardingComplete) return 'onboarding';
  return 'game';
}

/** True only when the game may load the world for this account. */
export function mayEnterGame(state: AccountState): boolean {
  return resolveAccountRoute(state) === 'game';
}
