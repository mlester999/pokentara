import { describe, expect, it } from 'vitest';
import { gameConfig } from '@pokentara/config';

describe('centralized game configuration', () => {
  it('records the approved future channel capacity of 40 players', () => {
    expect(gameConfig.multiplayer.defaultChannelCapacity).toBe(40);
  });

  it('defines both Phase 1 maps centrally', () => {
    expect(gameConfig.world.starterMapId).toBe('dawnroot-crossing');
    expect(gameConfig.world.lodgeMapId).toBe('dawnroot-lodge');
    expect(gameConfig.world.lodgeMapName).toBe('Dawnroot Lodge');
  });

  it('keeps transition fades short and honest (no artificial delays)', () => {
    expect(gameConfig.transition.fadeOutMs).toBeGreaterThanOrEqual(250);
    expect(gameConfig.transition.fadeOutMs).toBeLessThanOrEqual(400);
    expect(gameConfig.transition.fadeInMs).toBeGreaterThanOrEqual(250);
    expect(gameConfig.transition.fadeInMs).toBeLessThanOrEqual(400);
    expect(gameConfig.transition.reducedMotionFadeMs).toBeLessThan(gameConfig.transition.fadeOutMs);
  });

  it('documents the default audio volumes used by settings', () => {
    expect(gameConfig.audio.defaultMasterVolume).toBe(80);
    expect(gameConfig.audio.defaultMusicVolume).toBe(55);
    expect(gameConfig.audio.defaultEffectsVolume).toBe(70);
  });
});
