/**
 * Change-cooldown math shared by username and referral-code changes.
 * The server (and database) enforce these; the client only displays them.
 */

export const DEFAULT_CHANGE_COOLDOWN_DAYS = 30;
export const DEFAULT_CHANGE_COOLDOWN_MS = DEFAULT_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

/**
 * Milliseconds until a change is allowed again; 0 when allowed now.
 * A null lastChangedAt (never changed) is always allowed.
 */
export function cooldownRemainingMs(
  lastChangedAtMs: number | null,
  nowMs: number,
  cooldownMs: number = DEFAULT_CHANGE_COOLDOWN_MS,
): number {
  if (lastChangedAtMs === null) return 0;
  const elapsed = nowMs - lastChangedAtMs;
  return Math.max(0, cooldownMs - elapsed);
}

export function canChangeNow(
  lastChangedAtMs: number | null,
  nowMs: number,
  cooldownMs: number = DEFAULT_CHANGE_COOLDOWN_MS,
): boolean {
  return cooldownRemainingMs(lastChangedAtMs, nowMs, cooldownMs) === 0;
}

/** Whole days remaining, rounded up, for human-readable cooldown messages. */
export function cooldownRemainingDays(
  lastChangedAtMs: number | null,
  nowMs: number,
  cooldownMs: number = DEFAULT_CHANGE_COOLDOWN_MS,
): number {
  return Math.ceil(cooldownRemainingMs(lastChangedAtMs, nowMs, cooldownMs) / (24 * 60 * 60 * 1000));
}
