/**
 * Pokentara application sessions. The browser holds ONE HttpOnly cookie
 * carrying an opaque random token — no JWT, no wallet signature, nothing
 * decodable. Server-side, only the SHA-256 hash of that token is stored
 * (wallet_sessions.token_hash), so a database leak cannot replay cookies.
 *
 *  - 256-bit cryptographically random tokens
 *  - 30-day absolute expiry
 *  - rotation whenever a session is used more than 24h after it was last
 *    rotated (replay windows stay short without per-request writes)
 *  - logout revokes the record; sign-out-everywhere revokes all of them
 *
 * The signed wallet challenge only ever ESTABLISHES a session — it is
 * never stored or reusable as a credential.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { checkSessionCookieSize, type CookieSettings } from '@pokentara/account-core';
import type { DataGateway } from './gateway';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_ROTATE_AFTER_MS = 24 * 60 * 60 * 1000;

export function generateSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function writeSessionCookie(
  reply: FastifyReply,
  cookie: CookieSettings,
  token: string,
): boolean {
  // The opaque token is tiny; the size guard stays as a structural invariant.
  const size = checkSessionCookieSize(token, cookie);
  if (!size.ok) return false;
  reply.setCookie(cookie.name, token, {
    httpOnly: cookie.httpOnly,
    secure: cookie.secure,
    sameSite: cookie.sameSite,
    path: cookie.path,
    domain: cookie.domain,
    maxAge: cookie.maxAgeSeconds,
  });
  return true;
}

export function clearSessionCookie(reply: FastifyReply, cookie: CookieSettings): void {
  reply.clearCookie(cookie.name, { path: cookie.path, domain: cookie.domain });
}

export type SessionResolution =
  | { status: 'none' }
  | { status: 'expired' }
  | { status: 'ok'; accountId: string; tokenHash: string };

/**
 * Resolve the current session from the opaque cookie token: look up the
 * hashed record, reject revoked/expired sessions (clearing the cookie),
 * and rotate the token when it has been in use long enough.
 */
export async function resolveSession(
  request: FastifyRequest,
  reply: FastifyReply,
  cookie: CookieSettings,
  gateway: DataGateway,
  nowMs: number = Date.now(),
): Promise<SessionResolution> {
  const raw = request.cookies[cookie.name];
  if (!raw || raw.length < 32 || raw.length > 128) return { status: 'none' };

  const tokenHash = hashSessionToken(raw);
  const session = await gateway.findSession(tokenHash);
  if (!session) return { status: 'none' };

  if (session.revokedAt !== null || Date.parse(session.expiresAt) <= nowMs) {
    clearSessionCookie(reply, cookie);
    return { status: 'expired' };
  }

  const rotatedAtMs = Date.parse(session.rotatedAt);
  if (Number.isFinite(rotatedAtMs) && nowMs - rotatedAtMs > SESSION_ROTATE_AFTER_MS) {
    const nextToken = generateSessionToken();
    const rotated = await gateway.rotateSession(tokenHash, hashSessionToken(nextToken));
    if (rotated && writeSessionCookie(reply, cookie, nextToken)) {
      return { status: 'ok', accountId: session.accountId, tokenHash: hashSessionToken(nextToken) };
    }
    // Rotation raced a concurrent revocation — treat as expired, fail closed.
    clearSessionCookie(reply, cookie);
    return { status: 'expired' };
  }

  void gateway.touchSession(tokenHash);
  return { status: 'ok', accountId: session.accountId, tokenHash };
}
