/**
 * The Pokentara API gateway: Solana wallet-signature authentication,
 * Pokentara-controlled sessions, onboarding, account settings and referral
 * capture behind one trusted server. Browsers hold only an opaque HttpOnly
 * session cookie; wallet signatures establish sessions and are never
 * stored; the service-role key and JWT signing secret never leave the
 * server.
 *
 * Security posture on every state-changing route: exact-origin CORS with
 * credentials, Origin+custom-header CSRF validation, per-route rate
 * limits, zod payload validation, enumeration-safe generic responses and
 * redacted structured logging (wallet addresses truncated, tokens and
 * signatures never logged).
 */
import { randomBytes } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { gameBrand, gameConfig } from '@pokentara/config';
import {
  CHALLENGE_TTL_SECONDS,
  CSRF_HEADER_NAME,
  base58Encode,
  buildChallengeMessage,
  buildReferralUrl,
  isBlockedReferralTerm,
  isChallengeExpired,
  isValidSolanaAddress,
  normalizeReferralCode,
  normalizeUsername,
  parseAppearance,
  referralCookieSettings,
  truncateAddress,
  validateCustomReferralCode,
  validateMutationRequest,
  validateUsername,
} from '@pokentara/account-core';
import type { Logger } from '@pokentara/observability';
import { PROTOCOL_VERSION } from '@pokentara/realtime-protocol';
import { mintRealtimeTicket } from '@pokentara/realtime-protocol/ticket';
import type { ApiEnv } from './env';
import type { DataGateway } from './gateway';
import {
  SESSION_TTL_MS,
  clearSessionCookie,
  generateSessionToken,
  hashSessionToken,
  resolveSession,
  writeSessionCookie,
} from './session';
import { decodeSignature, verifyWalletSignature } from './wallet-verify';

/** Public error payloads: enumerable codes, no provider detail. */
function fail(reply: FastifyReply, status: number, error: string): FastifyReply {
  return reply.status(status).send({ error });
}

/** Per-route rate classes; the multiplier is 1 in production deployments
 * and may be raised only through validated env (dev harness, load tests). */
function rateClasses(multiplier: number) {
  return {
    AUTH_RATE: { max: 10 * multiplier, timeWindow: '1 minute' },
    SENSITIVE_RATE: { max: 5 * multiplier, timeWindow: '1 minute' },
    READ_RATE: { max: 60 * multiplier, timeWindow: '1 minute' },
    GLOBAL_MAX: 120 * multiplier,
  };
}

export interface BuildServerOptions {
  env: ApiEnv;
  gateway: DataGateway | null;
  logger: Logger;
}

