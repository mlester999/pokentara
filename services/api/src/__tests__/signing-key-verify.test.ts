/**
 * Local signing-key consistency verification (phase2:verify-signing-key
 * core): matching artifact sets pass; mismatched keypairs, missing private
 * components, wrong curves/algorithms/kids and malformed inputs are
 * BLOCKED; rendered output never contains secret material.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  renderSigningKeyReport,
  verifySigningKeyArtifacts,
  type SigningKeyArtifacts,
} from '../../../../scripts/signing-key-core.mjs';
import { TEST_JWT_KEY_ID, TEST_JWT_PRIVATE_KEY_PEM } from '../testing/test-signing-key';

/** Build a fully consistent artifact set for a private key PEM. */
function artifactsFor(privatePem: string, kid: string = TEST_JWT_KEY_ID): SigningKeyArtifacts {
  const key = createPrivateKey(privatePem);
  const jwk = key.export({ format: 'jwk' }) as Record<string, string>;
  const importJwk = {
    kty: 'EC',
    kid,
    use: 'sig',
    key_ops: ['sign', 'verify'],
    alg: 'ES256',
    ext: true,
    d: jwk.d,
    crv: jwk.crv,
    x: jwk.x,
    y: jwk.y,
  };
  const { d: _d, ...publicParts } = importJwk;
  return {
    privatePem,
    importJwkJson: JSON.stringify(importJwk),
    publicPem: createPublicKey(key).export({ type: 'spki', format: 'pem' }) as string,
    publicJwkJson: JSON.stringify({ ...publicParts, key_ops: ['verify'] }),
    metadataJson: JSON.stringify({ kid, algorithm: 'ES256', curve: 'P-256' }),
    expectedKid: kid,
  };
}

const otherKeyPem = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();

function checkNamed(artifacts: SigningKeyArtifacts, name: string) {
  return verifySigningKeyArtifacts(artifacts).checks.filter((c) => c.name === name);
}

