/**
 * Signing-key artifact checks — CORE (pure, unit-tested, local-only).
 *
 * Shared by the readiness doctor and `pnpm phase2:verify-signing-key`.
 * Every function takes file CONTENTS (strings) — no filesystem, no network,
 * no remote actions — and never returns or embeds private material in its
 * results: only status codes, names, kid and the public-key fingerprint.
 */
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

export const SIGNING_KEY_DIR = '.secrets/pokentara-jwt';

export const SIGNING_KEY_FILES = {
  privatePem: 'pokentara-jwt-es256.private.pem',
  importJwk: 'pokentara-jwt-es256.import.jwk.json',
  publicPem: 'pokentara-jwt-es256.public.pem',
  publicJwk: 'pokentara-jwt-es256.public.jwk.json',
  metadata: 'pokentara-jwt-es256.metadata.json',
};

/**
 * Classify an ES256 private-key value WITHOUT ever returning the value.
 * Accepts a PKCS#8 PEM (real or \n-escaped newlines) or a base64-encoded
 * PEM, and requires a PRIVATE EC P-256 key. Mirrors parseAccountSigningKey
 * in services/api/src/jwt.ts.
 * @param {string} raw
 * @returns {'ok' | 'malformed' | 'not-private' | 'wrong-type' | 'wrong-curve'}
 */
export function classifyPrivateKeyPem(raw) {
  let pem = raw.trim();
  if (!pem.startsWith('-----BEGIN')) {
    const decoded = Buffer.from(pem, 'base64').toString('utf8');
    if (!decoded.trimStart().startsWith('-----BEGIN')) return 'malformed';
    pem = decoded.trim();
  }
  pem = pem.replace(/\\n/g, '\n');
  if (pem.includes('PUBLIC KEY-----')) return 'not-private';
  let key;
  try {
    key = createPrivateKey({ key: pem, format: 'pem' });
  } catch {
    return 'malformed';
  }
  if (key.type !== 'private') return 'not-private';
  if (key.asymmetricKeyType !== 'ec') return 'wrong-type';
  if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return 'wrong-curve';
  return 'ok';
}

/** node:crypto KeyObject for a private value classifyPrivateKeyPem accepts. */
function privateKeyFrom(raw) {
  let pem = raw.trim();
  if (!pem.startsWith('-----BEGIN')) pem = Buffer.from(pem, 'base64').toString('utf8').trim();
  return createPrivateKey({ key: pem.replace(/\\n/g, '\n'), format: 'pem' });
}

/** `sha256:<hex>` fingerprint of a key's PUBLIC half (SPKI DER). */
export function publicKeyFingerprint(keyObject) {
  const spki = createPublicKey(keyObject).export({ type: 'spki', format: 'der' });
  return `sha256:${createHash('sha256').update(spki).digest('hex')}`;
}

/**
 * Compare a configured private key (PEM or base64-PEM) against an
 * import-JWK file's contents: same keypair, matching kid. Used by the
 * readiness doctor; never returns key material.
 * @param {string} configuredPrivateKey
 * @param {string} importJwkJson
 * @param {string} configuredKid
 * @returns {{ ok: boolean, detail: string }}
 */
export function checkConfiguredKeyAgainstImportJwk(
  configuredPrivateKey,
  importJwkJson,
  configuredKid,
) {
  if (classifyPrivateKeyPem(configuredPrivateKey) !== 'ok') {
    return { ok: false, detail: 'configured private key does not parse (see signing-key check)' };
  }
  let jwk;
  try {
    jwk = JSON.parse(importJwkJson);
  } catch {
    return { ok: false, detail: 'local import JWK file is not valid JSON' };
  }
  const derived = privateKeyFrom(configuredPrivateKey).export({ format: 'jwk' });
  if (jwk.x !== derived.x || jwk.y !== derived.y) {
    return {
      ok: false,
      detail:
        'POKENTARA_JWT_PRIVATE_KEY and the local import JWK are DIFFERENT keypairs — ' +
        'the API would mint tokens Supabase cannot verify',
    };
  }
  if (typeof jwk.kid === 'string' && jwk.kid !== '' && jwk.kid !== configuredKid) {
    return {
      ok: false,
      detail: 'POKENTARA_JWT_KEY_ID does not match the kid inside the local import JWK',
    };
  }
  return { ok: true, detail: 'configured key matches the local import JWK (keypair and kid)' };
}

