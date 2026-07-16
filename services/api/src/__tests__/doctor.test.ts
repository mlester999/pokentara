/**
 * Hosted-readiness doctor: pure-core tests. The doctor must classify local
 * readiness correctly, stay strictly read-only (it receives everything it
 * may touch through this fs adapter) and never leak secret values.
 */
import { createPrivateKey } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { renderReport, runDoctor, type DoctorFs } from '../../../../scripts/phase2-doctor-core.mjs';
import {
  TEST_JWT_KEY_ID,
  TEST_JWT_PRIVATE_KEY_BASE64,
  TEST_JWT_PRIVATE_KEY_PEM,
  TEST_JWT_PUBLIC_KEY_PEM,
} from '../testing/test-signing-key';

const repoFiles = [
  'node_modules/.bin/supabase',
  'supabase/migrations',
  'supabase/tests/database',
  'supabase/config.toml',
  'docs/phase2-owner-setup.md',
];

const IMPORT_JWK_PATH = '.secrets/pokentara-jwt/pokentara-jwt-es256.import.jwk.json';

/** A local import JWK matching the committed test signing key. */
function testImportJwkJson(kid: string = TEST_JWT_KEY_ID): string {
  const jwk = createPrivateKey(TEST_JWT_PRIVATE_KEY_PEM).export({ format: 'jwk' }) as Record<
    string,
    string
  >;
  return JSON.stringify({
    kty: 'EC',
    kid,
    use: 'sig',
    key_ops: ['sign', 'verify'],
    alg: 'ES256',
    ext: true,
    d: jwk.d,
    crv: 'P-256',
    x: jwk.x,
    y: jwk.y,
  });
}

function fakeFs(
  overrides: {
    missing?: string[];
    linked?: boolean;
    migrations?: string[];
    importJwkJson?: string | null;
  } = {},
): DoctorFs {
  const missing = overrides.missing ?? [];
  const importJwkJson =
    overrides.importJwkJson === undefined ? testImportJwkJson() : overrides.importJwkJson;
  return {
    exists: (path) => {
      if (path === 'supabase/.temp/project-ref') return overrides.linked ?? false;
      if (path === IMPORT_JWK_PATH) return importJwkJson !== null;
      return repoFiles.includes(path) && !missing.includes(path);
    },
    readdir: (path) => {
      if (path === 'supabase/migrations') {
        return overrides.migrations ?? ['20260715120000_phase2_accounts.sql'];
      }
      return [];
    },
    readFile: (path) => (path === IMPORT_JWK_PATH ? importJwkJson : null),
  };
}

const completeOwnerEnv: Record<string, string> = {
  POKENTARA_AUTH_MODE: 'hosted',
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key-value-that-must-never-print',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-value-that-must-never-print',
  POKENTARA_JWT_PRIVATE_KEY: TEST_JWT_PRIVATE_KEY_BASE64,
  POKENTARA_JWT_KEY_ID: TEST_JWT_KEY_ID,
  POKENTARA_JWT_SIGNING_KEY_IMPORTED: 'true',
  POKENTARA_JWT_SIGNING_KEY_ACTIVATED: 'true',
  SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
  WEB_ORIGIN: 'https://pokentara.example',
  GAME_ORIGIN: 'https://play.pokentara.example',
  SUPABASE_REMOTE_WRITES_APPROVED: 'false',
  RUN_HOSTED_SUPABASE_TESTS: 'false',
};

