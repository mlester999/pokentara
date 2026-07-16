/**
 * Session-cookie audit at the API level. Wallet sessions use a fixed-size
 * opaque token, so the serialized Set-Cookie is tiny by construction —
 * this suite pins that fact with production-shaped attributes, keeps the
 * reject-never-truncate guard honest, and proves neither the session token
 * nor the wallet signature ever reaches logs or response bodies.
 */
import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SESSION_COOKIE_NAME,
  SESSION_COOKIE_MAX_BYTES,
  sessionCookieSettings,
} from '@pokentara/account-core';
import { createLogger } from '@pokentara/observability';
import { loadEnv } from '../env';
import { buildServer } from '../server';
import { writeSessionCookie } from '../session';
import { FakeGateway } from '../testing/fake-gateway';
import { fakeWallet, signWithFakeWallet } from '../testing/fake-wallets';
import { configuredSource, findCookie, postJson } from './helpers';

async function walletLoginWithLogs(sink: (line: string) => void) {
  const env = loadEnv({
    ...configuredSource,
    // Production-shaped cookie attributes so the measurement includes
    // Domain/Secure, without NODE_ENV=production (which forbids fake mode).
    AUTH_COOKIE_DOMAIN: '.pokentara.example',
    AUTH_COOKIE_SECURE: 'true',
  });
  const fake = new FakeGateway();
  const app = await buildServer({
    env,
    gateway: fake,
    logger: createLogger({ service: 'api-test', level: 'info', sink }),
  });
  const wallet = fakeWallet('third');
  const challengeRes = await postJson(app, '/auth/challenge', {
    address: wallet.address,
    network: 'devnet',
  });
  const challenge = challengeRes.json() as { message: string; nonce: string };
  const signature = signWithFakeWallet('third', challenge.message);
  const verifyRes = await postJson(app, '/auth/verify', {
    address: wallet.address,
    nonce: challenge.nonce,
    signature,
  });
  await app.close();
  return { verifyRes, signature };
}

describe('session cookie size at the API boundary', () => {
  it('the opaque session cookie serializes far under the safety limit', async () => {
    const { verifyRes } = await walletLoginWithLogs(() => {});
    expect(verifyRes.statusCode).toBe(200);
    const header = verifyRes.headers['set-cookie'];
    const sessionHeader = (Array.isArray(header) ? header : [header]).find((h) =>
      h?.startsWith(`${DEFAULT_SESSION_COOKIE_NAME}=`),
    );
    expect(sessionHeader).toBeDefined();
    const bytes = Buffer.byteLength(sessionHeader!, 'utf8');
    expect(bytes).toBeLessThanOrEqual(SESSION_COOKIE_MAX_BYTES);
    // An opaque 64-hex token + full production attributes stays tiny.
    expect(bytes).toBeLessThan(300);
    console.log(`[cookie-size-audit] wallet session Set-Cookie: ${bytes} bytes`);
  });

  it('an oversized value is rejected outright, never truncated', async () => {
    const cookie = sessionCookieSettings(
      { domain: '.pokentara.example', secure: true, sameSite: 'lax' },
      true,
    );
    const app = Fastify();
    await app.register(fastifyCookie);
    app.get('/set', async (_request, reply) => {
      const ok = writeSessionCookie(reply, cookie, 'x'.repeat(5000));
      return reply.send({ ok });
    });
    const res = await app.inject({ method: 'GET', url: '/set' });
    expect(res.json()).toEqual({ ok: false });
    expect(findCookie(res, cookie.name)).toBeUndefined();
    await app.close();
  });

  it('neither the session token nor the signature reaches logs or bodies', async () => {
    const logs: string[] = [];
    const { verifyRes, signature } = await walletLoginWithLogs((line) => logs.push(line));
    const cookieValue = findCookie(verifyRes, DEFAULT_SESSION_COOKIE_NAME)!.value;
    const joined = logs.join('\n');
    expect(joined).not.toContain(cookieValue);
    expect(joined).not.toContain(signature);
    expect(verifyRes.body).not.toContain(cookieValue);
    expect(verifyRes.body).not.toContain(signature);
    // The login log line truncates the wallet address.
    expect(joined).toContain('wallet authenticated');
    expect(joined).not.toContain(fakeWallet('third').address);
  });
});
