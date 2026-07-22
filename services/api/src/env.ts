/**
 * Validated API environment, keyed on the explicit authentication mode
 * (POKENTARA_AUTH_MODE — see @pokentara/account-core auth-mode):
 *
 * - `hosted`   — the full Supabase group is required and validated; the
 *                only mode a production runtime accepts.
 * - `fake`     — development/test only; the fake harness supplies dummy
 *                group values so the real routes mount over the in-memory
 *                gateway. Production startup rejects it loudly.
 * - `disabled` — development only; the service starts, health checks work
 *                and every account endpoint answers 503 auth-not-configured.
 *
 * A missing mode defaults to `disabled` ONLY in development with no stray
 * Supabase values; in production, or when Supabase configuration is present
 * without an explicit mode, startup fails naming the missing key. Error
 * messages name keys, never values.
 *
 * The service-role key and the ES256 private signing key exist only here,
 * server-side. They are never logged, never echoed, and no NEXT_PUBLIC_/
 * VITE_ variant of either exists anywhere. The signing key is parsed and
 * validated at startup (algorithm, curve, private-not-public) so a broken
 * key fails loudly before the first request — error messages name the
 * variable, never the value.
 */
import { z } from 'zod';
import {
  AUTH_MODES,
  parseAllowedOrigins,
  sessionCookieSettings,
  type AuthMode,
  type CookieSettings,
} from '@pokentara/account-core';
import { EnvValidationError, validateEnv } from '@pokentara/observability';
import {
  FAKE_REALTIME_TICKET_SECRET,
  MIN_TICKET_SECRET_LENGTH,
} from '@pokentara/realtime-protocol/ticket';
import {
  ACCOUNT_JWT_ALGORITHM,
  parseAccountSigningKey,
  type AccountJwtSigner,
  type SigningKeyProblem,
} from './jwt';

/**
 * Treat blank `.env` entries (`KEY=`) as unset. Owner templates leave optional
 * keys present but empty; Node's env-file loader keeps those as `""`, which
 * would otherwise fail enum/string optional schemas.
 */
function stripEmptyEnv(
  source: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(source)) {
    out[key] = value === '' ? undefined : value;
  }
  return out;
}

const baseSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  NODE_ENV: z.string().default('development'),
});

const supabaseGroupSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  /** ES256 private signing key: PKCS#8 PEM or base64-encoded PEM. */
  POKENTARA_JWT_PRIVATE_KEY: z.string().min(1),
  /** Stable key identifier (kid) matching the key imported into Supabase. */
  POKENTARA_JWT_KEY_ID: z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/),
  POKENTARA_JWT_ALGORITHM: z.enum([ACCOUNT_JWT_ALGORITHM]).optional(),
  POKENTARA_JWT_ISSUER: z.string().min(1).max(256).optional(),
  POKENTARA_JWT_AUDIENCE: z.string().min(1).max(256).optional(),
  SOLANA_NETWORK: z.enum(['mainnet-beta', 'devnet', 'testnet']).optional(),
  WEB_ORIGIN: z.string().url(),
  GAME_ORIGIN: z.string().url(),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  AUTH_COOKIE_NAME: z.string().optional(),
  AUTH_COOKIE_DOMAIN: z.string().optional(),
  AUTH_COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  AUTH_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).optional(),
  /** Rate-limit multiplier for load tests and the dev harness (default 1). */
  AUTH_RATE_LIMIT_MULTIPLIER: z.coerce.number().int().min(1).max(100).optional(),
  /** Shared HMAC secret for realtime connection tickets (game server). */
  REALTIME_TICKET_SECRET: z.string().min(MIN_TICKET_SECRET_LENGTH).optional(),
  /** Public WebSocket URL of the game server, returned to clients. */
  GAME_SERVER_PUBLIC_URL: z.string().optional(),
  REALTIME_TICKET_TTL_SECONDS: z.coerce.number().int().min(15).max(120).optional(),
});

export interface RealtimeTicketEnv {
  /** Shared with services/game-server; never client-visible. */
  ticketSecret: string;
  ticketTtlSeconds: number;
  /** ws:// or wss:// URL clients connect to (wss:// required in production). */
  gameServerUrl: string;
}

export interface AccountEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  /** Validated ES256 signer for server-minted account JWTs (never client-side). */
  accountJwt: AccountJwtSigner;
  solanaNetwork: 'mainnet-beta' | 'devnet' | 'testnet';
  webOrigin: string;
  gameOrigin: string;
  allowedOrigins: string[];
  cookie: CookieSettings;
  rateLimitMultiplier: number;
  /** Realtime ticket issuance (Phase 3 multiplayer). */
  realtime: RealtimeTicketEnv;
}

