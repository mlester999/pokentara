/**
 * Signing-key generator tests: one execution must produce ONE consistent
 * ES256 P-256 keypair across every artifact, with restrictive permissions
 * on private files, CLI-compatible import-JWK structure, secret-free
 * metadata and secret-free terminal output. Keys are generated into a
 * throwaway temp directory and deleted afterwards.
 */
import { execFileSync } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(repoRoot, 'scripts/generate-jwt-signing-key.mjs');

const outDir = mkdtempSync(path.join(tmpdir(), 'pokentara-keygen-test-'));
const stdout = execFileSync(process.execPath, [script, outDir], { encoding: 'utf8' });

const read = (name: string) => readFileSync(path.join(outDir, name), 'utf8');
const privatePem = read('pokentara-jwt-es256.private.pem');
const importJwk = JSON.parse(read('pokentara-jwt-es256.import.jwk.json')) as Record<
  string,
  unknown
>;
const publicPem = read('pokentara-jwt-es256.public.pem');
const publicJwk = JSON.parse(read('pokentara-jwt-es256.public.jwk.json')) as Record<
  string,
  unknown
>;
const metadataText = read('pokentara-jwt-es256.metadata.json');
const metadata = JSON.parse(metadataText) as Record<string, unknown>;
const envText = read('pokentara-jwt-es256.env');

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

describe('generate-jwt-signing-key', () => {
  it('produces a PKCS#8 EC P-256 private PEM', () => {
    expect(privatePem).toContain('-----BEGIN PRIVATE KEY-----');
    const key = createPrivateKey(privatePem);
    expect(key.asymmetricKeyType).toBe('ec');
    expect(key.asymmetricKeyDetails?.namedCurve).toBe('prime256v1');
  });

  it('produces an import JWK matching the official supabase gen signing-key field set', () => {
    // The exact fields (and only these) that `supabase gen signing-key
    // --algorithm ES256` emits — the dashboard import format.
    expect(Object.keys(importJwk).sort()).toEqual(
      ['alg', 'crv', 'd', 'ext', 'key_ops', 'kid', 'kty', 'use', 'x', 'y'].sort(),
    );
    expect(importJwk.kty).toBe('EC');
    expect(importJwk.crv).toBe('P-256');
    expect(importJwk.alg).toBe('ES256');
    expect(importJwk.use).toBe('sig');
    expect(importJwk.key_ops).toEqual(['sign', 'verify']);
    expect(typeof importJwk.d).toBe('string');
    expect((importJwk.d as string).length).toBeGreaterThan(0);
  });

  it('keeps every artifact on the SAME keypair', () => {
    const derived = createPrivateKey(privatePem).export({ format: 'jwk' }) as Record<
      string,
      string
    >;
    expect(importJwk.x).toBe(derived.x);
    expect(importJwk.y).toBe(derived.y);
    expect(importJwk.d).toBe(derived.d);
    expect(publicJwk.x).toBe(derived.x);
    expect(publicJwk.y).toBe(derived.y);
  });

  it('excludes private material from the public artifacts and metadata', () => {
    expect(publicJwk.d).toBeUndefined();
    expect(publicJwk.key_ops).toEqual(['verify']);
    expect(publicPem).not.toContain('PRIVATE');
    expect(metadataText).not.toContain(importJwk.d as string);
    expect(metadataText).not.toContain('PRIVATE KEY');
    expect(Object.keys(metadata).sort()).toEqual(
      ['algorithm', 'createdAt', 'curve', 'files', 'kid', 'publicKeyFingerprint'].sort(),
    );
    expect(metadata.publicKeyFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('uses one stable kid across import JWK, public JWK, metadata and env lines', () => {
    const kid = importJwk.kid as string;
    expect(kid).toMatch(/^[0-9a-f-]{36}$/); // UUID, like the official CLI
    expect(publicJwk.kid).toBe(kid);
    expect(metadata.kid).toBe(kid);
    expect(envText).toContain(`POKENTARA_JWT_KEY_ID=${kid}`);
    const envKeyLine = /POKENTARA_JWT_PRIVATE_KEY=(.+)/.exec(envText)?.[1] ?? '';
    expect(Buffer.from(envKeyLine, 'base64').toString('utf8')).toBe(privatePem);
  });

  it('restricts permissions on every private file (0600)', () => {
    for (const name of [
      'pokentara-jwt-es256.private.pem',
      'pokentara-jwt-es256.import.jwk.json',
      'pokentara-jwt-es256.env',
    ]) {
      expect(statSync(path.join(outDir, name)).mode & 0o777).toBe(0o600);
    }
  });

  it('prints NO private material to the terminal', () => {
    expect(stdout).not.toContain('BEGIN PRIVATE KEY');
    expect(stdout).not.toContain(importJwk.d as string);
    const envKeyLine = /POKENTARA_JWT_PRIVATE_KEY=(.+)/.exec(envText)?.[1] ?? '';
    expect(envKeyLine.length).toBeGreaterThan(0);
    expect(stdout).not.toContain(envKeyLine);
    // It may print the kid and the public fingerprint.
    expect(stdout).toContain(importJwk.kid as string);
    expect(stdout).toContain(metadata.publicKeyFingerprint as string);
  });

  it('refuses to overwrite existing key material without --force', () => {
    expect(() =>
      execFileSync(process.execPath, [script, outDir], { encoding: 'utf8', stdio: 'pipe' }),
    ).toThrow();
    // --force replaces the keys (new keypair, new kid).
    const forced = execFileSync(process.execPath, [script, outDir, '--force'], {
      encoding: 'utf8',
    });
    expect(forced).toContain('key id');
    const replaced = JSON.parse(read('pokentara-jwt-es256.import.jwk.json')) as { kid: string };
    expect(replaced.kid).not.toBe(importJwk.kid);
  });
});
