import { describe, expect, it } from 'vitest';
import { authModeLabel, resolveClientAuthMode } from '../auth-mode';

const API = 'http://localhost:4001';

describe('resolveClientAuthMode', () => {
  it('accepts hosted mode with a valid API URL in production', () => {
    const r = resolveClientAuthMode({ rawMode: 'hosted', apiUrl: API, production: true });
    expect(r).toEqual({ mode: 'hosted', apiUrl: API, defaulted: false });
  });

  it('accepts hosted mode in development too', () => {
    const r = resolveClientAuthMode({ rawMode: 'hosted', apiUrl: API, production: false });
    expect(r.mode).toBe('hosted');
  });

  it('rejects hosted mode without an API URL', () => {
    const r = resolveClientAuthMode({ rawMode: 'hosted', apiUrl: undefined, production: true });
    expect(r.mode).toBe('misconfigured');
  });

  it('rejects fake mode in production', () => {
    const r = resolveClientAuthMode({ rawMode: 'fake', apiUrl: API, production: true });
    expect(r.mode).toBe('misconfigured');
  });

  it('rejects disabled mode in production', () => {
    const r = resolveClientAuthMode({ rawMode: 'disabled', apiUrl: undefined, production: true });
    expect(r.mode).toBe('misconfigured');
  });

  it('fails closed when the mode is missing in production', () => {
    const r = resolveClientAuthMode({ rawMode: undefined, apiUrl: API, production: true });
    expect(r.mode).toBe('misconfigured');
  });

  it('never selects a mode implicitly from API URL presence', () => {
    // Development, API URL set, no mode: the default is still `disabled`,
    // not an inferred authenticated mode.
    const withUrl = resolveClientAuthMode({ rawMode: undefined, apiUrl: API, production: false });
    const withoutUrl = resolveClientAuthMode({
      rawMode: undefined,
      apiUrl: undefined,
      production: false,
    });
    expect(withUrl).toEqual({ mode: 'disabled', defaulted: true });
    expect(withoutUrl).toEqual({ mode: 'disabled', defaulted: true });
  });

  it('accepts explicit fake mode in development with an API URL', () => {
    const r = resolveClientAuthMode({ rawMode: 'fake', apiUrl: API, production: false });
    expect(r).toEqual({ mode: 'fake', apiUrl: API, defaulted: false });
  });

  it('rejects fake mode in development without an API URL', () => {
    const r = resolveClientAuthMode({ rawMode: 'fake', apiUrl: undefined, production: false });
    expect(r.mode).toBe('misconfigured');
  });

  it('accepts explicit disabled mode in development and marks it non-defaulted', () => {
    const r = resolveClientAuthMode({ rawMode: 'disabled', apiUrl: undefined, production: false });
    expect(r).toEqual({ mode: 'disabled', defaulted: false });
  });

  it('rejects unknown mode values in both environments', () => {
    for (const production of [true, false]) {
      const r = resolveClientAuthMode({ rawMode: 'wanderer', apiUrl: API, production });
      expect(r.mode).toBe('misconfigured');
    }
  });

  it('normalizes casing and whitespace', () => {
    const r = resolveClientAuthMode({ rawMode: '  Hosted ', apiUrl: API, production: true });
    expect(r.mode).toBe('hosted');
  });

  it('problem messages name no values', () => {
    const r = resolveClientAuthMode({ rawMode: 'fake', apiUrl: API, production: true });
    if (r.mode !== 'misconfigured') throw new Error('expected misconfigured');
    expect(r.problems.join(' ')).not.toContain(API);
  });
});

describe('authModeLabel', () => {
  it('labels every mode distinctly', () => {
    expect(authModeLabel('hosted')).toBe('Signed in');
    expect(authModeLabel('fake')).toBe('Test mode');
    expect(authModeLabel('disabled')).toBe('Local dev');
  });
});
