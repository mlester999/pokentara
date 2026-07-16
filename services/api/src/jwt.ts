/**
 * Short-lived ES256 account JWTs, minted SERVER-SIDE ONLY and used
 * exclusively to talk to Supabase PostgREST under Row Level Security
 * (sub = player_accounts.id, role = authenticated → auth.uid() is the
 * internal account id). These tokens never reach a browser: the player's
 * cookie carries an opaque session token instead.
 *
 * Signing is asymmetric (ECDSA P-256 / SHA-256): Pokentara owns the
 * private key (POKENTARA_JWT_PRIVATE_KEY, validated at startup). The same
 * keypair is imported into the Supabase project's JWT Signing Keys (the
 * import artifact is the private JWK, per Supabase's supported workflow);
 * Supabase exposes only the public portion via JWKS and verifies with it.
 * The JWT header carries the configured stable key id (kid) so key
 * rotation is a configuration change, never a schema change.
 *
 * Verification here (used by tests and by nothing user-facing) is strict:
 * exactly one accepted algorithm — the token's header can never select a
 * weaker one (no `alg: none`, no HMAC confusion) — plus kid, issuer,
 * audience and expiry checks.
 */
import {
  createPrivateKey,
  createPublicKey,
  sign as signBytes,
  verify as verifyBytes,
  type KeyObject,
} from 'node:crypto';

export const ACCOUNT_JWT_TTL_SECONDS = 300;
/** The only signing algorithm this service mints or accepts. */
export const ACCOUNT_JWT_ALGORITHM = 'ES256';
/** P-256 in node:crypto naming. */
const REQUIRED_CURVE = 'prime256v1';

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export interface AccountJwtSigner {
  /** Validated EC P-256 PRIVATE key (see parseAccountSigningKey). */
  privateKey: KeyObject;
  /** Stable key identifier placed in every JWT header (kid). */
  keyId: string;
  issuer: string;
  audience: string;
}

export type SigningKeyProblem =
  | 'malformed' // not a parseable PEM/base64-PEM private key
  | 'not-private' // a public key was supplied where a private key is required
  | 'wrong-type' // parseable but not an elliptic-curve key
  | 'wrong-curve'; // EC but not P-256 (ES256 requires prime256v1)

export type SigningKeyResult =
  { ok: true; privateKey: KeyObject } | { ok: false; problem: SigningKeyProblem };

/**
 * Parse and validate the configured private signing key. Accepts a
 * PKCS#8 PEM (with real or `\n`-escaped newlines) or a base64-encoded
 * PEM (the documented single-line env format). Never throws with the raw
 * value attached and never logs key material — callers report only the
 * problem code and the variable NAME.
 */
export function parseAccountSigningKey(raw: string): SigningKeyResult {
  let pem = raw.trim();
  if (!pem.startsWith('-----BEGIN')) {
    // Documented env format: base64 of the full PEM.
    const decoded = Buffer.from(pem, 'base64').toString('utf8');
    if (!decoded.trimStart().startsWith('-----BEGIN')) return { ok: false, problem: 'malformed' };
    pem = decoded.trim();
  }
  pem = pem.replace(/\\n/g, '\n');

  if (pem.includes('PUBLIC KEY-----')) return { ok: false, problem: 'not-private' };

  let key: KeyObject;
  try {
    key = createPrivateKey({ key: pem, format: 'pem' });
  } catch {
    return { ok: false, problem: 'malformed' };
  }
  if (key.type !== 'private') return { ok: false, problem: 'not-private' };
  if (key.asymmetricKeyType !== 'ec') return { ok: false, problem: 'wrong-type' };
  if (key.asymmetricKeyDetails?.namedCurve !== REQUIRED_CURVE) {
    return { ok: false, problem: 'wrong-curve' };
  }
  return { ok: true, privateKey: key };
}

/** Derive the public verification key (safe to export/import to Supabase). */
export function publicKeyFor(privateKey: KeyObject): KeyObject {
  return createPublicKey(privateKey);
}

export interface AccountJwtClaims {
  sub: string;
  role: 'authenticated';
  aud: string;
  iss: string;
  iat: number;
  exp: number;
}

export function mintAccountJwt(
  accountId: string,
  signer: AccountJwtSigner,
  nowMs: number = Date.now(),
  ttlSeconds: number = ACCOUNT_JWT_TTL_SECONDS,
): string {
  const iat = Math.floor(nowMs / 1000);
  const claims: AccountJwtClaims = {
    sub: accountId,
    role: 'authenticated',
    aud: signer.audience,
    iss: signer.issuer,
    iat,
    exp: iat + ttlSeconds,
  };
  const header = b64url(
    JSON.stringify({ alg: ACCOUNT_JWT_ALGORITHM, typ: 'JWT', kid: signer.keyId }),
  );
  const payload = b64url(JSON.stringify(claims));
  // ES256 JWS signatures are the raw 64-byte R||S form, not DER.
  const signature = signBytes('sha256', Buffer.from(`${header}.${payload}`), {
    key: signer.privateKey,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return `${header}.${payload}.${signature}`;
}

export interface AccountJwtExpectations {
  keyId: string;
  issuer: string;
  audience: string;
}

/**
 * Verify + decode a token this service minted (used by tests). PUBLIC-key
 * verification only. The accepted algorithm is fixed to ES256 — a token
 * header cannot downgrade it — and kid, issuer, audience, role and expiry
 * must all match expectations.
 */
export function verifyAccountJwt(
  token: string,
  publicKey: KeyObject,
  expected: AccountJwtExpectations,
  nowMs: number = Date.now(),
): AccountJwtClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts as [string, string, string];

  try {
    const parsedHeader = JSON.parse(Buffer.from(header, 'base64url').toString()) as {
      alg?: unknown;
      kid?: unknown;
    };
    if (parsedHeader.alg !== ACCOUNT_JWT_ALGORITHM) return null; // no none/HS256/downgrade
    if (parsedHeader.kid !== expected.keyId) return null;

    const valid = verifyBytes(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url'),
    );
    if (!valid) return null;

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as AccountJwtClaims;
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= nowMs) return null;
    if (claims.iss !== expected.issuer) return null;
    if (claims.aud !== expected.audience) return null;
    if (claims.role !== 'authenticated') return null;
    return claims;
  } catch {
    return null;
  }
}