describe('verify-signing-key core', () => {
  it('passes a fully consistent artifact set, reporting kid and fingerprint', () => {
    const report = verifySigningKeyArtifacts(artifactsFor(TEST_JWT_PRIVATE_KEY_PEM));
    expect(report.summary).toBe('PASS');
    expect(report.kid).toBe(TEST_JWT_KEY_ID);
    expect(report.fingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(report.checks.filter((c) => c.name === 'round-trip')).toHaveLength(2);
  });

  it('blocks when the import JWK belongs to a DIFFERENT keypair than the private PEM', () => {
    const artifacts = artifactsFor(TEST_JWT_PRIVATE_KEY_PEM);
    const foreign = artifactsFor(otherKeyPem);
    const report = verifySigningKeyArtifacts({
      ...artifacts,
      importJwkJson: foreign.importJwkJson,
    });
    expect(report.summary).toBe('BLOCKED');
    expect(
      report.checks.some((c) => c.name === 'keypair-consistency' && c.detail.includes('DIFFERENT')),
    ).toBe(true);
  });

  it('blocks an import JWK with no private component d', () => {
    const artifacts = artifactsFor(TEST_JWT_PRIVATE_KEY_PEM);
    const jwk = JSON.parse(artifacts.importJwkJson!) as Record<string, unknown>;
    delete jwk.d;
    const report = verifySigningKeyArtifacts({
      ...artifacts,
      importJwkJson: JSON.stringify(jwk),
    });
    expect(report.summary).toBe('BLOCKED');
    expect(report.checks.some((c) => c.name === 'import-jwk' && c.detail.includes('`d`'))).toBe(
      true,
    );
  });

  it('blocks wrong curve and wrong algorithm', () => {
    const artifacts = artifactsFor(TEST_JWT_PRIVATE_KEY_PEM);
    const jwk = JSON.parse(artifacts.importJwkJson!) as Record<string, unknown>;

    const p384 = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).privateKey.export({
      format: 'jwk',
    }) as Record<string, string>;
    const wrongCurve = verifySigningKeyArtifacts({
      ...artifacts,
      importJwkJson: JSON.stringify({ ...jwk, crv: p384.crv, x: p384.x, y: p384.y, d: p384.d }),
    });
    expect(wrongCurve.summary).toBe('BLOCKED');
    expect(
      wrongCurve.checks.some((c) => c.name === 'import-jwk' && c.detail.includes('P-256')),
    ).toBe(true);

    const wrongAlg = verifySigningKeyArtifacts({
      ...artifacts,
      importJwkJson: JSON.stringify({ ...jwk, alg: 'RS256' }),
    });
    expect(wrongAlg.summary).toBe('BLOCKED');
    expect(wrongAlg.checks.some((c) => c.name === 'import-jwk' && c.detail.includes('ES256'))).toBe(
      true,
    );
  });

  it('blocks kid mismatches against metadata and against the configured key id', () => {
    const artifacts = artifactsFor(TEST_JWT_PRIVATE_KEY_PEM);
    const metadataMismatch = verifySigningKeyArtifacts({
      ...artifacts,
      metadataJson: JSON.stringify({ kid: 'some-other-kid' }),
    });
    expect(metadataMismatch.checks.some((c) => c.name === 'kid' && c.status === 'BLOCKED')).toBe(
      true,
    );

    const envMismatch = verifySigningKeyArtifacts({
      ...artifacts,
      expectedKid: 'configured-elsewhere',
    });
    expect(envMismatch.summary).toBe('BLOCKED');
    expect(
      envMismatch.checks.some((c) => c.name === 'kid' && c.detail.includes('POKENTARA_JWT_KEY_ID')),
    ).toBe(true);
  });

  it('blocks malformed JSON, malformed PEMs and private material in public artifacts', () => {
    const artifacts = artifactsFor(TEST_JWT_PRIVATE_KEY_PEM);
    expect(verifySigningKeyArtifacts({ ...artifacts, importJwkJson: 'not-json{' }).summary).toBe(
      'BLOCKED',
    );
    expect(verifySigningKeyArtifacts({ ...artifacts, privatePem: 'garbage' }).summary).toBe(
      'BLOCKED',
    );
    expect(
      verifySigningKeyArtifacts({ ...artifacts, publicPem: TEST_JWT_PRIVATE_KEY_PEM }).summary,
    ).toBe('BLOCKED');
    const dInPublic = verifySigningKeyArtifacts({
      ...artifacts,
      publicJwkJson: artifacts.importJwkJson,
    });
    expect(dInPublic.checks.some((c) => c.name === 'public-jwk' && c.status === 'BLOCKED')).toBe(
      true,
    );
    // Missing artifacts block; the optional public JWK only warns.
    expect(checkNamed({ ...artifacts, privatePem: null }, 'private-pem')[0]?.status).toBe(
      'BLOCKED',
    );
    expect(checkNamed({ ...artifacts, publicJwkJson: null }, 'public-jwk')[0]?.status).toBe(
      'WARNING',
    );
  });

  it('renders reports without any secret material and throws on a leak', () => {
    const artifacts = artifactsFor(TEST_JWT_PRIVATE_KEY_PEM);
    const report = verifySigningKeyArtifacts(artifacts);
    const text = renderSigningKeyReport(report, {
      privatePem: artifacts.privatePem,
      importJwkJson: artifacts.importJwkJson,
    });
    const d = (JSON.parse(artifacts.importJwkJson!) as { d: string }).d;
    expect(text).not.toContain('BEGIN PRIVATE KEY');
    expect(text).not.toContain(d);
    expect(text).toContain(`kid                : ${TEST_JWT_KEY_ID}`);
    expect(text).toContain('Overall: PASS');

    // The guard must throw if a check detail ever carried private material.
    const leaky = {
      ...report,
      checks: [{ status: 'PASS' as const, name: 'oops', detail: `leak ${d}` }],
    };
    expect(() => renderSigningKeyReport(leaky, { importJwkJson: artifacts.importJwkJson })).toThrow(
      /leaked/,
    );
  });
});
