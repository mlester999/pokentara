import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REFERRAL_COOKIE_NAME,
  DEFAULT_SESSION_COOKIE_NAME,
  referralCookieSettings,
  sessionCookieSettings,
} from '../cookies';
import { REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS } from '../referral';

describe('session cookie settings', () => {
  it('is HttpOnly, Lax, path=/ and Secure by default in production', () => {
    const cookie = sessionCookieSettings({}, true);
    expect(cookie).toMatchObject({
      name: DEFAULT_SESSION_COOKIE_NAME,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('allows insecure cookies only outside production', () => {
    expect(sessionCookieSettings({ secure: false }, false).secure).toBe(false);
    expect(() => sessionCookieSettings({ secure: false }, true)).toThrow(/Secure in production/);
  });

  it('rejects SameSite=None without Secure by construction', () => {
    expect(() => sessionCookieSettings({ sameSite: 'none', secure: false }, false)).toThrow(
      /SameSite=None/,
    );
    expect(sessionCookieSettings({ sameSite: 'none', secure: true }, true).sameSite).toBe('none');
  });

  it('validates the cookie name and configurable domain', () => {
    expect(() => sessionCookieSettings({ name: 'bad name;' }, false)).toThrow();
    const cookie = sessionCookieSettings({ domain: '.pokentara.com' }, true);
    expect(cookie.domain).toBe('.pokentara.com');
    expect(sessionCookieSettings({}, true).domain).toBeUndefined();
  });

  it('rejects invalid SameSite values', () => {
    expect(() => sessionCookieSettings({ sameSite: 'sometimes' }, false)).toThrow();
  });
});

describe('referral attribution cookie', () => {
  it('is HttpOnly, SameSite=Lax with the 30-day window', () => {
    const cookie = referralCookieSettings(true);
    expect(cookie).toMatchObject({
      name: DEFAULT_REFERRAL_COOKIE_NAME,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAgeSeconds: REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS,
    });
    expect(referralCookieSettings(false).secure).toBe(false);
  });
});
