/**
 * Validated game-server environment, keyed on the explicit authentication
 * mode exactly like services/api:
 *
 * - `hosted`   — real deployments. Requires the realtime ticket secret,
 *                explicit allowed origins and the Supabase service group
 *                for durable world/chat persistence. The only mode a
 *                production runtime accepts (fail-closed).
 * - `fake`     — development/test harness. Shares a committed, clearly
 *                fake ticket secret with the API fake harness so the whole
 *                multiplayer journey runs locally with no credentials.
 *                Production startup rejects it loudly.
 * - `disabled` — Phase 1 shell behavior: health endpoint only, the
 *                realtime listener never starts. Development default when
 *                no mode is set.
 *
 * Secrets are never logged or echoed; error messages name keys, never
 * values. No VITE_/NEXT_PUBLIC_ variant of any server secret exists.
 */
import { z } from 'zod';
import { gameConfig } from '@pokentara/config';
import {
  FAKE_REALTIME_TICKET_SECRET,
  MIN_TICKET_SECRET_LENGTH,
} from '@pokentara/realtime-protocol/ticket';
import { EnvValidationError, validateEnv } from '@pokentara/observability';

export const GAME_SERVER_AUTH_MODES = ['hosted', 'fake', 'disabled'] as const;
export type GameServerAuthMode = (typeof GAME_SERVER_AUTH_MODES)[number];

export { FAKE_REALTIME_TICKET_SECRET };

const DEV_DEFAULT_ORIGINS = [
  'http://localhost:4173',
  'http://localhost:4174',
  'http://localhost:4175',
  'http://localhost:4176',
  'http://localhost:5173',
];

const baseSchema = z.object({
  GAME_SERVER_PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  NODE_ENV: z.string().default('development'),
});

const realtimeSchema = z.object({
  REALTIME_TICKET_SECRET: z.string().min(MIN_TICKET_SECRET_LENGTH).optional(),
  GAME_SERVER_ALLOWED_ORIGINS: z.string().optional(),
  REALTIME_AUTH_TIMEOUT_SECONDS: z.coerce.number().int().min(3).max(60).default(10),
  REALTIME_RECONNECT_GRACE_SECONDS: z.coerce.number().int().min(0).max(120).default(15),
  CHANNEL_CAPACITY: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .default(gameConfig.multiplayer.defaultChannelCapacity),
  CHANNEL_SWITCH_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(300).default(10),
  CHANNEL_EMPTY_TTL_SECONDS: z.coerce.number().int().min(5).max(3600).default(60),
  MAX_CHANNELS: z.coerce.number().int().min(1).max(100).default(20),
  GAME_TICK_RATE: z.coerce.number().int().min(10).max(60).default(20),
  SNAPSHOT_RATE: z.coerce.number().int().min(1).max(30).default(10),
  INPUT_RATE_LIMIT: z.coerce.number().int().min(20).max(120).default(25),
  CHAT_RATE_LIMIT_COUNT: z.coerce.number().int().min(1).max(60).default(5),
  CHAT_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(300).default(10),
  CHAT_NEARBY_RADIUS: z.coerce.number().int().min(16).max(1024).default(96),
  CHAT_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(14),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
});

export interface RealtimeEnv {
  ticketSecret: string;
  allowedOrigins: string[];
  authTimeoutMs: number;
  reconnectGraceMs: number;
  channelCapacity: number;
  channelSwitchCooldownMs: number;
  channelEmptyTtlMs: number;
  maxChannels: number;
  tickRate: number;
  snapshotRate: number;
  inputRatePerSecond: number;
  chatRateLimitCount: number;
  chatRateLimitWindowMs: number;
  chatNearbyRadius: number;
  chatRetentionDays: number;
  /** Present only in hosted mode; fake mode persists in memory. */
  supabase: { url: string; serviceRoleKey: string } | null;
}

export interface GameServerEnv {
  port: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  production: boolean;
  authMode: GameServerAuthMode;
  /** Null in disabled mode (health-only shell). */
  realtime: RealtimeEnv | null;
}

function stripEmptyEnv(
  source: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(source)) {
    out[key] = value === '' ? undefined : value;
  }
  return out;
}

function parseOrigins(raw: string): string[] {
  const origins: string[] = [];
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (trimmed === '') continue;
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new EnvValidationError(
        'Environment validation failed:\n  - GAME_SERVER_ALLOWED_ORIGINS: contains an invalid ' +
          'origin entry',
      );
    }
    origins.push(parsed.origin);
  }
  if (origins.length === 0) {
    throw new EnvValidationError(
      'Environment validation failed:\n  - GAME_SERVER_ALLOWED_ORIGINS: no valid origins',
    );
  }
  return origins;
}

