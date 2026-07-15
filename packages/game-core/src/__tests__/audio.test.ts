import { describe, expect, it } from 'vitest';
import {
  canPlayEffect,
  categoryGain,
  clampVolume,
  effectiveGain,
  resolveMusicChange,
  resolveMusicForMap,
} from '../audio';
import { defaultSettings, parseSettings, serializeSettings } from '../settings';

describe('clampVolume', () => {
  it('clamps out-of-range numbers into [0, 100]', () => {
    expect(clampVolume(150, 80)).toBe(100);
    expect(clampVolume(-20, 80)).toBe(0);
    expect(clampVolume(100, 80)).toBe(100);
    expect(clampVolume(0, 80)).toBe(0);
  });

  it('rounds fractional volumes to whole numbers', () => {
    expect(clampVolume(54.6, 80)).toBe(55);
  });

  it('degrades non-numeric input to the fallback', () => {
    expect(clampVolume('70', 80)).toBe(80);
    expect(clampVolume(Number.NaN, 80)).toBe(80);
    expect(clampVolume(Infinity, 80)).toBe(80);
    expect(clampVolume(null, 80)).toBe(80);
  });
});

describe('effectiveGain / categoryGain', () => {
  it('maps volume to [0, 1] and mute to zero', () => {
    expect(effectiveGain(80, false)).toBeCloseTo(0.8);
    expect(effectiveGain(80, true)).toBe(0);
    expect(effectiveGain(0, false)).toBe(0);
  });

  it('routes a category through the master channel multiplicatively', () => {
    expect(categoryGain({ volume: 80, muted: false }, { volume: 55, muted: false })).toBeCloseTo(
      0.44,
    );
    expect(categoryGain({ volume: 80, muted: true }, { volume: 55, muted: false })).toBe(0);
    expect(categoryGain({ volume: 80, muted: false }, { volume: 55, muted: true })).toBe(0);
  });
});

describe('resolveMusicChange', () => {
  it('keeps the same track playing — never a duplicate restart', () => {
    expect(resolveMusicChange('dawnroot-day', 'dawnroot-day')).toEqual({ kind: 'keep' });
    expect(resolveMusicChange(null, null)).toEqual({ kind: 'keep' });
  });

  it('starts from silence and crossfades between different tracks', () => {
    expect(resolveMusicChange(null, 'dawnroot-day')).toEqual({
      kind: 'start',
      trackId: 'dawnroot-day',
    });
    expect(resolveMusicChange('dawnroot-day', 'dawnroot-lodge')).toEqual({
      kind: 'crossfade',
      trackId: 'dawnroot-lodge',
    });
  });

  it('stops when the destination has no music', () => {
    expect(resolveMusicChange('dawnroot-day', null)).toEqual({ kind: 'stop' });
  });
});

describe('resolveMusicForMap', () => {
  const mapping = [
    { mapId: 'dawnroot-crossing', musicTrackId: 'dawnroot-day' },
    { mapId: 'dawnroot-lodge', musicTrackId: 'dawnroot-lodge' },
    { mapId: 'silent-cave', musicTrackId: null },
  ];

  it('maps areas to their configured tracks', () => {
    expect(resolveMusicForMap('dawnroot-crossing', mapping)).toBe('dawnroot-day');
    expect(resolveMusicForMap('dawnroot-lodge', mapping)).toBe('dawnroot-lodge');
  });

  it('returns null for music-less or unknown maps', () => {
    expect(resolveMusicForMap('silent-cave', mapping)).toBeNull();
    expect(resolveMusicForMap('unknown', mapping)).toBeNull();
  });
});

describe('canPlayEffect', () => {
  it('always allows the first play, then rate-limits by interval', () => {
    expect(canPlayEffect(null, 1000, 60)).toBe(true);
    expect(canPlayEffect(1000, 1030, 60)).toBe(false);
    expect(canPlayEffect(1000, 1060, 60)).toBe(true);
  });
});

describe('audio settings persistence', () => {
  it('uses the documented defaults (master 80, music 55, effects 70, unmuted)', () => {
    expect(defaultSettings).toMatchObject({
      masterVolume: 80,
      masterMuted: false,
      musicVolume: 55,
      musicMuted: false,
      effectsVolume: 70,
      effectsMuted: false,
    });
  });

  it('migrates legacy Phase 1 settings without audio fields', () => {
    const legacy = JSON.stringify({
      reducedMotion: true,
      touchControls: 'visible',
      interfaceScale: 110,
    });
    expect(parseSettings(legacy)).toEqual({
      ...defaultSettings,
      reducedMotion: true,
      touchControls: 'visible',
      interfaceScale: 110,
    });
  });

  it('round-trips audio settings, preserving volume under mute', () => {
    const muted = {
      ...defaultSettings,
      musicVolume: 55,
      musicMuted: true,
      masterVolume: 25,
      effectsMuted: true,
    };
    const parsed = parseSettings(serializeSettings(muted));
    // The saved volume survives the mute so unmuting restores it.
    expect(parsed.musicVolume).toBe(55);
    expect(parsed.musicMuted).toBe(true);
    expect(parsed.effectsVolume).toBe(70);
    expect(parsed.effectsMuted).toBe(true);
    expect(parsed.masterVolume).toBe(25);
  });

  it('clamps stored volumes and recovers invalid audio values', () => {
    const parsed = parseSettings(
      JSON.stringify({
        masterVolume: 900,
        musicVolume: -5,
        effectsVolume: 'loud',
        masterMuted: 'yes',
        musicMuted: true,
      }),
    );
    expect(parsed.masterVolume).toBe(100);
    expect(parsed.musicVolume).toBe(0);
    expect(parsed.effectsVolume).toBe(defaultSettings.effectsVolume);
    expect(parsed.masterMuted).toBe(defaultSettings.masterMuted);
    expect(parsed.musicMuted).toBe(true);
  });
});
