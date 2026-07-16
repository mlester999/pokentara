import { describe, expect, it } from 'vitest';
import { DEFAULT_REFERRAL_COOKIE_NAME } from '@pokentara/account-core';
import { hashSessionToken } from '../session';
import { fakeWallet } from '../testing/fake-wallets';
import { testAppearance } from '../testing/fake-gateway';
import { makeApp, postJson, type TestApp } from './helpers';

/** Establish an account + session directly (route-level login is covered in
 * auth-routes.test.ts); the cookie carries the raw opaque token. */
async function signedIn(
  options: { onboarded?: boolean } = {},
): Promise<TestApp & { cookie: string; accountId: string }> {
  const { app, fake } = await makeApp();
  const account = fake.addAccount({
    ...((options.onboarded ?? true)
      ? {
          onboardingStatus: 'complete' as const,
          username: 'Marky',
          appearance: testAppearance,
        }
      : {}),
    wallet: {
      address: fakeWallet('onboarded').address,
      network: 'devnet',
      verifiedAt: '2026-07-16T00:00:00.000Z',
      lastAuthenticatedAt: '2026-07-16T01:00:00.000Z',
    },
  });
  const token = 'f'.repeat(64);
  await fake.createSession(
    account.id,
    hashSessionToken(token),
    new Date(Date.now() + 86_400_000).toISOString(),
  );
  return { app, fake, cookie: `pk_session=${token}`, accountId: account.id };
}

describe('onboarding', () => {
  it('requires authentication', async () => {
    const { app } = await makeApp();
    const res = await postJson(app, '/onboarding/complete', {
      username: 'Marky',
      appearance: testAppearance,
    });
    expect(res.statusCode).toBe(401);
  });

  it('validates the username and appearance before touching the database', async () => {
    const { app, fake, cookie } = await signedIn({ onboarded: false });
    const badName = await postJson(
      app,
      '/onboarding/complete',
      { username: '_MARKY', appearance: testAppearance },
      { cookie },
    );
    expect(badName.statusCode).toBe(400);
    expect(badName.json()).toEqual({ error: 'username-leading-underscore' });

    const badLook = await postJson(
      app,
      '/onboarding/complete',
      { username: 'Marky', appearance: { ...testAppearance, hairStyle: 'mohawk' } },
      { cookie },
    );
    expect(badLook.statusCode).toBe(400);
    expect(badLook.json()).toEqual({ error: 'appearance-invalid' });
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('completes onboarding through the atomic database function', async () => {
    const { app, fake, cookie, accountId } = await signedIn({ onboarded: false });
    const res = await postJson(
      app,
      '/onboarding/complete',
      { username: 'Marky', appearance: testAppearance },
      { cookie },
    );
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'onboarded' });
    expect(fake.rpcCalls).toEqual([
      {
        fn: 'complete_onboarding',
        accountId,
        args: {
          p_username: 'Marky',
          p_appearance: testAppearance,
          p_captured_code: null,
          p_captured_at: null,
        },
      },
    ]);
  });

  it('forwards the preserved HttpOnly referral attribution and clears it after', async () => {
    const { app, fake, cookie } = await signedIn({ onboarded: false });
    const refCookie = `${DEFAULT_REFERRAL_COOKIE_NAME}=${encodeURIComponent(
      JSON.stringify({ code: 'q29sz4s', at: '2026-07-01T00:00:00.000Z' }),
    )}`;
    const res = await postJson(
      app,
      '/onboarding/complete',
      { username: 'Marky', appearance: testAppearance },
      { cookie: `${cookie}; ${refCookie}` },
    );
    expect(res.statusCode).toBe(200);
    expect(fake.rpcCalls[0]?.args).toMatchObject({
      p_captured_code: 'Q29SZ4S',
      p_captured_at: '2026-07-01T00:00:00.000Z',
    });
    const cleared = res.cookies.find((c) => c.name === DEFAULT_REFERRAL_COOKIE_NAME);
    expect(cleared?.value).toBe('');
  });

  it('maps a simultaneous username claim to 409', async () => {
    const { app, fake, cookie } = await signedIn({ onboarded: false });
    fake.rpcHandler = () => ({ status: 'domain-error', code: 'username_taken' });
    const res = await postJson(
      app,
      '/onboarding/complete',
      { username: 'Marky', appearance: testAppearance },
      { cookie },
    );
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'username-taken' });
  });
});

describe('username', () => {
  it('reports availability without asserting a claim', async () => {
    const { app, fake } = await makeApp();
    fake.addAccount({ username: 'Taken' });

    const free = await app.inject({
      method: 'GET',
      url: '/account/username-availability?username=Marky',
    });
    expect(free.json()).toEqual({ available: true, reason: null });

    const taken = await app.inject({
      method: 'GET',
      url: '/account/username-availability?username=TAKEN',
    });
    expect(taken.json()).toEqual({ available: false, reason: 'username-taken' });

    const reserved = await app.inject({
      method: 'GET',
      url: '/account/username-availability?username=admin',
    });
    expect(reserved.json()).toEqual({ available: false, reason: 'username-reserved' });
  });

  it('changes the username through the audited database function', async () => {
    const { app, fake, cookie, accountId } = await signedIn();
    const res = await postJson(app, '/account/username', { username: 'MarkyTwo' }, { cookie });
    expect(res.json()).toEqual({ status: 'username-changed' });
    expect(fake.rpcCalls).toEqual([
      { fn: 'change_username', accountId, args: { p_new_username: 'MarkyTwo' } },
    ]);
  });

  it('surfaces the server-enforced cooldown', async () => {
    const { app, fake, cookie } = await signedIn();
    fake.rpcHandler = () => ({ status: 'domain-error', code: 'username_cooldown' });
    const res = await postJson(app, '/account/username', { username: 'MarkyTwo' }, { cookie });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'username-cooldown' });
  });
});

describe('appearance', () => {
  it('rejects unknown asset identifiers outright', async () => {
    const { app, fake, cookie } = await signedIn();
    const res = await postJson(
      app,
      '/account/appearance',
      { appearance: { ...testAppearance, outfitPalette: 'https://evil.example/sprite.png' } },
      { cookie },
    );
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'appearance-invalid' });
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it('updates a valid appearance through the database function', async () => {
    const { app, fake, cookie, accountId } = await signedIn();
    const next = { ...testAppearance, hairStyle: 'long', outfitPalette: 'outfit-plum' };
    const res = await postJson(app, '/account/appearance', { appearance: next }, { cookie });
    expect(res.json()).toEqual({ status: 'appearance-updated' });
    expect(fake.rpcCalls).toEqual([
      { fn: 'update_character_appearance', accountId, args: { p_appearance: next } },
    ]);
  });
});

describe('profile', () => {
  it('returns the account profile with the wallet identity, never an email', async () => {
    const { app, cookie } = await signedIn();
    const res = await app.inject({ method: 'GET', url: '/account/profile', headers: { cookie } });
    expect(res.json()).toEqual({
      username: 'Marky',
      usernameChangedAt: null,
      onboardingComplete: true,
      appearance: testAppearance,
      wallet: {
        address: fakeWallet('onboarded').address,
        network: 'devnet',
        verifiedAt: '2026-07-16T00:00:00.000Z',
        lastAuthenticatedAt: '2026-07-16T01:00:00.000Z',
      },
    });
    expect(res.payload).not.toContain('email');
    expect(res.payload).not.toContain('password');
  });

  it('requires a session', async () => {
    const { app } = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/account/profile' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthenticated' });
  });
});