/**
 * Full local consistency verification of the generated artifact set.
 * All inputs are file contents (null = file missing). `expectedKid` is the
 * configured POKENTARA_JWT_KEY_ID when available.
 *
 * @param {{ privatePem: string | null, importJwkJson: string | null,
 *           publicPem: string | null, publicJwkJson: string | null,
 *           metadataJson: string | null, expectedKid?: string | null }} inputs
 * @returns {{ checks: Array<{ status: 'PASS'|'WARNING'|'BLOCKED', name: string, detail: string }>,
 *             summary: 'PASS'|'WARNING'|'BLOCKED',
 *             kid: string | null, fingerprint: string | null }}
 */
export function verifySigningKeyArtifacts(inputs) {
  /** @type {Array<{ status: 'PASS'|'WARNING'|'BLOCKED', name: string, detail: string }>} */
  const checks = [];
  const add = (status, name, detail) => checks.push({ status, name, detail });
  let kid = null;
  let fingerprint = null;

  // ---- private PEM ---------------------------------------------------------
  let privateKey = null;
  if (inputs.privatePem === null) {
    add('BLOCKED', 'private-pem', `${SIGNING_KEY_FILES.privatePem} is missing`);
  } else {
    const problem = classifyPrivateKeyPem(inputs.privatePem);
    if (problem !== 'ok') {
      const hints = {
        malformed: 'not a parseable PKCS#8 PEM',
        'not-private': 'holds a public key, not the private key',
        'wrong-type': 'not an elliptic-curve key (ES256 requires EC P-256)',
        'wrong-curve': 'wrong curve (ES256 requires P-256)',
      };
      add('BLOCKED', 'private-pem', `${SIGNING_KEY_FILES.privatePem}: ${hints[problem]}`);
    } else {
      privateKey = privateKeyFrom(inputs.privatePem);
      fingerprint = publicKeyFingerprint(privateKey);
      add('PASS', 'private-pem', 'private key parses as PKCS#8 EC P-256 (ES256)');
    }
  }

  // ---- import JWK (the file Supabase imports) ------------------------------
  let importJwk = null;
  if (inputs.importJwkJson === null) {
    add('BLOCKED', 'import-jwk', `${SIGNING_KEY_FILES.importJwk} is missing`);
  } else {
    try {
      importJwk = JSON.parse(inputs.importJwkJson);
    } catch {
      add('BLOCKED', 'import-jwk', `${SIGNING_KEY_FILES.importJwk} is not valid JSON`);
    }
  }
  if (importJwk !== null) {
    if (importJwk.kty !== 'EC') {
      add('BLOCKED', 'import-jwk', 'kty must be "EC" for ES256');
    } else if (importJwk.crv !== 'P-256') {
      add('BLOCKED', 'import-jwk', 'crv must be "P-256" for ES256');
    } else if (typeof importJwk.d !== 'string' || importJwk.d === '') {
      add(
        'BLOCKED',
        'import-jwk',
        'the import JWK has NO private component `d` — Supabase requires the PRIVATE JWK; ' +
          'a public-only JWK cannot be imported as a signing key',
      );
    } else if (importJwk.alg !== undefined && importJwk.alg !== 'ES256') {
      add('BLOCKED', 'import-jwk', 'alg must be "ES256" when present');
    } else if (typeof importJwk.kid !== 'string' || importJwk.kid === '') {
      add('BLOCKED', 'import-jwk', 'the import JWK has no kid');
    } else {
      kid = importJwk.kid;
      add('PASS', 'import-jwk', 'import JWK is a private ES256 P-256 key with a kid');
    }
  }

  // ---- public PEM -----------------------------------------------------------
  let publicKeyObject = null;
  if (inputs.publicPem === null) {
    add('BLOCKED', 'public-pem', `${SIGNING_KEY_FILES.publicPem} is missing`);
  } else if (inputs.publicPem.includes('PRIVATE')) {
    add('BLOCKED', 'public-pem', `${SIGNING_KEY_FILES.publicPem} contains PRIVATE key material`);
  } else {
    try {
      publicKeyObject = createPublicKey({ key: inputs.publicPem, format: 'pem' });
      if (
        publicKeyObject.asymmetricKeyType !== 'ec' ||
        publicKeyObject.asymmetricKeyDetails?.namedCurve !== 'prime256v1'
      ) {
        publicKeyObject = null;
        add('BLOCKED', 'public-pem', 'public key is not EC P-256');
      } else {
        add('PASS', 'public-pem', 'public key parses as EC P-256 with no private material');
      }
    } catch {
      add('BLOCKED', 'public-pem', `${SIGNING_KEY_FILES.publicPem} is not a parseable PEM`);
    }
  }

  // ---- optional public JWK ---------------------------------------------------
  if (inputs.publicJwkJson === null) {
    add('WARNING', 'public-jwk', `${SIGNING_KEY_FILES.publicJwk} not present (optional)`);
  } else {
    try {
      const publicJwk = JSON.parse(inputs.publicJwkJson);
      if (publicJwk.d !== undefined) {
        add('BLOCKED', 'public-jwk', 'the PUBLIC JWK contains the private component `d`');
      } else if (
        importJwk !== null &&
        (publicJwk.x !== importJwk.x || publicJwk.y !== importJwk.y)
      ) {
        add('BLOCKED', 'public-jwk', 'public JWK does not match the import JWK keypair');
      } else if (importJwk !== null && publicJwk.kid !== importJwk.kid) {
        add('BLOCKED', 'public-jwk', 'public JWK kid differs from the import JWK kid');
      } else {
        add('PASS', 'public-jwk', 'public JWK matches the keypair and contains no `d`');
      }
    } catch {
      add('BLOCKED', 'public-jwk', `${SIGNING_KEY_FILES.publicJwk} is not valid JSON`);
    }
  }

  // ---- one keypair across all artifacts --------------------------------------
  if (privateKey !== null && importJwk !== null && typeof importJwk.d === 'string') {
    const derived = privateKey.export({ format: 'jwk' });
    if (derived.x === importJwk.x && derived.y === importJwk.y) {
      add('PASS', 'keypair-consistency', 'private PEM and import JWK are the SAME keypair');
    } else {
      add(
        'BLOCKED',
        'keypair-consistency',
        'private PEM and import JWK are DIFFERENT keypairs — regenerate; never hand ' +
          'Supabase and the API unrelated keys',
      );
    }
  }
  if (privateKey !== null && publicKeyObject !== null) {
    const a = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
    const b = publicKeyObject.export({ type: 'spki', format: 'der' });
    add(
      a.equals(b) ? 'PASS' : 'BLOCKED',
      'keypair-consistency',
      a.equals(b)
        ? 'public PEM matches the private key'
        : 'public PEM does NOT match the private key',
    );
  }

  // ---- kid consistency --------------------------------------------------------
  if (inputs.metadataJson === null) {
    add('BLOCKED', 'kid', `${SIGNING_KEY_FILES.metadata} is missing`);
  } else {
    try {
      const metadata = JSON.parse(inputs.metadataJson);
      if (kid !== null && metadata.kid !== kid) {
        add('BLOCKED', 'kid', 'metadata kid differs from the import JWK kid');
      } else {
        add('PASS', 'kid', 'kid is consistent across import JWK and metadata');
      }
      const text = inputs.metadataJson;
      if (
        text.includes('PRIVATE KEY') ||
        (importJwk !== null && typeof importJwk.d === 'string' && text.includes(importJwk.d))
      ) {
        add('BLOCKED', 'metadata', 'metadata contains private key material');
      } else {
        add('PASS', 'metadata', 'metadata contains no private material');
      }
      if (
        fingerprint !== null &&
        metadata.publicKeyFingerprint !== undefined &&
        metadata.publicKeyFingerprint !== fingerprint
      ) {
        add('WARNING', 'metadata', 'metadata fingerprint differs from the computed fingerprint');
      }
    } catch {
      add('BLOCKED', 'kid', `${SIGNING_KEY_FILES.metadata} is not valid JSON`);
    }
  }
  if (inputs.expectedKid != null && inputs.expectedKid !== '' && kid !== null) {
    add(
      inputs.expectedKid === kid ? 'PASS' : 'BLOCKED',
      'kid',
      inputs.expectedKid === kid
        ? 'POKENTARA_JWT_KEY_ID matches the artifact kid'
        : 'POKENTARA_JWT_KEY_ID does NOT match the artifact kid — Supabase would look up ' +
            'a different key',
    );
  }

  // ---- sign/verify round-trip ---------------------------------------------------
  if (privateKey !== null) {
    const payload = Buffer.from('pokentara-signing-key-verification');
    const signature = sign('sha256', payload, { key: privateKey, dsaEncoding: 'ieee-p1363' });
    if (publicKeyObject !== null) {
      const ok = verify(
        'sha256',
        payload,
        { key: publicKeyObject, dsaEncoding: 'ieee-p1363' },
        signature,
      );
      add(
        ok ? 'PASS' : 'BLOCKED',
        'round-trip',
        ok
          ? 'signature made with the private PEM verifies with the public PEM'
          : 'signature does NOT verify with the public PEM',
      );
    }
    if (importJwk !== null && typeof importJwk.x === 'string') {
      try {
        const fromJwk = createPublicKey({
          key: { kty: 'EC', crv: 'P-256', x: importJwk.x, y: importJwk.y },
          format: 'jwk',
        });
        const ok = verify(
          'sha256',
          payload,
          { key: fromJwk, dsaEncoding: 'ieee-p1363' },
          signature,
        );
        add(
          ok ? 'PASS' : 'BLOCKED',
          'round-trip',
          ok
            ? 'signature verifies with the public values inside the import JWK ' +
                '(what Supabase will expose via JWKS)'
            : 'signature does NOT verify with the import JWK public values',
        );
      } catch {
        add('BLOCKED', 'round-trip', 'import JWK public values are not a usable P-256 key');
      }
    }
  }

  const summary = checks.some((c) => c.status === 'BLOCKED')
    ? 'BLOCKED'
    : checks.some((c) => c.status === 'WARNING')
      ? 'WARNING'
      : 'PASS';
  return { checks, summary, kid, fingerprint };
}

