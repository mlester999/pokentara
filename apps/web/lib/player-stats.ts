import { z } from 'zod';

/**
 * Typed, validated presentation boundary for future public player
 * statistics. Phase 1 has no multiplayer and no authenticated accounts, so
 * the feature stays disabled and nothing is fetched or displayed — this
 * module only defines the contract a real endpoint must satisfy later.
 *
 * Intended future semantics:
 * - `onlinePlayers`: unique authenticated players currently present in
 *   authoritative game-server rooms.
 * - `dailyActivePlayers`: unique authenticated accounts that entered the
 *   game during the current UTC day.
 *
 * Values must represent real system activity. Fabricated, random or
 * hardcoded numbers are prohibited by project policy.
 */

export const playerStatsSchema = z.object({
  onlinePlayers: z.number().int().min(0),
  dailyActivePlayers: z.number().int().min(0),
  generatedAt: z.string().datetime({ offset: true }),
});

export type PlayerStats = z.infer<typeof playerStatsSchema>;

/** Statistics older than this are considered stale and are not displayed. */
export const PLAYER_STATS_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * Parse and validate a raw stats payload. Returns null (never throws) when
 * the payload is malformed, has negative/non-integer values, or is too old
 * to be trustworthy — the caller must then hide the statistics row entirely.
 */
export function parsePlayerStats(
  raw: unknown,
  nowMs: number = Date.now(),
  maxAgeMs: number = PLAYER_STATS_MAX_AGE_MS,
): PlayerStats | null {
  const parsed = playerStatsSchema.safeParse(raw);
  if (!parsed.success) return null;
  const generatedMs = Date.parse(parsed.data.generatedAt);
  if (Number.isNaN(generatedMs)) return null;
  if (nowMs - generatedMs > maxAgeMs) return null;
  return parsed.data;
}

/**
 * Fetch statistics from the configured public endpoint. Any network error,
 * non-200 response or invalid payload resolves to null so the page can fail
 * safely to the Pre-Alpha badge.
 */
export async function fetchPlayerStats(url: string): Promise<PlayerStats | null> {
  try {
    const response = await fetch(url, { headers: { accept: 'application/json' } });
    if (!response.ok) return null;
    return parsePlayerStats(await response.json());
  } catch {
    return null;
  }
}
