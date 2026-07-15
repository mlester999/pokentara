import { describe, expect, it } from 'vitest';
import { gameConfig } from '@pokentara/config';

/**
 * The approved future multiplayer requirement is recorded as configuration
 * only (no channel system exists in Phase 1). This pins the single source
 * of truth so later phases cannot silently drift from the approved value.
 */
describe('future multiplayer channel configuration', () => {
  it('records the approved default channel capacity of 40', () => {
    expect(gameConfig.multiplayer.defaultChannelCapacity).toBe(40);
  });

  it('keeps capacity a positive whole number of players', () => {
    expect(Number.isInteger(gameConfig.multiplayer.defaultChannelCapacity)).toBe(true);
    expect(gameConfig.multiplayer.defaultChannelCapacity).toBeGreaterThan(0);
  });
});
