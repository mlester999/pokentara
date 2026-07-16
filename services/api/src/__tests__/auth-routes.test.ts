import { describe, expect, it } from 'vitest';
import { DEFAULT_SESSION_COOKIE_NAME } from '@pokentara/account-core';
import { fakeWallet, signWithFakeWallet } from '../testing/fake-wallets';
import { testAppearance } from '../testing/fake-gateway';
import {
  GAME_ORIGIN,
  cookiesFrom,
  findCookie,
  makeApp,
  makeUnconfiguredApp,
  mutationHeaders,
  postJson,
  type TestApp,
} from './helpers';

/** Full wallet login through the real routes with a REAL signature. */
async function walletLogin(context: TestApp, label: 'onboarded' | 'fresh' | 'third' = 'third') {
  const wallet = fakeWallet(label);
  const challengeRes = await postJson(context.app, '/auth/challenge', {
    address: wallet.address,
    network: 'devnet',
  });
  expect(challengeRes.statusCode).toBe(200);
  const challenge = challengeRes.json() as { message: string; nonce: string };
  const verifyRes = await postJson(context.app, '/auth/verify', {
    address: wallet.address,
    nonce: challenge.nonce,
    signature: signWithFakeWallet(label, challenge.message),
  });
  return { wallet, challenge, verifyRes };
}

describe('health', () => {
  it('reports account configuration honestly', async () => {
    const { app } = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', service: 'api', accountsConfigured: true });
  });

  it('starts without the account group and answers 503 on account routes', async () => {
    const app = await makeUnconfiguredApp();
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.json()).toMatchObject({ status: 'ok', accountsConfigured: false });
    for (const url of ['/auth/session', '/auth/challenge', '/account/profile']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ error: 'auth-not-configured' });
    }
  });
});