function resolveAuthMode(
  source: Record<string, string | undefined>,
  production: boolean,
): GameServerAuthMode {
  const raw = source.POKENTARA_AUTH_MODE?.trim().toLowerCase() ?? '';
  if (raw !== '' && !(GAME_SERVER_AUTH_MODES as readonly string[]).includes(raw)) {
    throw new EnvValidationError(
      'Environment validation failed:\n  - POKENTARA_AUTH_MODE: must be one of ' +
        GAME_SERVER_AUTH_MODES.join(', '),
    );
  }
  if (production) {
    if (raw !== 'hosted') {
      throw new EnvValidationError(
        'Environment validation failed:\n  - POKENTARA_AUTH_MODE: production requires "hosted" ' +
          (raw === '' ? '(not set)' : `(got "${raw}")`),
      );
    }
    return 'hosted';
  }
  if (raw === '') return 'disabled';
  return raw as GameServerAuthMode;
}

export function loadGameServerEnv(source: Record<string, string | undefined>): GameServerEnv {
  const normalized = stripEmptyEnv(source);
  const base = validateEnv(baseSchema, normalized);
  const production = base.NODE_ENV === 'production';
  const authMode = resolveAuthMode(normalized, production);

  let realtime: RealtimeEnv | null = null;

  if (authMode === 'hosted' || authMode === 'fake') {
    const group = validateEnv(realtimeSchema, normalized);

    let ticketSecret = group.REALTIME_TICKET_SECRET ?? null;
    if (authMode === 'fake') {
      ticketSecret = ticketSecret ?? FAKE_REALTIME_TICKET_SECRET;
    } else {
      if (!ticketSecret) {
        throw new EnvValidationError(
          'Environment validation failed:\n  - REALTIME_TICKET_SECRET: required in hosted mode ' +
            `(min ${MIN_TICKET_SECRET_LENGTH} characters, shared with services/api)`,
        );
      }
      if (ticketSecret === FAKE_REALTIME_TICKET_SECRET) {
        throw new EnvValidationError(
          'Environment validation failed:\n  - REALTIME_TICKET_SECRET: the committed fake ' +
            'development secret is not allowed in hosted mode',
        );
      }
    }

    let allowedOrigins: string[];
    if (group.GAME_SERVER_ALLOWED_ORIGINS) {
      allowedOrigins = parseOrigins(group.GAME_SERVER_ALLOWED_ORIGINS);
    } else if (authMode === 'fake') {
      allowedOrigins = [...DEV_DEFAULT_ORIGINS];
    } else {
      throw new EnvValidationError(
        'Environment validation failed:\n  - GAME_SERVER_ALLOWED_ORIGINS: required in hosted mode',
      );
    }

    let supabase: RealtimeEnv['supabase'] = null;
    if (authMode === 'hosted') {
      if (!group.SUPABASE_URL || !group.SUPABASE_SERVICE_ROLE_KEY) {
        throw new EnvValidationError(
          'Environment validation failed:\n  - SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY: ' +
            'required in hosted mode for durable world state and chat persistence',
        );
      }
      supabase = { url: group.SUPABASE_URL, serviceRoleKey: group.SUPABASE_SERVICE_ROLE_KEY };
    }

    // validateEnv's generic unifies zod input and output types, so defaulted
    // values still type as possibly-undefined; the runtime defaults are real.
    const tickRate = group.GAME_TICK_RATE ?? 20;
    const snapshotRate = group.SNAPSHOT_RATE ?? 10;
    if (snapshotRate > tickRate) {
      throw new EnvValidationError(
        'Environment validation failed:\n  - SNAPSHOT_RATE: must not exceed GAME_TICK_RATE',
      );
    }

    realtime = {
      ticketSecret,
      allowedOrigins,
      authTimeoutMs: (group.REALTIME_AUTH_TIMEOUT_SECONDS ?? 10) * 1000,
      reconnectGraceMs: (group.REALTIME_RECONNECT_GRACE_SECONDS ?? 15) * 1000,
      channelCapacity: group.CHANNEL_CAPACITY ?? gameConfig.multiplayer.defaultChannelCapacity,
      channelSwitchCooldownMs: (group.CHANNEL_SWITCH_COOLDOWN_SECONDS ?? 10) * 1000,
      channelEmptyTtlMs: (group.CHANNEL_EMPTY_TTL_SECONDS ?? 60) * 1000,
      maxChannels: group.MAX_CHANNELS ?? 20,
      tickRate,
      snapshotRate,
      inputRatePerSecond: group.INPUT_RATE_LIMIT ?? 25,
      chatRateLimitCount: group.CHAT_RATE_LIMIT_COUNT ?? 5,
      chatRateLimitWindowMs: (group.CHAT_RATE_LIMIT_WINDOW_SECONDS ?? 10) * 1000,
      chatNearbyRadius: group.CHAT_NEARBY_RADIUS ?? 96,
      chatRetentionDays: group.CHAT_RETENTION_DAYS ?? 14,
      supabase,
    };
  }

  return {
    port: base.GAME_SERVER_PORT ?? 4002,
    logLevel: base.LOG_LEVEL ?? 'info',
    production,
    authMode,
    realtime,
  };
}
