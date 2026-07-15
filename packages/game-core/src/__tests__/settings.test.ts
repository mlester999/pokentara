import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  parseSettings,
  serializeSettings,
  shouldShowTouchControls,
} from '../settings';

describe('parseSettings', () => {
  it('returns defaults for null/undefined/empty input', () => {
    expect(parseSettings(null)).toEqual(defaultSettings);
    expect(parseSettings(undefined)).toEqual(defaultSettings);
    expect(parseSettings('')).toEqual(defaultSettings);
  });

  it('returns defaults for corrupted JSON', () => {
    expect(parseSettings('{not json')).toEqual(defaultSettings);
    expect(parseSettings('42')).toEqual(defaultSettings);
  });

  it('round-trips valid settings', () => {
    const custom = {
      ...defaultSettings,
      reducedMotion: true,
      touchControls: 'visible',
      interfaceScale: 110,
      musicVolume: 30,
      effectsMuted: true,
    } as const;
    expect(parseSettings(serializeSettings(custom))).toEqual(custom);
  });

  it('degrades invalid fields to defaults while keeping valid ones', () => {
    const parsed = parseSettings(
      JSON.stringify({ reducedMotion: true, touchControls: 'sideways', interfaceScale: 250 }),
    );
    expect(parsed).toEqual({ ...defaultSettings, reducedMotion: true });
  });

  it('fills missing fields with defaults', () => {
    expect(parseSettings(JSON.stringify({ reducedMotion: true }))).toEqual({
      ...defaultSettings,
      reducedMotion: true,
    });
  });
});

describe('shouldShowTouchControls', () => {
  it('auto follows device touch capability', () => {
    expect(shouldShowTouchControls('auto', true)).toBe(true);
    expect(shouldShowTouchControls('auto', false)).toBe(false);
  });

  it('visible and hidden override the device capability', () => {
    expect(shouldShowTouchControls('visible', false)).toBe(true);
    expect(shouldShowTouchControls('hidden', true)).toBe(false);
  });
});
