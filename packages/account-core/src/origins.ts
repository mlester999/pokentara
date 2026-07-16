/**
 * Allowed-origin parsing and mutation-origin (CSRF) validation. The API
 * only ever reflects one exact configured origin per response — wildcard
 * CORS with credentials is impossible by construction.
 */

/** Custom header required on every mutation; forces a CORS preflight. */
export const CSRF_HEADER_NAME = 'x-pokentara-csrf';
export const CSRF_HEADER_VALUE = '1';

/**
 * Parse a comma-separated origin allowlist. Each entry must be a valid
 * http(s) origin with no path, credentials or wildcard; entries are
 * normalized to their exact origin string. Invalid entries throw so a
 * misconfigured deployment fails at startup.
 */
export function parseAllowedOrigins(raw: string): string[] {
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const origins: string[] = [];
  for (const entry of entries) {
    if (entry.includes('*')) {
      throw new Error(`Wildcard origins are not allowed: ${entry}`);
    }
    let url: URL;
    try {
      url = new URL(entry);
    } catch {
      throw new Error(`Invalid origin in allowlist: ${entry}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`Origin must be http(s): ${entry}`);
    }
    if (url.origin !== entry) {
      throw new Error(`Allowlist entries must be bare origins (no path): ${entry}`);
    }
    if (!origins.includes(url.origin)) origins.push(url.origin);
  }
  return origins;
}

export function isOriginAllowed(origin: string, allowlist: readonly string[]): boolean {
  return allowlist.includes(origin);
}

/**
 * CSRF gate for state-changing requests: the Origin header must be present
 * and allowlisted, and the custom header must have been sent (which a
 * cross-site form post can never do).
 */
export function validateMutationRequest(
  originHeader: string | undefined,
  csrfHeader: string | undefined,
  allowlist: readonly string[],
): boolean {
  if (!originHeader || !isOriginAllowed(originHeader, allowlist)) return false;
  if (csrfHeader !== CSRF_HEADER_VALUE) return false;
  return true;
}
