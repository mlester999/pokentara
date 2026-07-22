import { describe, expect, it } from 'vitest';
import { EnvValidationError } from '@pokentara/observability';
import { loadEnv } from '../env';
import { checkFakeHarnessAllowed } from '../testing/harness-guard';
import { configuredSource, hostedProductionSource } from './helpers';

describe('loadEnv — development', () => {
  it('starts with no configuration at all: defaulted disabled mode', () => {
    const env = loadEnv({});
    expect(env.authMode).toBe('disabled');
    expect(env.authModeDefaulted).toBe(true);
    expect(env.account).toBeNull();
    expect(env.port).toBe(4001);
    expect(env.production).toBe(false);
  });

  it('explicit disabled mode works and is not marked defaulted', () => {
    const env = loadEnv({ POKENTARA_AUTH_MODE: 'disabled' });
    expect(env.authMode).toBe('disabled');
    expect(env.authModeDefaulted).toBe(false);
    expect(env.account).toBeNull();
  });

  it('explicit fake mode works with the full group', () => {
    const env = loadEnv(configuredSource);
    expect(env.authMode).toBe('fake');
    expect(env.account).not.toBeNull();
  });

  it('explicit hosted mode works with the full group', () => {
    const env = loadEnv({ ...configuredSource, POKENTARA_AUTH_MODE: 'hosted' });
    expect(env.authMode).toBe('hosted');
    expect(env.account).not.toBeNull();
  });

  it('rejects Supabase values without an explicit mode (no implicit selection)', () => {
    expect(() => loadEnv({ SUPABASE_URL: 'https://example.supabase.co' })).toThrow(
      /POKENTARA_AUTH_MODE/,
    );
  });

  it('rejects a partial Supabase group in hosted and fake modes', () => {
    for (const mode of ['hosted', 'fake']) {
      expect(() =>
        loadEnv({ POKENTARA_AUTH_MODE: mode, SUPABASE_URL: 'https://example.supabase.co' }),
      ).toThrow(EnvValidationError);
    }
  });

  it('rejects unknown mode values without echoing other config', () => {
    expect(() => loadEnv({ POKENTARA_AUTH_MODE: 'wanderer' })).toThrow(/must be one of/);
  });
});

describe('loadEnv — production fail-closed', () => {
  it('accepts hosted mode with complete valid configuration', () => {
    const env = loadEnv(hostedProductionSource);
    expect(env.authMode).toBe('hosted');
    expect(env.production).toBe(true);
    expect(env.account?.cookie.secure).toBe(true);
  });

  it('fails when the mode is missing in production', () => {
    const { POKENTARA_AUTH_MODE: _drop, ...rest } = hostedProductionSource;
    expect(() => loadEnv(rest)).toThrow(/required in production/);
  });

  it('rejects fake mode in production', () => {
    expect(() => loadEnv({ ...hostedProductionSource, POKENTARA_AUTH_MODE: 'fake' })).toThrow(
      /not allowed in production/,
    );
  });

  it('rejects disabled mode in production', () => {
    expect(() => loadEnv({ ...hostedProductionSource, POKENTARA_AUTH_MODE: 'disabled' })).toThrow(
      /not allowed in production/,
    );
  });

  it('rejects hosted production with a missing Supabase group', () => {
    expect(() => loadEnv({ POKENTARA_AUTH_MODE: 'hosted', NODE_ENV: 'production' })).toThrow(
      EnvValidationError,
    );
  });

  it('error messages name keys but never values', () => {
    try {
      loadEnv({ ...hostedProductionSource, SUPABASE_ANON_KEY: '' });
      throw new Error('expected loadEnv to throw');
    } catch (error) {
      const message = String(error);
      expect(message).toContain('SUPABASE_ANON_KEY');
      expect(message).not.toContain('service-key-for-tests-only-not-real');
      expect(message).not.toContain('anon-key-for-tests-only-not-real');
    }
  });
});

