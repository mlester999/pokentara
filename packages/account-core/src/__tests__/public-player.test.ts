import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../appearance';
import { parsePublicPlayer } from '../public-player';

describe('public player bridge parsing', () => {
  const valid = {
    username: 'Marky',
    appearance: defaultAppearance,
    onboardingStatus: 'complete',
  };

  it('accepts the minimal public payload', () => {
    const result = parsePublicPlayer(valid);
    expect(result.ok).toBe(true);
    expect(result.player?.username).toBe('Marky');
  });

  it('strips token-like extra fields instead of carrying them into Phaser', () => {
    const result = parsePublicPlayer({
      ...valid,
      accessToken: 'secret-jwt',
      session: { refresh_token: 'secret' },
      email: 'private@example.com',
    });
    expect(result.ok).toBe(true);
    const keys = Object.keys(result.player as object);
    expect(keys.sort()).toEqual(['appearance', 'onboardingStatus', 'username']);
  });

  it('rejects payloads with invalid appearance or status', () => {
    expect(
      parsePublicPlayer({ ...valid, appearance: { ...defaultAppearance, hairStyle: 'x' } }).ok,
    ).toBe(false);
    expect(parsePublicPlayer({ ...valid, onboardingStatus: 'rewarded' }).ok).toBe(false);
    expect(parsePublicPlayer({ ...valid, username: '' }).ok).toBe(false);
    expect(parsePublicPlayer(null).ok).toBe(false);
  });
});