export interface ApiEnv {
  port: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  production: boolean;
  /** Explicit authentication mode this process was started in. */
  authMode: AuthMode;
  /** True when the mode was defaulted (development, no mode set). */
  authModeDefaulted: boolean;
  /** Null in disabled mode (auth endpoints answer 503). */
  account: AccountEnv | null;
}

const GROUP_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'POKENTARA_JWT_PRIVATE_KEY',
  'POKENTARA_JWT_KEY_ID',
  'WEB_ORIGIN',
  'GAME_ORIGIN',
] as const;

const SIGNING_KEY_PROBLEM_HINTS: Record<SigningKeyProblem, string> = {
  malformed: 'not a parseable PKCS#8 PEM or base64-encoded PEM private key',
  'not-private': 'a PUBLIC key was supplied — the API needs the PRIVATE signing key',
  'wrong-type': `not an elliptic-curve key (${ACCOUNT_JWT_ALGORITHM} requires EC P-256)`,
  'wrong-curve': `wrong curve (${ACCOUNT_JWT_ALGORITHM} requires P-256 / prime256v1)`,
};

function resolveServerAuthMode(
  source: Record<string, string | undefined>,
  production: boolean,
): { mode: AuthMode; defaulted: boolean } {
  const raw = source.POKENTARA_AUTH_MODE?.trim().toLowerCase() ?? '';

  if (raw !== '' && !(AUTH_MODES as readonly string[]).includes(raw)) {
    throw new EnvValidationError(
      'Environment validation failed:\n  - POKENTARA_AUTH_MODE: must be one of ' +
        AUTH_MODES.join(', '),
    );
  }

  if (production) {
    if (raw === '') {
      throw new EnvValidationError(
        'Environment validation failed:\n  - POKENTARA_AUTH_MODE: required in production ' +
          '(must be "hosted")',
      );
    }
    if (raw !== 'hosted') {
      throw new EnvValidationError(
        `Environment validation failed:\n  - POKENTARA_AUTH_MODE: "${raw}" is not allowed ` +
          'in production (must be "hosted")',
      );
    }
    return { mode: 'hosted', defaulted: false };
  }

  if (raw === '') {
    const strays = GROUP_KEYS.filter((key) => source[key] !== undefined && source[key] !== '');
    if (strays.length > 0) {
      // Never silently ignore Supabase configuration: the owner must state
      // the intended mode instead of the service guessing from stray keys.
      throw new EnvValidationError(
        'Environment validation failed:\n  - POKENTARA_AUTH_MODE: not set, but Supabase ' +
          `configuration is present (${strays.join(', ')}). Set the mode explicitly.`,
      );
    }
    return { mode: 'disabled', defaulted: true };
  }

  return { mode: raw as AuthMode, defaulted: false };
}

function resolveRealtimeEnv(
  group: {
    REALTIME_TICKET_SECRET?: string;
    GAME_SERVER_PUBLIC_URL?: string;
    REALTIME_TICKET_TTL_SECONDS?: number;
  },
  mode: 'hosted' | 'fake',
  production: boolean,
): RealtimeTicketEnv {
  let ticketSecret = group.REALTIME_TICKET_SECRET ?? null;
  let gameServerUrl = group.GAME_SERVER_PUBLIC_URL ?? null;

  if (mode === 'fake') {
    ticketSecret = ticketSecret ?? FAKE_REALTIME_TICKET_SECRET;
    gameServerUrl = gameServerUrl ?? 'ws://localhost:4102/realtime';
  } else {
    if (!ticketSecret) {
      throw new EnvValidationError(
        'Environment validation failed:\n  - REALTIME_TICKET_SECRET: required in hosted mode ' +
          `(min ${MIN_TICKET_SECRET_LENGTH} characters, shared with services/game-server)`,
      );
    }
    if (ticketSecret === FAKE_REALTIME_TICKET_SECRET) {
      throw new EnvValidationError(
        'Environment validation failed:\n  - REALTIME_TICKET_SECRET: the committed fake ' +
          'development secret is not allowed in hosted mode',
      );
    }
    if (!gameServerUrl) {
      throw new EnvValidationError(
        'Environment validation failed:\n  - GAME_SERVER_PUBLIC_URL: required in hosted mode ' +
          '(the public ws:// or wss:// game-server URL returned to clients)',
      );
    }
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(gameServerUrl);
  } catch {
    throw new EnvValidationError(
      'Environment validation failed:\n  - GAME_SERVER_PUBLIC_URL: not a valid URL',
    );
  }
  if (parsedUrl.protocol !== 'ws:' && parsedUrl.protocol !== 'wss:') {
    throw new EnvValidationError(
      'Environment validation failed:\n  - GAME_SERVER_PUBLIC_URL: must use ws:// or wss://',
    );
  }
  if (production && parsedUrl.protocol !== 'wss:') {
    throw new EnvValidationError(
      'Environment validation failed:\n  - GAME_SERVER_PUBLIC_URL: production requires wss://',
    );
  }

  return {
    ticketSecret,
    ticketTtlSeconds: group.REALTIME_TICKET_TTL_SECONDS ?? 45,
    gameServerUrl,
  };
}