/**
 * Render a verification report. Output is limited to statuses, check names,
 * details, the kid, the public fingerprint and safe filenames; a final
 * guard throws if any supplied secret value would appear.
 * @param {ReturnType<typeof verifySigningKeyArtifacts>} report
 * @param {{ privatePem?: string | null, importJwkJson?: string | null }} secrets
 */
export function renderSigningKeyReport(report, secrets = {}) {
  const lines = ['Pokentara signing-key verification (local, read-only)', ''];
  for (const check of report.checks) {
    lines.push(`  [${check.status.padEnd(7)}] ${check.name}: ${check.detail}`);
  }
  lines.push('');
  lines.push(`  kid                : ${report.kid ?? '(unknown)'}`);
  lines.push(`  public fingerprint : ${report.fingerprint ?? '(unknown)'}`);
  lines.push(`  expected files     : ${Object.values(SIGNING_KEY_FILES).join(', ')}`);
  lines.push('');
  lines.push(`Overall: ${report.summary}`);
  const text = lines.join('\n');

  const forbidden = [];
  if (secrets.privatePem) forbidden.push(secrets.privatePem.trim());
  if (secrets.importJwkJson) {
    try {
      const d = JSON.parse(secrets.importJwkJson).d;
      if (typeof d === 'string' && d.length > 3) forbidden.push(d);
    } catch {
      // unparseable JSON cannot leak a d value
    }
  }
  for (const value of forbidden) {
    if (value && text.includes(value)) {
      throw new Error('signing-key report rendering leaked private material');
    }
  }
  if (text.includes('BEGIN PRIVATE KEY') || text.includes('"d"')) {
    throw new Error('signing-key report rendering leaked private material');
  }
  return text;
}
