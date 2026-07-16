import { describe, expect, it } from 'vitest';
import { mayEnterGame, resolveAccountRoute } from '../onboarding';

describe('account-state routing (wallet auth)', () => {
  it('routes unauthenticated visitors to the connect-and-sign step', () => {
    expect(resolveAccountRoute({ authenticated: false, onboardingComplete: false })).toBe(
      'connect',
    );
    // A (corrupted) complete flag without authentication still cannot enter.
    expect(resolveAccountRoute({ authenticated: false, onboardingComplete: true })).toBe('connect');
    expect(mayEnterGame({ authenticated: false, onboardingComplete: true })).toBe(false);
  });

  it('routes authenticated accounts without a character to onboarding', () => {
    const state = { authenticated: true, onboardingComplete: false };
    expect(resolveAccountRoute(state)).toBe('onboarding');
    expect(mayEnterGame(state)).toBe(false);
  });

  it('admits only fully onboarded accounts into the game', () => {
    const state = { authenticated: true, onboardingComplete: true };
    expect(resolveAccountRoute(state)).toBe('game');
    expect(mayEnterGame(state)).toBe(true);
  });
});