describe('loadEnv — asymmetric JWT signing key', () => {
  it('hosted production requires the private signing key', () => {
    const { POKENTARA_JWT_PRIVATE_KEY: _drop, ...rest } = hostedProductionSource;
    expect(() => loadEnv(rest)).toThrow(/POKENTARA_JWT_PRIVATE_KEY/);
  });

  it('hosted production requires the key id', () => {
    const { POKENTARA_JWT_KEY_ID: _drop, ...rest } = hostedProductionSource;
    expect(() => loadEnv(rest)).toThrow(/POKENTARA_JWT_KEY_ID/);
  });

  it('rejects a malformed private key without echoing it', () => {
    try {
      loadEnv({ ...hostedProductionSource, POKENTARA_JWT_PRIVATE_KEY: 'not-a-real-key-value' });
      throw new Error('expected loadEnv to throw');
    } catch (error) {
      const message = String(error);
      expect(message).toContain('POKENTARA_JWT_PRIVATE_KEY');
      expect(message).not.toContain('not-a-real-key-value');
    }
  });

  it('rejects a public key where the private key is required', () => {
    const spki = Buffer.from(
      '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEgL2h74NHw2mhu0fQpgbqmyEX4OCD\nR8VADF9P18aR082JOEHRE2zaMKs5tb5RoCarA5/LBPvZF5U4ZY7QZ+hJDg==\n-----END PUBLIC KEY-----',
    ).toString('base64');
    expect(() => loadEnv({ ...hostedProductionSource, POKENTARA_JWT_PRIVATE_KEY: spki })).toThrow(
      /PRIVATE signing key/,
    );
  });

  it('rejects any algorithm other than ES256', () => {
    for (const alg of ['HS256', 'RS256', 'none']) {
      expect(() => loadEnv({ ...hostedProductionSource, POKENTARA_JWT_ALGORITHM: alg })).toThrow(
        /POKENTARA_JWT_ALGORITHM/,
      );
    }
    expect(() =>
      loadEnv({ ...hostedProductionSource, POKENTARA_JWT_ALGORITHM: 'ES256' }),
    ).not.toThrow();
  });

  it('refuses the legacy SUPABASE_JWT_SECRET entirely (no hidden HS256 path)', () => {
    for (const mode of ['hosted', 'fake']) {
      try {
        loadEnv({
          ...configuredSource,
          POKENTARA_AUTH_MODE: mode,
          SUPABASE_JWT_SECRET: 'legacy-secret-value-that-must-never-print',
        });
        throw new Error('expected loadEnv to throw');
      } catch (error) {
        const message = String(error);
        expect(message).toContain('SUPABASE_JWT_SECRET');
        expect(message).toContain('no longer used');
        expect(message).not.toContain('legacy-secret-value-that-must-never-print');
      }
    }
  });

  it('legacy-secret-only configuration cannot start hosted mode', () => {
    const legacyOnly = { ...hostedProductionSource };
    delete legacyOnly.POKENTARA_JWT_PRIVATE_KEY;
    delete legacyOnly.POKENTARA_JWT_KEY_ID;
    expect(() => loadEnv({ ...legacyOnly, SUPABASE_JWT_SECRET: 'legacy-secret-value' })).toThrow(
      /SUPABASE_JWT_SECRET/,
    );
  });

  it('configures issuer and audience with safe defaults and overrides', () => {
    const env = loadEnv(configuredSource);
    expect(env.account?.accountJwt.issuer).toBe('pokentara-api');
    expect(env.account?.accountJwt.audience).toBe('authenticated');
    expect(env.account?.accountJwt.keyId).toBe(configuredSource.POKENTARA_JWT_KEY_ID);

    const custom = loadEnv({
      ...configuredSource,
      POKENTARA_JWT_ISSUER: 'https://api.pokentara.example',
      POKENTARA_JWT_AUDIENCE: 'authenticated',
    });
    expect(custom.account?.accountJwt.issuer).toBe('https://api.pokentara.example');
  });

  it('disabled mode requires no signing configuration', () => {
    const env = loadEnv({ POKENTARA_AUTH_MODE: 'disabled' });
    expect(env.account).toBeNull();
  });
});