describe('CSRF gate', () => {
  it('rejects mutations without an Origin header', async () => {
    const { app } = await makeApp();
    const res = await app.inject({
      method: 'POST',
      url: '/auth/challenge',
      payload: { address: fakeWallet('third').address },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'forbidden' });
  });

  it('rejects mutations from a non-allowlisted origin', async () => {
    const { app } = await makeApp();
    const res = await postJson(
      app,
      '/auth/challenge',
      { address: fakeWallet('third').address },
      { origin: 'https://evil.example' },
    );
    expect(res.statusCode).toBe(403);
  });

  it('never reflects a foreign origin in CORS headers', async () => {
    const { app } = await makeApp();
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/auth/challenge',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('challenge issuance', () => {
  it('rejects malformed wallet addresses', async () => {
    const { app } = await makeApp();
    const res = await postJson(app, '/auth/challenge', { address: 'O0Il-not-base58-at-all-xx' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid-request' });
    const res2 = await postJson(app, '/auth/challenge', {
      address: 'z'.repeat(44), // plausible length, decodes to 33 bytes
    });
    expect(res2.statusCode).toBe(400);
    expect(res2.json()).toEqual({ error: 'wallet-invalid' });
  });

  it('rejects a network other than the configured one', async () => {
    const { app } = await makeApp();
    const res = await postJson(app, '/auth/challenge', {
      address: fakeWallet('third').address,
      network: 'mainnet-beta',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'wrong-network' });
  });

  it('binds the message to wallet, origin, network, nonce and expiry', async () => {
    const { app } = await makeApp();
    const address = fakeWallet('third').address;
    const res = await postJson(app, '/auth/challenge', { address, network: 'devnet' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { message: string; nonce: string; expiresAt: string };
    expect(body.message).toContain(address);
    expect(body.message).toContain('localhost:3005 wants you to sign in');
    expect(body.message).toContain('Chain ID: solana:devnet');
    expect(body.message).toContain(`Nonce: ${body.nonce}`);
    expect(body.message).toContain('No blockchain transaction will occur');
    expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now());
  });
});

describe('signature verification', () => {
  it('first login creates the account and sets an HttpOnly session cookie', async () => {
    const context = await makeApp();
    const { verifyRes } = await walletLogin(context, 'third');
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json()).toEqual({
      status: 'ok',
      created: true,
      onboardingComplete: false,
      username: null,
    });
    const cookie = findCookie(verifyRes, DEFAULT_SESSION_COOKIE_NAME);
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite?.toLowerCase()).toBe('lax');
    // The opaque token appears only in the Set-Cookie header, never the body.
    expect(verifyRes.payload).not.toContain(cookie!.value);
  });

  it('repeat login with the same wallet loads the same account', async () => {
    const context = await makeApp();
    await walletLogin(context, 'third');
    const { verifyRes } = await walletLogin(context, 'third');
    expect(verifyRes.json()).toMatchObject({ status: 'ok', created: false });
    expect(context.fake.accounts.size).toBe(1);
  });

  it('a different wallet creates a different account', async () => {
    const context = await makeApp();
    await walletLogin(context, 'third');
    await walletLogin(context, 'fresh');
    expect(context.fake.accounts.size).toBe(2);
  });

  it('rejects a signature from the wrong wallet', async () => {
    const context = await makeApp();
    const address = fakeWallet('third').address;
    const challengeRes = await postJson(context.app, '/auth/challenge', {
      address,
      network: 'devnet',
    });
    const challenge = challengeRes.json() as { message: string; nonce: string };
    const res = await postJson(context.app, '/auth/verify', {
      address,
      nonce: challenge.nonce,
      // Signed by a DIFFERENT key than the address claims.
      signature: signWithFakeWallet('fresh', challenge.message),
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'signature-invalid' });
    expect(context.fake.accounts.size).toBe(0);
  });

  it('rejects a signature over a modified message', async () => {
    const context = await makeApp();
    const address = fakeWallet('third').address;
    const challengeRes = await postJson(context.app, '/auth/challenge', {
      address,
      network: 'devnet',
    });
    const challenge = challengeRes.json() as { message: string; nonce: string };
    const res = await postJson(context.app, '/auth/verify', {
      address,
      nonce: challenge.nonce,
      signature: signWithFakeWallet('third', `${challenge.message}\nEXTRA LINE`),
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'signature-invalid' });
  });

  it('rejects a replayed nonce (single-use, atomic)', async () => {
    const context = await makeApp();
    const { wallet, challenge, verifyRes } = await walletLogin(context, 'third');
    expect(verifyRes.statusCode).toBe(200);
    const replay = await postJson(context.app, '/auth/verify', {
      address: wallet.address,
      nonce: challenge.nonce,
      signature: signWithFakeWallet('third', challenge.message),
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json()).toEqual({ error: 'challenge-invalid' });
  });

  it('rejects an expired challenge', async () => {
    const context = await makeApp();
    const address = fakeWallet('third').address;
    const challengeRes = await postJson(context.app, '/auth/challenge', {
      address,
      network: 'devnet',
    });
    const challenge = challengeRes.json() as { message: string; nonce: string };
    const stored = context.fake.challenges.get(challenge.nonce)!;
    stored.expiresAt = new Date(Date.now() - 1000).toISOString();
    const res = await postJson(context.app, '/auth/verify', {
      address,
      nonce: challenge.nonce,
      signature: signWithFakeWallet('third', challenge.message),
    });
    expect(res.statusCode).toBe(410);
    expect(res.json()).toEqual({ error: 'challenge-expired' });
  });

  it('rejects verification from a different origin than the challenge', async () => {
    const context = await makeApp();
    const address = fakeWallet('third').address;
    const challengeRes = await postJson(context.app, '/auth/challenge', {
      address,
      network: 'devnet',
    });
    const challenge = challengeRes.json() as { message: string; nonce: string };
    const res = await context.app.inject({
      method: 'POST',
      url: '/auth/verify',
      payload: {
        address,
        nonce: challenge.nonce,
        signature: signWithFakeWallet('third', challenge.message),
      },
      headers: mutationHeaders(GAME_ORIGIN),
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'challenge-invalid' });
  });

  it('rejects malformed signatures without touching the challenge store', async () => {
    const context = await makeApp();
    const res = await postJson(context.app, '/auth/verify', {
      address: fakeWallet('third').address,
      nonce: 'SOME-NONCE-VALUE-HERE',
      signature: 'not-base64!!',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'signature-invalid' });
  });
});

describe('sessions', () => {
  it('reports unauthenticated with no cookie', async () => {
    const { app } = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/auth/session' });
    expect(res.json()).toEqual({ authenticated: false });
  });

  it('returns the public account state for a live session', async () => {
    const context = await makeApp();
    const onboarded = context.fake.addAccount({
      onboardingStatus: 'complete',
      username: 'Marky',
      appearance: testAppearance,
      wallet: {
        address: fakeWallet('onboarded').address,
        network: 'devnet',
        verifiedAt: '2026-07-16T00:00:00.000Z',
        lastAuthenticatedAt: '2026-07-16T00:00:00.000Z',
      },
    });
    void onboarded;
    const { verifyRes } = await walletLogin(context, 'onboarded');
    const res = await context.app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: cookiesFrom(verifyRes) },
    });
    expect(res.json()).toEqual({
      authenticated: true,
      onboardingComplete: true,
      username: 'Marky',
      appearance: testAppearance,
      wallet: { address: fakeWallet('onboarded').address, network: 'devnet' },
    });
  });

  it('rotates the cookie once the session token is old enough', async () => {
    const context = await makeApp();
    const { verifyRes } = await walletLogin(context, 'third');
    const original = findCookie(verifyRes, DEFAULT_SESSION_COOKIE_NAME)!;
    // Age the session past the 24h rotation threshold.
    const [session] = [...context.fake.sessions.values()];
    session!.rotatedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();

    const res = await context.app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: cookiesFrom(verifyRes) },
    });
    expect(res.json()).toMatchObject({ authenticated: true });
    const rotated = findCookie(res, DEFAULT_SESSION_COOKIE_NAME);
    expect(rotated).toBeDefined();
    expect(rotated!.value).not.toBe(original.value);

    // The old token no longer resolves.
    const stale = await context.app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: cookiesFrom(verifyRes) },
    });
    expect(stale.json()).toEqual({ authenticated: false });
  });

  it('an expired session reports expired and clears the cookie', async () => {
    const context = await makeApp();
    const { verifyRes } = await walletLogin(context, 'third');
    const [session] = [...context.fake.sessions.values()];
    session!.expiresAt = new Date(Date.now() - 1000).toISOString();
    const res = await context.app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: cookiesFrom(verifyRes) },
    });
    expect(res.json()).toEqual({ authenticated: false, expired: true });
    expect(findCookie(res, DEFAULT_SESSION_COOKIE_NAME)?.value).toBe('');
  });

  it('signout revokes the current session and clears the cookie', async () => {
    const context = await makeApp();
    const { verifyRes } = await walletLogin(context, 'third');
    const res = await postJson(
      context.app,
      '/auth/signout',
      {},
      { cookie: cookiesFrom(verifyRes) },
    );
    expect(res.json()).toEqual({ status: 'signed-out' });
    expect(findCookie(res, DEFAULT_SESSION_COOKIE_NAME)?.value).toBe('');
    // The revoked session no longer authenticates.
    const after = await context.app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: cookiesFrom(verifyRes) },
    });
    expect(after.json()).toEqual({ authenticated: false, expired: true });
  });

  it('signout-all revokes every session for the account and audits it', async () => {
    const context = await makeApp();
    const first = await walletLogin(context, 'third');
    const second = await walletLogin(context, 'third');
    expect(context.fake.sessions.size).toBe(2);

    const res = await postJson(
      context.app,
      '/auth/signout-all',
      {},
      { cookie: cookiesFrom(second.verifyRes) },
    );
    expect(res.json()).toEqual({ status: 'signed-out-all' });
    expect(
      context.fake.auditEvents.filter((event) => event.eventType === 'all_sessions_signed_out'),
    ).toHaveLength(1);

    for (const verify of [first.verifyRes, second.verifyRes]) {
      const check = await context.app.inject({
        method: 'GET',
        url: '/auth/session',
        headers: { cookie: cookiesFrom(verify) },
      });
      expect(check.json()).toEqual({ authenticated: false, expired: true });
    }
  });
});
