import { describe, expect, it } from 'vitest';
import { normalizeUsername, validateUsername, RESERVED_USERNAMES } from '../username';

describe('normalizeUsername', () => {
  it('lowercases for case-insensitive comparison while display keeps casing', () => {
    expect(normalizeUsername('MARKY')).toBe('marky');
    expect(normalizeUsername('Marky_One')).toBe('marky_one');
  });
});

describe('validateUsername', () => {
  it('accepts the documented valid examples', () => {
    for (const name of ['MARKY', 'Marky', 'MARKY123', 'Marky_One']) {
      expect(validateUsername(name).ok, name).toBe(true);
    }
  });

  it('rejects the documented invalid examples', () => {
    expect(validateUsername('_MARKY').errors).toContain('leading-underscore');
    expect(validateUsername('MARKY_').errors).toContain('trailing-underscore');
    expect(validateUsername('MARK Y').errors).toContain('invalid-characters');
    expect(validateUsername('MA').errors).toContain('too-short');
    expect(validateUsername('MARKY!!!').errors).toContain('invalid-characters');
    expect(validateUsername('ADMIN').errors).toContain('reserved');
  });

  it('enforces the 3–16 length bounds exactly', () => {
    expect(validateUsername('abc').ok).toBe(true);
    expect(validateUsername('a'.repeat(16)).ok).toBe(true);
    expect(validateUsername('a'.repeat(17)).errors).toContain('too-long');
  });

  it('rejects repeated separators', () => {
    expect(validateUsername('Marky__One').errors).toContain('repeated-separator');
  });

  it('rejects every reserved name in any casing', () => {
    for (const reserved of RESERVED_USERNAMES) {
      expect(validateUsername(reserved.toUpperCase()).errors, reserved).toContain('reserved');
      expect(validateUsername(reserved).errors, reserved).toContain('reserved');
    }
  });

  it('collects multiple failures at once', () => {
    const result = validateUsername('_a');
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(expect.arrayContaining(['too-short', 'leading-underscore']));
  });
});
