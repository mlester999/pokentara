/**
 * Cookie configuration builders for the session and referral-attribution
 * cookies. Pure and validated here so the API service (the only writer of
 * these cookies) and the tests share one source of truth.
 */
import { z } from 'zod';
import { REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS } from './referral';

export const DEFAULT_SESSION_COOKIE_NAME = 'pk_session';
export const DEFAULT_REFERRAL_COOKIE_NAME = 'pk_ref';

/** Session lifetime bound for the cookie itself (refresh happens earlier). */
export const SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export const sameSiteValues = ['lax', 'strict', 'none'] as const;
export type SameSiteValue = (typeof sameSiteValues)[number];

export interface CookieSettings {
  name: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: SameSiteValue;
  path: string;
  domain: string | undefined;
  maxAgeSeconds: number;
}

const cookieEnvSchema = z.object({
  name: z.string().regex(/^[A-Za-z0-9_.-]+$/),
  secure: z.boolean(),
  sameSite: z.enum(sameSiteValues),
  domain: z.string().min(1).optional(),
});

export interface CookieEnvInput {
  name?: string | undefined;
  secure?: boolean | undefined;
  sameSite?: string | undefined;
  domain?: string | undefined;
}

/**
 * Build the session-cookie settings from validated environment input.
 * `SameSite=None` without `Secure` is impossible by construction (browsers
 * reject it), so that combination throws at startup instead of at runtime.
 */
export function sessionCookieSettings(input: CookieEnvInput, production: boolean): CookieSettings {
  const parsed = cookieEnvSchema.parse({
    name: input.name ?? DEFAULT_SESSION_COOKIE_NAME,
    secure: input.secure ?? production,
    sameSite: input.sameSite ?? 'lax',
    domain: input.domain,
  });
  if (parsed.sameSite === 'none' && !parsed.secure) {
    throw new Error('SameSite=None requires the Secure cookie attribute.');
  }
  if (production && !parsed.secure) {
    throw new Error('The session cookie must be Secure in production.');
  }
  return {
    name: parsed.name,
    httpOnly: true,
    secure: parsed.secure,
    sameSite: parsed.sameSite,
    path: '/',
    domain: parsed.domain,
    maxAgeSeconds: SESSION_COOKIE_MAX_AGE_SECONDS,
  };
}

/**
 * Referral first-touch attribution cookie: HttpOnly on the API origin,
 * SameSite=Lax, 30-day window, Secure in production.
 */
export function referralCookieSettings(production: boolean): CookieSettings {
  return {
    name: DEFAULT_REFERRAL_COOKIE_NAME,
    httpOnly: true,
    secure: production,
    sameSite: 'lax',
    path: '/',
    domain: undefined,
    maxAgeSeconds: REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS,
  };
}

/**
 * Conservative ceiling for one serialized Set-Cookie header (value plus
 * every attribute). Browsers commonly cap a cookie at 4096 bytes; 3800
 * leaves headroom for proxy quirks. A session cookie that would exceed
 * this must be rejected safely — never silently truncated.
 */
export const SESSION_COOKIE_MAX_BYTES = 3800;

/**
 * Byte length of the full serialized Set-Cookie header for this cookie,
 * mirroring @fastify/cookie's serialization (encodeURIComponent value,
 * Max-Age/Domain/Path/HttpOnly/Secure/SameSite attributes).
 */
export function serializedSetCookieBytes(value: string, settings: CookieSettings): number {
  const parts = [`${settings.name}=${encodeURIComponent(value)}`];
  if (settings.maxAgeSeconds !== undefined) parts.push(`Max-Age=${settings.maxAgeSeconds}`);
  if (settings.domain) parts.push(`Domain=${settings.domain}`);
  parts.push(`Path=${settings.path}`);
  if (settings.httpOnly) parts.push('HttpOnly');
  if (settings.secure) parts.push('Secure');
  parts.push(`SameSite=${settings.sameSite[0]!.toUpperCase()}${settings.sameSite.slice(1)}`);
  return new TextEncoder().encode(parts.join('; ')).byteLength;
}

export interface CookieSizeCheck {
  ok: boolean;
  bytes: number;
  limit: number;
}

/** Size gate for the session cookie. Reports size only — never the value. */
export function checkSessionCookieSize(value: string, settings: CookieSettings): CookieSizeCheck {
  const bytes = serializedSetCookieBytes(value, settings);
  return { ok: bytes <= SESSION_COOKIE_MAX_BYTES, bytes, limit: SESSION_COOKIE_MAX_BYTES };
}
