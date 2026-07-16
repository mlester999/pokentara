/**
 * Safe return routing for the website. A `return` query value is honored
 * only when it is an internal path or an absolute URL on an explicitly
 * approved Pokentara origin (this site or the configured game client).
 * Everything else falls back to the default destination.
 */
import { validateReturnTarget } from '@pokentara/account-core';
import { webEnv } from './env';

export function allowedReturnOrigins(): string[] {
  const origins: string[] = [];
  if (typeof window !== 'undefined') origins.push(window.location.origin);
  if (webEnv.gameUrl) {
    try {
      origins.push(new URL(webEnv.gameUrl).origin);
    } catch {
      // gameUrl is validated at startup; defensive only.
    }
  }
  return origins;
}

/** Validate a raw return value; null when it must be rejected. */
export function safeReturnTarget(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const result = validateReturnTarget(raw, allowedReturnOrigins());
  return result.ok ? result.target : null;
}

/** Where a fully onboarded player lands when no return target survives. */
export function defaultPostAuthTarget(): string {
  return webEnv.gameUrl ?? '/account';
}

/** Read and validate the `return` query parameter of the current page. */
export function currentReturnTarget(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('return');
  return safeReturnTarget(raw);
}

/** Build a link that preserves the current validated return target. */
export function withReturn(path: string, target: string | null): string {
  if (!target) return path;
  return `${path}${path.includes('?') ? '&' : '?'}return=${encodeURIComponent(target)}`;
}
