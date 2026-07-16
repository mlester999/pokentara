/**
 * Safe return-location validation (open-redirect protection). A return
 * target is accepted only as a same-app internal path or an absolute URL
 * whose exact origin appears in the configured Pokentara allowlist.
 */

export interface ReturnTargetResult {
  ok: boolean;
  /** The validated target to redirect to; null when rejected. */
  target: string | null;
}

const REJECTED: ReturnTargetResult = { ok: false, target: null };

/** Control characters, whitespace and backslashes are never valid. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS = /[\u0000-\u001f\u007f\s\\]/;

/**
 * Validate a raw return value. Accepts:
 * - internal absolute paths (`/account`, `/onboarding?step=2`)
 * - absolute http(s) URLs with an origin in `allowedOrigins`
 *
 * Rejects everything else: javascript:/data: URLs, protocol-relative URLs,
 * unapproved domains, backslashes, control characters and malformed input.
 */
export function validateReturnTarget(
  raw: unknown,
  allowedOrigins: readonly string[],
): ReturnTargetResult {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return REJECTED;
  if (FORBIDDEN_CHARS.test(raw)) return REJECTED;

  // Internal path: exactly one leading slash (`//host` is protocol-relative).
  if (raw.startsWith('/')) {
    if (raw.startsWith('//')) return REJECTED;
    return { ok: true, target: raw };
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return REJECTED;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return REJECTED;
  if (url.username !== '' || url.password !== '') return REJECTED;
  if (!allowedOrigins.includes(url.origin)) return REJECTED;
  return { ok: true, target: url.toString() };
}
