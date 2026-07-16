import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHANGE_COOLDOWN_MS,
  canChangeNow,
  cooldownRemainingDays,
  cooldownRemainingMs,
} from '../cooldown';

const DAY = 24 * 60 * 60 * 1000;

describe('change cooldown', () => {
  it('defaults to 30 days', () => {
    expect(DEFAULT_CHANGE_COOLDOWN_MS).toBe(30 * DAY);
  });

  it('never-changed values are always allowed', () => {
    expect(canChangeNow(null, 123)).toBe(true);
    expect(cooldownRemainingMs(null, 123)).toBe(0);
  });

  it('blocks inside the window and releases exactly at its end', () => {
    const changedAt = 1_000_000;
    expect(canChangeNow(changedAt, changedAt + 29 * DAY)).toBe(false);
    expect(cooldownRemainingMs(changedAt, changedAt + 29 * DAY)).toBe(DAY);
    expect(canChangeNow(changedAt, changedAt + 30 * DAY)).toBe(true);
  });

  it('reports human-readable remaining days rounded up', () => {
    const changedAt = 0;
    expect(cooldownRemainingDays(changedAt, DAY / 2)).toBe(30);
    expect(cooldownRemainingDays(changedAt, 29 * DAY + 1)).toBe(1);
    expect(cooldownRemainingDays(changedAt, 30 * DAY)).toBe(0);
  });
});
