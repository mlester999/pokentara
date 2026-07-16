import { describe, expect, it } from 'vitest';
import { DEFAULT_REFERRAL_COOKIE_NAME } from '@pokentara/account-core';
import { hashSessionToken } from '../session';
import { testAppearance } from '../testing/fake-gateway';
import { makeApp, postJson, type InjectResponse } from './helpers';

function refCookie(res: InjectResponse) {
  return res.cookies.find((cookie) => cookie.name === DEFAULT_REFERRAL_COOKIE_NAME);
}

describe('referral landing capture', () => {
  it('sets an HttpOnly first-touch cookie for a valid code', async () => {
    const { app, fake } = await makeApp();
    fake.referralCodes.set('Q29SZ4S', 'user-9');

    const res = await postJson(app, '/referral/capture', { code: 'q29sz4s' });
    expect(res.statusCode).toBe(204);
    const cookie = refCookie(res);
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite?.toLowerCase()).toBe('lax');
    expect(decodeURIComponent(cookie!.value)).toContain('"code":"Q29SZ4S"');
    // The referrer's identity never appears in browser-readable state.
    expect(cookie!.value).not.toContain('user-9');
    expect(fake.referralEvents).toEqual([{ code: 'Q29SZ4S', status: 'captured' }]);
  });

  it('never overwrites an existing first-touch attribution', async () => {
    const { app, fake } = await makeApp();
    fake.referralCodes.set('FIRSTAA', 'user-1');
    fake.referralCodes.set('SECONDB', 'user-2');

    const first = await postJson(app, '/referral/capture', { code: 'FIRSTAA' });
    const existing = `${DEFAULT_REFERRAL_COOKIE_NAME}=${refCookie(first)!.value}`;
    const second = await postJson(
      app,
      '/referral/capture',
      { code: 'SECONDB' },
      { cookie: existing },
    );

    expect(second.statusCode).toBe(204);
    expect(refCookie(second)).toBeUndefined();
    expect(fake.referralEvents).toEqual([{ code: 'FIRSTAA', status: 'captured' }]);
  });

  it('lets the landing load normally for an invalid code and records the rejection', async () => {
    const { app, fake } = await makeApp();
    const res = await postJson(app, '/referral/capture', { code: 'UNKNOWN' });
    expect(res.statusCode).toBe(204);
    expect(refCookie(res)).toBeUndefined();
    expect(fake.referralEvents).toEqual([{ code: 'UNKNOWN', status: 'rejected' }]);
  });

  it('ignores malformed codes without an error response', async () => {
    const { app, fake } = await makeApp();
    const res = await postJson(app, '/referral/capture', { code: 'x'.repeat(40) });
    expect(res.statusCode).toBe(204);
    expect(refCookie(res)).toBeUndefined();
    expect(fake.referralEvents).toEqual([]);
  });
});

describe('referral settings', () => {
  async function signedIn() {
    const { app, fake } = await makeApp();
    const account = fake.addAccount({
      onboardingStatus: 'complete',
      username: 'Marky',
      appearance: testAppearance,
    });
    const token = 'e'.repeat(64);
    await fake.createSession(
      account.id,
      hashSessionToken(token),
      new Date(Date.now() + 86_400_000).toISOString(),
    );
    return { app, fake, cookie: `pk_session=${token}`, accountId: account.id };
  }

  it('returns the real referral overview with the public /?ref= URL', async () => {
    const { app, cookie } = await signedIn();
    const res = await app.inject({ method: 'GET', url: '/account/referral', headers: { cookie } });
    expect(res.json()).toEqual({
      referralCode: 'Q29SZ4S',
      referralUrl: 'http://localhost:3005/?ref=Q29SZ4S',
      referralCount: 0,
      codeChangedAt: null,
    });
  });

  it('validates custom codes before the database claim', async () => {
    const { app, fake, cookie } = await signedIn();
    const tooShort = await postJson(app, '/account/referral-code', { code: 'AB' }, { cookie });
    expect(tooShort.statusCode).toBe(400);
    expect(tooShort.json()).toEqual({ error: 'referral-too-short' });

    const underscore = await postJson(
      app,
      '/account/referral-code',
      { code: 'MARKY_ONE' },
      { cookie },
    );
    expect(underscore.statusCode).toBe(400);

    const reserved = await postJson(app, '/account/referral-code', { code: 'admin' }, { cookie });
    expect(reserved.statusCode).toBe(400);
    expect(reserved.json()).toEqual({ error: 'referral-reserved' });

    const profane = await postJson(app, '/account/referral-code', { code: 'XFUCKX' }, { cookie });
    expect(profane.statusCode).toBe(400);
    expect(profane.json()).toEqual({ error: 'referral-blocked-term' });
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('claims a valid custom code through the database function', async () => {
    const { app, fake, cookie, accountId } = await signedIn();
    const res = await postJson(app, '/account/referral-code', { code: 'markyyester' }, { cookie });
    expect(res.json()).toEqual({ status: 'referral-changed', referralCode: 'NEWCODE' });
    expect(fake.rpcCalls).toEqual([
      { fn: 'change_referral_code', accountId, args: { p_new_code: 'markyyester' } },
    ]);
  });

  it('maps concurrent claims and cooldowns to distinct public codes', async () => {
    const { app, fake, cookie } = await signedIn();
    fake.rpcHandler = () => ({ status: 'domain-error', code: 'referral_taken' });
    const taken = await postJson(app, '/account/referral-code', { code: 'MARKYY' }, { cookie });
    expect(taken.statusCode).toBe(409);
    expect(taken.json()).toEqual({ error: 'referral-taken' });

    fake.rpcHandler = () => ({ status: 'domain-error', code: 'referral_cooldown' });
    const cooling = await postJson(app, '/account/referral-code', { code: 'MARKYY' }, { cookie });
    expect(cooling.statusCode).toBe(400);
    expect(cooling.json()).toEqual({ error: 'referral-cooldown' });
  });
});