describe('loadEnv — cookie and CORS hardening (unchanged behavior)', () => {
  it('builds the allowlist from web and game origins by default', () => {
    const env = loadEnv(configuredSource);
    expect(env.account?.allowedOrigins).toEqual(['http://localhost:3005', 'http://localhost:4173']);
    expect(env.account?.cookie).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('honors an explicit CORS allowlist and rejects wildcards', () => {
    const env = loadEnv({
      ...configuredSource,
      CORS_ALLOWED_ORIGINS: 'https://pokentara.example,https://play.pokentara.example',
    });
    expect(env.account?.allowedOrigins).toEqual([
      'https://pokentara.example',
      'https://play.pokentara.example',
    ]);
    expect(() => loadEnv({ ...configuredSource, CORS_ALLOWED_ORIGINS: '*' })).toThrow();
  });

  it('treats blank optional cookie/CORS entries as unset (owner .env templates)', () => {
    const env = loadEnv({
      ...configuredSource,
      CORS_ALLOWED_ORIGINS: '',
      AUTH_COOKIE_NAME: '',
      AUTH_COOKIE_DOMAIN: '',
      AUTH_COOKIE_SECURE: '',
      AUTH_COOKIE_SAME_SITE: '',
      POKENTARA_JWT_ISSUER: '',
      POKENTARA_JWT_AUDIENCE: '',
      SOLANA_NETWORK: '',
    });
    expect(env.account?.allowedOrigins).toEqual(['http://localhost:3005', 'http://localhost:4173']);
    expect(env.account?.cookie).toMatchObject({
      name: 'pk_session',
      secure: false,
      sameSite: 'lax',
      domain: undefined,
    });
    expect(env.account?.accountJwt.issuer).toBe('pokentara-api');
    expect(env.account?.solanaNetwork).toBe('mainnet-beta');
  });

  it('applies fake-mode realtime defaults and validates hosted realtime config', () => {
    const {
      REALTIME_TICKET_SECRET: _s,
      GAME_SERVER_PUBLIC_URL: _u,
      ...withoutRealtime
    } = configuredSource;
    // Fake mode: zero realtime config needed (committed dev secret + local URL).
    const fake = loadEnv(withoutRealtime);
    expect(fake.account?.realtime.gameServerUrl).toBe('ws://localhost:4102/realtime');
    expect(fake.account?.realtime.ticketTtlSeconds).toBe(45);

    // Hosted mode: both are required, the fake secret is rejected, and
    // production insists on wss://.
    expect(() => loadEnv({ ...withoutRealtime, POKENTARA_AUTH_MODE: 'hosted' })).toThrow(
      /REALTIME_TICKET_SECRET/,
    );
    expect(() =>
      loadEnv({
        ...configuredSource,
        POKENTARA_AUTH_MODE: 'hosted',
        REALTIME_TICKET_SECRET: 'pokentara-fake-realtime-ticket-secret-dev-only',
      }),
    ).toThrow(/fake/);
    expect(() =>
      loadEnv({
        ...hostedProductionSource,
        GAME_SERVER_PUBLIC_URL: 'ws://plain.example/realtime',
      }),
    ).toThrow(/wss/);
    expect(() =>
      loadEnv({ ...hostedProductionSource, GAME_SERVER_PUBLIC_URL: 'https://web.example' }),
    ).toThrow(/ws:\/\/ or wss:\/\//);
  });

  it('forces Secure cookies in production', () => {
    expect(() => loadEnv({ ...hostedProductionSource, AUTH_COOKIE_SECURE: 'false' })).toThrow(
      /Secure/,
    );
    const env = loadEnv(hostedProductionSource);
    expect(env.account?.cookie.secure).toBe(true);
  });

  it('rejects SameSite=None without Secure', () => {
    expect(() =>
      loadEnv({
        ...configuredSource,
        AUTH_COOKIE_SAME_SITE: 'none',
        AUTH_COOKIE_SECURE: 'false',
      }),
    ).toThrow(/SameSite=None/);
  });
});

describe('fake harness guard', () => {
  it('allows the harness in development', () => {
    expect(checkFakeHarnessAllowed({})).toEqual({ allowed: true, reason: null });
    expect(checkFakeHarnessAllowed({ NODE_ENV: 'development' }).allowed).toBe(true);
    expect(checkFakeHarnessAllowed({ POKENTARA_AUTH_MODE: 'fake' }).allowed).toBe(true);
  });

  it('refuses to start under NODE_ENV=production', () => {
    const result = checkFakeHarnessAllowed({ NODE_ENV: 'production' });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/production/);
  });

  it('refuses a conflicting explicit mode', () => {
    const result = checkFakeHarnessAllowed({ POKENTARA_AUTH_MODE: 'hosted' });
    expect(result.allowed).toBe(false);
  });
});