export async function buildServer({
  env,
  gateway: maybeGateway,
  logger,
}: BuildServerOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, trustProxy: true });
  const startedAt = Date.now();
  const account = env.account;
  const { AUTH_RATE, SENSITIVE_RATE, READ_RATE, GLOBAL_MAX } = rateClasses(
    account?.rateLimitMultiplier ?? 1,
  );

  await app.register(fastifyCookie);
  // Awaited so the plugin's onRoute hook exists before routes are declared —
  // otherwise every per-route rate-limit config is silently ignored.
  await app.register(fastifyRateLimit, {
    global: true,
    max: GLOBAL_MAX,
    timeWindow: '1 minute',
    // Public payload stays generic; details go to internal logs only.
    // statusCode is required here — the plugin reads it for the reply status.
    errorResponseBuilder: () => ({ statusCode: 429, error: 'rate-limited' }),
  });

  if (account) {
    await app.register(fastifyCors, {
      origin: account.allowedOrigins,
      credentials: true,
      allowedHeaders: ['content-type', CSRF_HEADER_NAME],
      methods: ['GET', 'POST', 'OPTIONS'],
    });

    // CSRF gate: every non-GET request must carry an allowlisted Origin and
    // the custom header (which forces a CORS preflight cross-origin).
    app.addHook('onRequest', async (request, reply) => {
      if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') {
        return;
      }
      const ok = validateMutationRequest(
        request.headers.origin,
        request.headers[CSRF_HEADER_NAME] as string | undefined,
        account.allowedOrigins,
      );
      if (!ok) {
        logger.warn('csrf rejection', {
          path: request.url,
          hasOrigin: Boolean(request.headers.origin),
        });
        return fail(reply, 403, 'forbidden');
      }
    });
  }

  // ----- health -----------------------------------------------------------
  app.get('/health', async () => ({
    status: 'ok',
    service: 'api',
    game: gameBrand.name,
    phase: gameConfig.build.phase,
    version: gameConfig.build.version,
    accountsConfigured: account !== null,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
  }));

  // Without the account group every account endpoint answers 503 clearly.
  if (!account || maybeGateway === null) {
    const notConfigured = async (_req: FastifyRequest, reply: FastifyReply) =>
      fail(reply, 503, 'auth-not-configured');
    for (const path of ['/auth/*', '/account/*', '/onboarding/*', '/referral/*', '/auth/session']) {
      app.all(path, notConfigured);
    }
    return app;
  }
  // A const binding so the narrowed type survives inside route closures.
  const gateway = maybeGateway;

  const cookie = account.cookie;
  const refCookie = referralCookieSettings(env.production);

  async function requireSession(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ accountId: string; tokenHash: string } | null> {
    const session = await resolveSession(request, reply, cookie, gateway);
    if (session.status !== 'ok') {
      void fail(reply, 401, session.status === 'expired' ? 'session-expired' : 'unauthenticated');
      return null;
    }
    return session;
  }

  // ----- wallet authentication ---------------------------------------------
  // Challenge issuance is cheap (one short-lived row) and a login needs a
  // fresh one per attempt — rate-limit it like sign-in, not like the
  // sensitive mutations. Verification below carries the strict limit.
  app.post('/auth/challenge', { config: { rateLimit: AUTH_RATE } }, async (request, reply) => {
    const body = z
      .object({
        address: z.string().min(32).max(44),
        network: z.enum(['mainnet-beta', 'devnet', 'testnet']).optional(),
      })
      .safeParse(request.body);
    if (!body.success) return fail(reply, 400, 'invalid-request');
    if (!isValidSolanaAddress(body.data.address)) return fail(reply, 400, 'wallet-invalid');

    const network = body.data.network ?? account.solanaNetwork;
    if (network !== account.solanaNetwork) return fail(reply, 400, 'wrong-network');

    // The CSRF hook already proved this Origin is allowlisted; the challenge
    // binds to it so the signature can only establish a session from here.
    const origin = request.headers.origin as string;
    const nowMs = Date.now();
    const challenge = {
      walletAddress: body.data.address,
      nonce: base58Encode(new Uint8Array(randomBytes(24))),
      origin,
      network,
      issuedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CHALLENGE_TTL_SECONDS * 1000).toISOString(),
    };
    const message = buildChallengeMessage({
      domain: new URL(origin).host,
      uri: origin,
      address: challenge.walletAddress,
      network,
      nonce: challenge.nonce,
      issuedAt: challenge.issuedAt,
      expiresAt: challenge.expiresAt,
    });
    const stored = await gateway.createChallenge({ ...challenge, message });
    if (stored !== 'ok') return fail(reply, 502, 'service-unavailable');
    return reply.send({
      message,
      nonce: challenge.nonce,
      expiresAt: challenge.expiresAt,
      network,
    });
  });

  app.post('/auth/verify', { config: { rateLimit: AUTH_RATE } }, async (request, reply) => {
    const body = z
      .object({
        address: z.string().min(32).max(44),
        nonce: z.string().min(16).max(64),
        signature: z.string().min(1).max(256),
      })
      .safeParse(request.body);
    if (!body.success) return fail(reply, 400, 'invalid-request');
    if (!isValidSolanaAddress(body.data.address)) return fail(reply, 400, 'wallet-invalid');
    const signature = decodeSignature(body.data.signature);
    if (!signature) return fail(reply, 400, 'signature-invalid');

    // Atomic single-use consumption: a replay or a concurrent duplicate
    // verification gets null here and stops immediately.
    const challenge = await gateway.takeChallenge(body.data.nonce);
    if (!challenge) return fail(reply, 401, 'challenge-invalid');
    if (isChallengeExpired(challenge.expiresAt, Date.now())) {
      return fail(reply, 410, 'challenge-expired');
    }
    if (
      challenge.walletAddress !== body.data.address ||
      challenge.origin !== (request.headers.origin as string) ||
      challenge.network !== account.solanaNetwork
    ) {
      logger.warn('challenge binding mismatch', {
        wallet: truncateAddress(body.data.address),
      });
      return fail(reply, 401, 'challenge-invalid');
    }

    // Cryptographic proof of ownership over the SERVER-STORED message bytes.
    if (!verifyWalletSignature(challenge.message, signature, challenge.walletAddress)) {
      logger.warn('wallet signature rejected', {
        wallet: truncateAddress(body.data.address),
      });
      return fail(reply, 401, 'signature-invalid');
    }

    const registered = await gateway.registerWalletAccount(
      challenge.walletAddress,
      challenge.network,
    );
    if (!registered) return fail(reply, 502, 'service-unavailable');

    const token = generateSessionToken();
    const created = await gateway.createSession(
      registered.accountId,
      hashSessionToken(token),
      new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    );
    if (created !== 'ok' || !writeSessionCookie(reply, cookie, token)) {
      return fail(reply, 500, 'session-error');
    }

    const record = await gateway.getAccount(registered.accountId);
    logger.info('wallet authenticated', {
      wallet: truncateAddress(challenge.walletAddress),
      created: registered.created,
    });
    return reply.send({
      status: 'ok',
      created: registered.created,
      onboardingComplete: registered.onboardingStatus === 'complete',
      username: record?.username ?? null,
    });
  });

  app.post('/auth/signout', async (request, reply) => {
    const session = await resolveSession(request, reply, cookie, gateway);
    if (session.status === 'ok') await gateway.revokeSession(session.tokenHash);
    clearSessionCookie(reply, cookie);
    return reply.send({ status: 'signed-out' });
  });

  // Revokes every session for the account — the strict sensitive-mutation
  // limit applies (a stolen cookie must not become a mass-logout lever).
  app.post(
    '/auth/signout-all',
    { config: { rateLimit: SENSITIVE_RATE } },
    async (request, reply) => {
      const session = await requireSession(request, reply);
      if (!session) return;
      await gateway.revokeAllSessions(session.accountId);
      await gateway.recordAuditEvent(session.accountId, 'all_sessions_signed_out');
      clearSessionCookie(reply, cookie);
      return reply.send({ status: 'signed-out-all' });
    },
  );

  app.get('/auth/session', { config: { rateLimit: READ_RATE } }, async (request, reply) => {
    const session = await resolveSession(request, reply, cookie, gateway);
    if (session.status === 'none') return reply.send({ authenticated: false });
    if (session.status === 'expired') {
      return reply.send({ authenticated: false, expired: true });
    }
    const record = await gateway.getAccount(session.accountId);
    if (!record) return fail(reply, 502, 'service-unavailable');
    return reply.send({
      authenticated: true,
      onboardingComplete: record.onboardingStatus === 'complete',
      username: record.username,
      appearance: record.appearance,
      wallet: record.wallet
        ? { address: record.wallet.address, network: record.wallet.network }
        : null,
    });
  });

  // ----- onboarding ---------------------------------------------------------
  app.post('/onboarding/complete', { config: { rateLimit: AUTH_RATE } }, async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;

    const body = z
      .object({ username: z.string().min(1).max(64), appearance: z.unknown() })
      .safeParse(request.body);
    if (!body.success) return fail(reply, 400, 'invalid-request');

    const username = validateUsername(body.data.username);
    if (!username.ok) return fail(reply, 400, `username-${username.errors[0]}`);
    const appearance = parseAppearance(body.data.appearance);
    if (!appearance.ok) return fail(reply, 400, 'appearance-invalid');

    // Preserved first-touch attribution from the HttpOnly capture cookie —
    // the browser cannot supply a referrer directly.
    let capturedCode: string | null = null;
    let capturedAt: string | null = null;
    const rawRef = request.cookies[refCookie.name];
    if (rawRef) {
      try {
        const parsed = JSON.parse(rawRef) as { code?: unknown; at?: unknown };
        if (typeof parsed.code === 'string' && typeof parsed.at === 'string') {
          capturedCode = normalizeReferralCode(parsed.code);
          capturedAt = parsed.at;
        }
      } catch {
        capturedCode = null;
      }
    }

    const result = await gateway.rpcAsAccount(session.accountId, 'complete_onboarding', {
      p_username: body.data.username,
      p_appearance: appearance.appearance,
      p_captured_code: capturedCode,
      p_captured_at: capturedAt,
    });
    if (result.status === 'domain-error') {
      const status = result.code === 'username_taken' ? 409 : 400;
      return fail(reply, status, result.code.replace(/_/g, '-'));
    }
    if (result.status === 'provider-error') return fail(reply, 502, 'service-unavailable');

    reply.clearCookie(refCookie.name, { path: refCookie.path });
    return reply.send({ status: 'onboarded' });
  });

  // ----- account ------------------------------------------------------------
  app.get(
    '/account/username-availability',
    { config: { rateLimit: READ_RATE } },
    async (request, reply) => {
      const query = z.object({ username: z.string().min(1).max(64) }).safeParse(request.query);
      if (!query.success) return fail(reply, 400, 'invalid-request');
      const validation = validateUsername(query.data.username);
      if (!validation.ok) {
        return reply.send({ available: false, reason: `username-${validation.errors[0]}` });
      }
      const taken = await gateway.isUsernameTaken(normalizeUsername(query.data.username));
      // Advisory only — the database uniquely arbitrates the final claim.
      return reply.send({ available: !taken, reason: taken ? 'username-taken' : null });
    },
  );

  app.post('/account/username', { config: { rateLimit: AUTH_RATE } }, async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;
    const body = z.object({ username: z.string().min(1).max(64) }).safeParse(request.body);
    if (!body.success) return fail(reply, 400, 'invalid-request');
    const validation = validateUsername(body.data.username);
    if (!validation.ok) return fail(reply, 400, `username-${validation.errors[0]}`);

    const result = await gateway.rpcAsAccount(session.accountId, 'change_username', {
      p_new_username: body.data.username,
    });
    if (result.status === 'domain-error') {
      const status = result.code === 'username_taken' ? 409 : 400;
      return fail(reply, status, result.code.replace(/_/g, '-'));
    }
    if (result.status === 'provider-error') return fail(reply, 502, 'service-unavailable');
    return reply.send({ status: 'username-changed' });
  });

  app.post('/account/appearance', { config: { rateLimit: AUTH_RATE } }, async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;
    const body = z.object({ appearance: z.unknown() }).safeParse(request.body);
    if (!body.success) return fail(reply, 400, 'invalid-request');
    const appearance = parseAppearance(body.data.appearance);
    if (!appearance.ok) return fail(reply, 400, 'appearance-invalid');

    const result = await gateway.rpcAsAccount(session.accountId, 'update_character_appearance', {
      p_appearance: appearance.appearance,
    });
    if (result.status === 'domain-error') {
      return fail(reply, 400, result.code.replace(/_/g, '-'));
    }
    if (result.status === 'provider-error') return fail(reply, 502, 'service-unavailable');
    return reply.send({ status: 'appearance-updated' });
  });

  app.get('/account/profile', { config: { rateLimit: READ_RATE } }, async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;
    const record = await gateway.getAccount(session.accountId);
    if (!record) return fail(reply, 502, 'service-unavailable');
    return reply.send({
      username: record.username,
      usernameChangedAt: record.usernameChangedAt,
      onboardingComplete: record.onboardingStatus === 'complete',
      appearance: record.appearance,
      wallet: record.wallet,
    });
  });

  app.get('/account/referral', { config: { rateLimit: READ_RATE } }, async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;
    const result = await gateway.rpcAsAccount(session.accountId, 'get_referral_overview', {});
    if (result.status !== 'ok') return fail(reply, 502, 'service-unavailable');
    const data = result.data as {
      referralCode: string | null;
      referralCount: number;
      codeChangedAt: string | null;
    };
    return reply.send({
      referralCode: data.referralCode,
      referralUrl: data.referralCode
        ? buildReferralUrl(account.webOrigin, data.referralCode)
        : null,
      referralCount: data.referralCount,
      codeChangedAt: data.codeChangedAt,
    });
  });

  app.post(
    '/account/referral-code',
    { config: { rateLimit: AUTH_RATE } },
    async (request, reply) => {
      const session = await requireSession(request, reply);
      if (!session) return;
      const body = z.object({ code: z.string().min(1).max(64) }).safeParse(request.body);
      if (!body.success) return fail(reply, 400, 'invalid-request');
      const validation = validateCustomReferralCode(body.data.code);
      if (!validation.ok) return fail(reply, 400, `referral-${validation.errors[0]}`);
      if (isBlockedReferralTerm(normalizeReferralCode(body.data.code))) {
        return fail(reply, 400, 'referral-blocked-term');
      }

      const result = await gateway.rpcAsAccount(session.accountId, 'change_referral_code', {
        p_new_code: body.data.code,
      });
      if (result.status === 'domain-error') {
        const status = result.code === 'referral_taken' ? 409 : 400;
        return fail(reply, status, result.code.replace(/_/g, '-'));
      }
      if (result.status === 'provider-error') return fail(reply, 502, 'service-unavailable');
      const data = result.data as { referralCode: string };
      return reply.send({ status: 'referral-changed', referralCode: data.referralCode });
    },
  );

  // ----- realtime connection tickets (Phase 3 multiplayer) -------------------
  // Short-lived, single-use, HMAC-signed tickets for the game server. Only
  // authenticated accounts with a verified wallet and completed onboarding
  // may connect to the realtime world. The ticket itself is never logged
  // and never placed in a URL — the client sends it in the first
  // authenticated WebSocket protocol message.
  app.post('/realtime/ticket', { config: { rateLimit: AUTH_RATE } }, async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;

    const record = await gateway.getAccount(session.accountId);
    if (!record) return fail(reply, 502, 'service-unavailable');
    if (!record.wallet || !record.wallet.verifiedAt) {
      return fail(reply, 403, 'wallet-unverified');
    }
    if (record.onboardingStatus !== 'complete' || !record.username || !record.appearance) {
      return fail(reply, 403, 'onboarding-incomplete');
    }
    if (!record.publicId) {
      // The Phase 3 migration backfills public ids; a missing one means the
      // hosted schema is behind — fail closed rather than invent identity.
      logger.warn('realtime ticket refused', { reason: 'missing-public-id' });
      return fail(reply, 503, 'realtime-unavailable');
    }

    const realtime = account.realtime;
    const minted = mintRealtimeTicket(
      {
        accountId: session.accountId,
        publicId: record.publicId,
        username: record.username,
        appearance: record.appearance,
        env: env.authMode === 'hosted' ? 'hosted' : 'fake',
        ttlSeconds: realtime.ticketTtlSeconds,
      },
      realtime.ticketSecret,
    );
    logger.info('realtime ticket issued', {
      wallet: truncateAddress(record.wallet.address),
    });
    return reply.send({
      ticket: minted.ticket,
      expiresAt: new Date(minted.expiresAtMs).toISOString(),
      gameServerUrl: realtime.gameServerUrl,
      protocolVersion: PROTOCOL_VERSION,
    });
  });

  // ----- referral landing capture -------------------------------------------
  app.post('/referral/capture', { config: { rateLimit: READ_RATE } }, async (request, reply) => {
    const body = z.object({ code: z.string().min(1).max(64) }).safeParse(request.body);
    // Landing must load normally whatever happens — always 204, never an error.
    if (!body.success) return reply.status(204).send();

    const normalized = normalizeReferralCode(body.data.code);
    const validation = validateCustomReferralCode(body.data.code);
    if (validation.errors.includes('too-long') || validation.errors.includes('too-short')) {
      return reply.status(204).send();
    }

    // First-touch: an existing attribution cookie is never overwritten.
    if (request.cookies[refCookie.name]) return reply.status(204).send();

    const valid = await gateway.resolveReferralCode(normalized);
    if (!valid) {
      await gateway.recordReferralEvent(normalized.slice(0, 12), 'rejected');
      return reply.status(204).send();
    }

    reply.setCookie(
      refCookie.name,
      JSON.stringify({ code: normalized, at: new Date().toISOString() }),
      {
        httpOnly: refCookie.httpOnly,
        secure: refCookie.secure,
        sameSite: refCookie.sameSite,
        path: refCookie.path,
        maxAge: refCookie.maxAgeSeconds,
      },
    );
    await gateway.recordReferralEvent(normalized, 'captured');
    return reply.status(204).send();
  });

  return app;
}