export function loadEnv(source: Record<string, string | undefined>): ApiEnv {
  const normalized = stripEmptyEnv(source);
  const base = validateEnv(baseSchema, normalized);
  const production = base.NODE_ENV === 'production';
  const { mode, defaulted } = resolveServerAuthMode(normalized, production);

  let account: AccountEnv | null = null;

  if (mode === 'hosted' || mode === 'fake') {
    // The legacy shared Supabase JWT secret is no longer an accepted signer.
    // Failing loudly (instead of ignoring it) guarantees no deployment keeps
    // a hidden HS256 path or believes the old variable still does something.
    if ((normalized.SUPABASE_JWT_SECRET ?? '') !== '') {
      throw new EnvValidationError(
        'Environment validation failed:\n  - SUPABASE_JWT_SECRET: no longer used and must be ' +
          'removed. Account JWTs are signed with the Pokentara-owned asymmetric key ' +
          `(POKENTARA_JWT_PRIVATE_KEY, ${ACCOUNT_JWT_ALGORITHM}); Supabase verifies them ` +
          'through its imported JWT signing key (JWKS).',
      );
    }

    const group = validateEnv(supabaseGroupSchema, normalized);

    const signingKey = parseAccountSigningKey(group.POKENTARA_JWT_PRIVATE_KEY);
    if (!signingKey.ok) {
      throw new EnvValidationError(
        'Environment validation failed:\n  - POKENTARA_JWT_PRIVATE_KEY: ' +
          SIGNING_KEY_PROBLEM_HINTS[signingKey.problem],
      );
    }

    const allowedOrigins = parseAllowedOrigins(
      group.CORS_ALLOWED_ORIGINS ?? `${group.WEB_ORIGIN},${group.GAME_ORIGIN}`,
    );
    const cookie = sessionCookieSettings(
      {
        name: group.AUTH_COOKIE_NAME,
        secure:
          group.AUTH_COOKIE_SECURE === undefined ? undefined : group.AUTH_COOKIE_SECURE === 'true',
        sameSite: group.AUTH_COOKIE_SAME_SITE,
        domain: group.AUTH_COOKIE_DOMAIN,
      },
      production,
    );
    account = {
      supabaseUrl: group.SUPABASE_URL,
      supabaseAnonKey: group.SUPABASE_ANON_KEY,
      supabaseServiceRoleKey: group.SUPABASE_SERVICE_ROLE_KEY,
      accountJwt: {
        privateKey: signingKey.privateKey,
        keyId: group.POKENTARA_JWT_KEY_ID,
        issuer: group.POKENTARA_JWT_ISSUER ?? 'pokentara-api',
        audience: group.POKENTARA_JWT_AUDIENCE ?? 'authenticated',
      },
      solanaNetwork: group.SOLANA_NETWORK ?? 'mainnet-beta',
      webOrigin: new URL(group.WEB_ORIGIN).origin,
      gameOrigin: new URL(group.GAME_ORIGIN).origin,
      allowedOrigins,
      cookie,
      rateLimitMultiplier: group.AUTH_RATE_LIMIT_MULTIPLIER ?? 1,
      realtime: resolveRealtimeEnv(group, mode, production),
    };
  }

  return {
    // validateEnv's generic unifies zod input and output types, so defaulted
    // values still type as possibly-undefined; the runtime defaults are real.
    port: base.API_PORT ?? 4001,
    logLevel: base.LOG_LEVEL ?? 'info',
    production,
    authMode: mode,
    authModeDefaulted: defaulted,
    account,
  };
}
