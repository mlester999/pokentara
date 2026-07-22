/**
 * Realtime connection tickets — SERVER-ONLY module (imported through the
 * "./ticket" subpath by services/api and services/game-server; the browser
 * client never imports it and treats tickets as opaque strings).
 *
 * A ticket is a compact HMAC-SHA256-signed token minted by the API for an
 * authenticated, onboarded account and consumed exactly once by the game
 * server inside a short TTL:
 *
 *   base64url(JSON payload) + '.' + base64url(HMAC-SHA256(payloadB64, secret))
 *
 * Properties enforced here and at the consumer:
 *  - server-generated, cryptographically signed (never client-mintable)
 *  - short-lived (TTL supplied by validated env, 30–60s recommended)
 *  - bound to one account, one audience (the game server) and one auth
 *    environment (hosted vs fake can never cross)
 *  - single-use: the game server tracks consumed jtis for the TTL window
 *  - carries only PUBLIC player state (public id, username, appearance)
 *    plus the internal account id for the server's own keying — the
 *    account id is never re-exposed to other players
 *  - never placed in URLs or localStorage, never logged (jti only)
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { appearanceSchemaV1 } from '@pokentara/account-core';
import { MAX_TICKET_LENGTH } from './constants';

export const REALTIME_TICKET_AUDIENCE = 'pokentara-game-server';

/** Minimum length for the shared REALTIME_TICKET_SECRET (256-bit hex+). */
export const MIN_TICKET_SECRET_LENGTH = 32;

/**
 * Committed, clearly-fake shared secret for the local development harness:
 * the API fake harness mints tickets with it and the fake-mode game server
 * verifies them, so the whole multiplayer journey runs locally with zero
 * configuration. Hosted mode REJECTS this value explicitly on both sides.
 */
export const FAKE_REALTIME_TICKET_SECRET = 'pokentara-fake-realtime-ticket-secret-dev-only';

const ticketPayloadSchema = z.object({
  jti: z.string().min(16).max(64),
  aud: z.literal(REALTIME_TICKET_AUDIENCE),
  /** Auth environment the ticket is valid for ('hosted' or 'fake'). */
  env: z.enum(['hosted', 'fake']),
  accountId: z.string().min(1).max(64),
  publicId: z.string().min(1).max(64),
  username: z.string().min(1).max(32),
  appearance: appearanceSchemaV1,
  iat: z.number().int().nonnegative(),
  exp: z.number().int().nonnegative(),
});

export type RealtimeTicketPayload = z.infer<typeof ticketPayloadSchema>;

function b64url(data: Buffer | string): string {
  return Buffer.from(data).toString('base64url');
}

function hmac(payloadB64: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(payloadB64).digest();
}

export interface MintTicketInput {
  accountId: string;
  publicId: string;
  username: string;
  appearance: RealtimeTicketPayload['appearance'];
  env: 'hosted' | 'fake';
  ttlSeconds: number;
  nowMs?: number;
}

export interface MintedTicket {
  ticket: string;
  jti: string;
  expiresAtMs: number;
}

export function mintRealtimeTicket(input: MintTicketInput, secret: string): MintedTicket {
  const nowMs = input.nowMs ?? Date.now();
  const payload: RealtimeTicketPayload = {
    jti: randomBytes(18).toString('base64url'),
    aud: REALTIME_TICKET_AUDIENCE,
    env: input.env,
    accountId: input.accountId,
    publicId: input.publicId,
    username: input.username,
    appearance: input.appearance,
    iat: nowMs,
    exp: nowMs + input.ttlSeconds * 1000,
  };
  const payloadB64 = b64url(JSON.stringify(payload));
  const signature = b64url(hmac(payloadB64, secret));
  return { ticket: `${payloadB64}.${signature}`, jti: payload.jti, expiresAtMs: payload.exp };
}

export type TicketProblem = 'malformed' | 'bad-signature' | 'expired' | 'wrong-environment';

export type TicketVerification =
  { ok: true; payload: RealtimeTicketPayload } | { ok: false; problem: TicketProblem };

export function verifyRealtimeTicket(
  ticket: string,
  secret: string,
  expectedEnv: 'hosted' | 'fake',
  nowMs: number = Date.now(),
): TicketVerification {
  if (ticket.length > MAX_TICKET_LENGTH) return { ok: false, problem: 'malformed' };
  const parts = ticket.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, problem: 'malformed' };
  const [payloadB64, signatureB64] = parts;

  const expected = hmac(payloadB64, secret);
  let provided: Buffer;
  try {
    provided = Buffer.from(signatureB64, 'base64url');
  } catch {
    return { ok: false, problem: 'malformed' };
  }
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return { ok: false, problem: 'bad-signature' };
  }

  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, problem: 'malformed' };
  }
  const payload = ticketPayloadSchema.safeParse(json);
  if (!payload.success) return { ok: false, problem: 'malformed' };
  if (payload.data.env !== expectedEnv) return { ok: false, problem: 'wrong-environment' };
  if (payload.data.exp <= nowMs) return { ok: false, problem: 'expired' };
  return { ok: true, payload: payload.data };
}