describe('phase2 doctor', () => {
  it('reports overall readiness for a complete local setup', () => {
    const report = runDoctor(completeOwnerEnv, fakeFs({ linked: true }));
    expect(report.summary).not.toBe('BLOCKED');
    expect(report.checks.find((c) => c.name === 'supabase-group')?.status).toBe('PASS');
    expect(report.checks.find((c) => c.name === 'migrations')?.status).toBe('PASS');
    const signingKey = report.checks.filter((c) => c.name === 'signing-key');
    expect(signingKey.length).toBeGreaterThan(0);
    expect(signingKey.every((c) => c.status === 'PASS')).toBe(true);
    expect(report.checks.find((c) => c.name === 'signing-key-import')?.status).toBe('PASS');
    expect(report.checks.find((c) => c.name === 'signing-key-activation')?.status).toBe('PASS');
    expect(report.checks.find((c) => c.name === 'signing-key-artifacts')?.status).toBe('PASS');
    const gates = report.checks.filter((c) => c.name === 'gates');
    expect(gates.every((c) => c.status === 'PASS')).toBe(true);
  });

  it('stays WARNING (never PASS) until hosted JWKS/RLS validation, even fully acknowledged', () => {
    const report = runDoctor(completeOwnerEnv, fakeFs({ linked: true }));
    expect(report.summary).toBe('WARNING');
    const pending = report.checks.find((c) => c.name === 'jwks-verification');
    expect(pending?.status).toBe('WARNING');
    expect(pending?.detail).toContain('JWKS');
  });

  it('reports BLOCKED when the private signing key is missing in hosted mode', () => {
    const { POKENTARA_JWT_PRIVATE_KEY: _drop, ...rest } = completeOwnerEnv;
    const report = runDoctor(rest, fakeFs({ linked: true }));
    expect(report.summary).toBe('BLOCKED');
    const group = report.checks.find((c) => c.name === 'supabase-group');
    expect(group?.status).toBe('BLOCKED');
    expect(group?.detail).toContain('POKENTARA_JWT_PRIVATE_KEY');
  });

  it('reports BLOCKED for malformed or public-only signing keys, naming no values', () => {
    for (const bad of ['not-a-key-at-all', TEST_JWT_PUBLIC_KEY_PEM]) {
      const report = runDoctor(
        { ...completeOwnerEnv, POKENTARA_JWT_PRIVATE_KEY: bad },
        fakeFs({ linked: true }),
      );
      const check = report.checks.find((c) => c.name === 'signing-key');
      expect(report.summary).toBe('BLOCKED');
      expect(check?.status).toBe('BLOCKED');
      expect(check?.detail).toContain('POKENTARA_JWT_PRIVATE_KEY');
      expect(check?.detail).not.toContain(bad);
    }
  });

  it('blocks a wrong algorithm and an invalid key id', () => {
    const badAlg = runDoctor({ ...completeOwnerEnv, POKENTARA_JWT_ALGORITHM: 'HS256' }, fakeFs());
    expect(badAlg.checks.some((c) => c.name === 'signing-key' && c.detail.includes('ES256'))).toBe(
      true,
    );
    expect(badAlg.summary).toBe('BLOCKED');

    const badKid = runDoctor(
      { ...completeOwnerEnv, POKENTARA_JWT_KEY_ID: 'no spaces allowed!' },
      fakeFs(),
    );
    expect(badKid.checks.some((c) => c.name === 'signing-key' && c.status === 'BLOCKED')).toBe(
      true,
    );
  });

  it('blocks hosted mode until the private-JWK import is acknowledged', () => {
    const { POKENTARA_JWT_SIGNING_KEY_IMPORTED: _drop, ...rest } = completeOwnerEnv;
    const report = runDoctor(rest, fakeFs({ linked: true }));
    expect(report.summary).toBe('BLOCKED');
    const check = report.checks.find((c) => c.name === 'signing-key-import');
    expect(check?.status).toBe('BLOCKED');
    expect(check?.detail).toContain('POKENTARA_JWT_SIGNING_KEY_IMPORTED');
    expect(check?.detail).toContain('import.jwk.json');
  });

  it('blocks hosted mode until key activation is acknowledged', () => {
    const { POKENTARA_JWT_SIGNING_KEY_ACTIVATED: _drop, ...rest } = completeOwnerEnv;
    const report = runDoctor(rest, fakeFs({ linked: true }));
    expect(report.summary).toBe('BLOCKED');
    const check = report.checks.find((c) => c.name === 'signing-key-activation');
    expect(check?.status).toBe('BLOCKED');
    expect(check?.detail).toContain('POKENTARA_JWT_SIGNING_KEY_ACTIVATED');
  });

  it('rejects the obsolete public-only import acknowledgment variable', () => {
    const report = runDoctor(
      { ...completeOwnerEnv, POKENTARA_JWT_PUBLIC_KEY_IMPORTED: 'true' },
      fakeFs({ linked: true }),
    );
    expect(report.summary).toBe('BLOCKED');
    const check = report.checks.find(
      (c) => c.name === 'signing-key-import' && c.detail.includes('obsolete'),
    );
    expect(check?.status).toBe('BLOCKED');
    expect(check?.detail).toContain('PRIVATE JWK');
  });

  it('checks the configured key against the local import JWK', () => {
    const consistent = runDoctor(completeOwnerEnv, fakeFs({ linked: true }));
    expect(consistent.checks.find((c) => c.name === 'signing-key-artifacts')?.status).toBe('PASS');

    // A DIFFERENT keypair in the local import JWK must block: Supabase would
    // hold a key that can never verify the API's tokens.
    const otherJwk = (() => {
      const jwk = JSON.parse(testImportJwkJson()) as Record<string, unknown>;
      return JSON.stringify({ ...jwk, x: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
    })();
    const mismatched = runDoctor(
      completeOwnerEnv,
      fakeFs({ linked: true, importJwkJson: otherJwk }),
    );
    const check = mismatched.checks.find((c) => c.name === 'signing-key-artifacts');
    expect(check?.status).toBe('BLOCKED');
    expect(check?.detail).toContain('DIFFERENT keypairs');

    // kid mismatch between env and the artifact must block too.
    const wrongKid = runDoctor(
      completeOwnerEnv,
      fakeFs({ linked: true, importJwkJson: testImportJwkJson('some-other-kid') }),
    );
    expect(wrongKid.checks.find((c) => c.name === 'signing-key-artifacts')?.status).toBe('BLOCKED');

    // Missing local artifact is a WARNING (may be stored elsewhere), never PASS.
    const missing = runDoctor(completeOwnerEnv, fakeFs({ linked: true, importJwkJson: null }));
    expect(missing.checks.find((c) => c.name === 'signing-key-artifacts')?.status).toBe('WARNING');
  });

  it('blocks any lingering legacy SUPABASE_JWT_SECRET configuration', () => {
    const report = runDoctor(
      { ...completeOwnerEnv, SUPABASE_JWT_SECRET: 'legacy-secret-that-must-never-print' },
      fakeFs({ linked: true }),
    );
    expect(report.summary).toBe('BLOCKED');
    const check = report.checks.find((c) => c.name === 'legacy-jwt-secret');
    expect(check?.status).toBe('BLOCKED');
    expect(check?.detail).toContain('remove');

    const text = renderReport(report, {
      ...completeOwnerEnv,
      SUPABASE_JWT_SECRET: 'legacy-secret-that-must-never-print',
    });
    expect(text).toContain('secret SUPABASE_JWT_SECRET: set (value hidden) — legacy, remove it');
    expect(text).not.toContain('legacy-secret-that-must-never-print');
  });

  it('reports BLOCKED when owner credentials are missing entirely', () => {
    const report = runDoctor({}, fakeFs());
    expect(report.summary).toBe('BLOCKED');
    const group = report.checks.find((c) => c.name === 'supabase-group');
    expect(group?.status).toBe('BLOCKED');
    expect(group?.detail).toContain('SUPABASE_URL');
  });

  it('reports BLOCKED for a partial Supabase group, naming missing keys only', () => {
    const report = runDoctor(
      { POKENTARA_AUTH_MODE: 'hosted', SUPABASE_URL: completeOwnerEnv.SUPABASE_URL },
      fakeFs(),
    );
    const group = report.checks.find((c) => c.name === 'supabase-group');
    expect(group?.status).toBe('BLOCKED');
    expect(group?.detail).toContain('SUPABASE_ANON_KEY');
    expect(group?.detail).not.toContain('abcdefghijklmnopqrst');
  });

  it('flags open safety gates as warnings and closed gates as safe', () => {
    const open = runDoctor(
      { ...completeOwnerEnv, SUPABASE_REMOTE_WRITES_APPROVED: 'true' },
      fakeFs({ linked: true }),
    );
    const gate = open.checks.find(
      (c) => c.name === 'gates' && c.detail.includes('SUPABASE_REMOTE_WRITES_APPROVED'),
    );
    expect(gate?.status).toBe('WARNING');
    expect(gate?.detail).toContain('ENABLED');
  });

  it('blocks wildcard credentialed CORS and bad cookie combinations', () => {
    const wildcard = runDoctor({ ...completeOwnerEnv, CORS_ALLOWED_ORIGINS: '*' }, fakeFs());
    expect(wildcard.checks.find((c) => c.name === 'cors')?.status).toBe('BLOCKED');

    const badCookie = runDoctor(
      { ...completeOwnerEnv, AUTH_COOKIE_SAME_SITE: 'none', AUTH_COOKIE_SECURE: 'false' },
      fakeFs(),
    );
    expect(badCookie.checks.find((c) => c.name === 'cookies')?.status).toBe('BLOCKED');
  });

  it('validates migration presence and timestamp ordering', () => {
    const noDir = runDoctor(completeOwnerEnv, fakeFs({ missing: ['supabase/migrations'] }));
    expect(noDir.checks.find((c) => c.name === 'migrations')?.status).toBe('BLOCKED');

    const badName = runDoctor(completeOwnerEnv, fakeFs({ migrations: ['phase2.sql'] }));
    expect(badName.checks.find((c) => c.name === 'migrations')?.status).toBe('BLOCKED');
  });

  it('never prints secret values, only set/missing', () => {
    const report = runDoctor(completeOwnerEnv, fakeFs({ linked: true }));
    const text = renderReport(report, completeOwnerEnv);
    expect(text).toContain('SUPABASE_ANON_KEY: set (value hidden)');
    expect(text).toContain('POKENTARA_JWT_PRIVATE_KEY: set (value hidden)');
    expect(text).not.toContain('anon-key-value-that-must-never-print');
    expect(text).not.toContain('service-role-value-that-must-never-print');
    expect(text).not.toContain(TEST_JWT_PRIVATE_KEY_BASE64);
    expect(text).not.toContain('BEGIN PRIVATE KEY');
    // A doctor run with the raw PEM (not base64) must not leak it either.
    const pemEnv = { ...completeOwnerEnv, POKENTARA_JWT_PRIVATE_KEY: TEST_JWT_PRIVATE_KEY_PEM };
    const pemText = renderReport(runDoctor(pemEnv, fakeFs({ linked: true })), pemEnv);
    expect(pemText).not.toContain('BEGIN PRIVATE KEY');
  });

  it('classifies invalid auth-mode and project-ref values as BLOCKED', () => {
    const badMode = runDoctor({ ...completeOwnerEnv, POKENTARA_AUTH_MODE: 'wanderer' }, fakeFs());
    expect(badMode.checks.find((c) => c.name === 'auth-mode')?.status).toBe('BLOCKED');

    const badRef = runDoctor({ ...completeOwnerEnv, SUPABASE_PROJECT_REF: 'NOPE' }, fakeFs());
    expect(badRef.checks.find((c) => c.name === 'project-ref')?.status).toBe('BLOCKED');
  });
});
