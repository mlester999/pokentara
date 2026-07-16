import { describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE_MAX_BYTES,
  checkSessionCookieSize,
  serializedSetCookieBytes,
  sessionCookieSettings,
} from '../cookies';

/**
 * The session cookie carries ONE opaque value: the 64-hex-character random
 * session token (256 bits, hashed at rest server-side). Nothing decodable,
 * no JWT, no wallet signature. The size guard stays as a structural
 * invariant so a future cookie-payload change can never silently exceed
 * browser limits and get truncated.
 */
const opaqueToken = 'a'.repeat(64); // shape of generateSessionToken() output

const prodSettings = sessionCookieSettings(
  { domain: '.pokentara.example', secure: true, sameSite: 'lax' },
  true,
);

describe('session cookie size', () => {
  it('the opaque session token stays far under the limit', () => {
    const check = checkSessionCookieSize(opaqueToken, prodSettings);
    expect(check.ok).toBe(true);
    expect(check.bytes).toBeLessThan(SESSION_COOKIE_MAX_BYTES / 10);
  });

  it('a generously oversized future token shape with production attributes still fits', () => {
    // 10× the real token length — far beyond any planned change.
    const check = checkSessionCookieSize('f'.repeat(640), prodSettings);
    expect(check.ok).toBe(true);
  });

  it('an oversized value is rejected, never truncated', () => {
    const value = 'f'.repeat(SESSION_COOKIE_MAX_BYTES + 1);
    const check = checkSessionCookieSize(value, prodSettings);
    expect(check.ok).toBe(false);
    expect(check.bytes).toBeGreaterThan(SESSION_COOKIE_MAX_BYTES);
    // The check reports numbers only — the value itself is not echoed.
    expect(JSON.stringify(check)).not.toContain('ff');
  });

  it('measures the full serialized header including attributes', () => {
    const bare = serializedSetCookieBytes('v', { ...prodSettings, domain: undefined });
    const withDomain = serializedSetCookieBytes('v', prodSettings);
    expect(withDomain - bare).toBe('; Domain=.pokentara.example'.length);
    const expected =
      `${prodSettings.name}=v; Max-Age=${prodSettings.maxAgeSeconds}; ` +
      `Domain=.pokentara.example; Path=/; HttpOnly; Secure; SameSite=Lax`;
    expect(withDomain).toBe(new TextEncoder().encode(expected).byteLength);
  });

  it('accounts for percent-encoding of non-token characters', () => {
    // The real token is hex and never expands; the measurement still models
    // encodeURIComponent so any future payload change is measured honestly.
    const bytes = serializedSetCookieBytes('{"v":1}', prodSettings);
    expect(bytes).toBeGreaterThan(serializedSetCookieBytes('xxxxxxx', prodSettings));
  });
});
