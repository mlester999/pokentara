import { describe, expect, it } from 'vitest';
import { verifyRealtimeTicket } from '@pokentara/realtime-protocol/ticket';
import { hashSessionToken } from '../session';
import { fakeWallet } from '../testing/fake-wallets';
import { testAppearance } from '../testing/fake-gateway';
import { configuredSource, makeApp, postJson, type TestApp } from './helpers';

const TICKET_SECRET = configuredSource.REALTIME_TICKET_SECRET!;

async function signedIn(
  options: { onboarded?: boolean; walletVerified?: boolean } = {},
): Promise<TestApp & { cookie: string; accountId: string; publicId: string }> {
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
      verifiedAt: (options.walletVerified ?? true) ? '2026-07-16T00:00:00.000Z' : null,
      lastAuthenticatedAt: '2026-07-16T01:00:00.000Z',
    },
  });
  const token = 'e'.repeat(64);
  await fake.createSession(
    account.id,
    hashSessionToken(token),
    new Date(Date.now() + 86_400_000).toISOString(),
  );
  return {
    app,
    fake,
    cookie: `pk_session=${token}`,
    accountId: account.id,
    publicId: account.publicId,
  };
}

describe('POST /realtime/ticket', () => {
  it('requires an authenticated session', async () => {
    const { app } = await makeApp();
    const res = await postJson(app, '/realtime/ticket', {});
    expect(res.statusCode).toBe(401);
  });

  it('refuses an account that has not completed onboarding', async () => {
    const { app, cookie } = await signedIn({ onboarded: false });
    const res = await postJson(app, '/realtime/ticket', {}, { cookie });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'onboarding-incomplete' });
  });

  it('refuses an account without a verified wallet', async () => {
    const { app, cookie } = await signedIn({ walletVerified: false });
    const res = await postJson(app, '/realtime/ticket', {}, { cookie });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'wallet-unverified' });
  });

  it('mints a short-lived signed ticket bound to the account', async () => {
    const { app, cookie, accountId, publicId } = await signedIn();
    const before = Date.now();
    const res = await postJson(app, '/realtime/ticket', {}, { cookie });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      ticket: string;
      expiresAt: string;
      gameServerUrl: string;
      protocolVersion: number;
    };
    expect(body.gameServerUrl).toBe('ws://localhost:4102/realtime');
    expect(body.protocolVersion).toBe(1);

    const verified = verifyRealtimeTicket(body.ticket, TICKET_SECRET, 'fake');
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.payload.accountId).toBe(accountId);
    expect(verified.payload.publicId).toBe(publicId);
    expect(verified.payload.username).toBe('Marky');
    expect(verified.payload.appearance).toEqual(testAppearance);
    // 45-second default TTL.
    const expMs = Date.parse(body.expiresAt);
    expect(expMs - before).toBeGreaterThan(40_000);
    expect(expMs - before).toBeLessThan(50_000);
  });

  it('every ticket is unique (fresh jti per request)', async () => {
    const { app, cookie } = await signedIn();
    const first = await postJson(app, '/realtime/ticket', {}, { cookie });
    const second = await postJson(app, '/realtime/ticket', {}, { cookie });
    const t1 = (first.json() as { ticket: string }).ticket;
    const t2 = (second.json() as { ticket: string }).ticket;
    expect(t1).not.toBe(t2);
    const v1 = verifyRealtimeTicket(t1, TICKET_SECRET, 'fake');
    const v2 = verifyRealtimeTicket(t2, TICKET_SECRET, 'fake');
    if (!v1.ok || !v2.ok) throw new Error('tickets failed verification');
    expect(v1.payload.jti).not.toBe(v2.payload.jti);
  });

  it('never leaks the ticket secret or internal ids in the response', async () => {
    const { app, cookie, accountId } = await signedIn();
    const res = await postJson(app, '/realtime/ticket', {}, { cookie });
    const raw = res.body;
    expect(raw).not.toContain(TICKET_SECRET);
    // The account UUID only travels inside the signed payload (base64),
    // never as a plain response field.
    const body = res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      'expiresAt',
      'gameServerUrl',
      'protocolVersion',
      'ticket',
    ]);
    expect(body.accountId).toBeUndefined();
    expect(JSON.stringify({ ...body, ticket: '' })).not.toContain(accountId);
  });

  it('enforces the CSRF origin gate like every other mutation', async () => {
    const { app, cookie } = await signedIn();
    const res = await app.inject({
      method: 'POST',
      url: '/realtime/ticket',
      payload: {},
      headers: { cookie, origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
  });
});
