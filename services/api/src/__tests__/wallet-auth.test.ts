/** Unit tests for the cryptographic boundary: signature verification and
 * the server-minted RLS JWT. Real keys, real signatures — nothing stubbed. */
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ed25519 } from '@noble/curves/ed25519.js';
import { base58Encode, buildChallengeMessage } from '@pokentara/account-core';
import {
  ACCOUNT_JWT_TTL_SECONDS,
  mintAccountJwt,
  parseAccountSigningKey,
  publicKeyFor,
  verifyAccountJwt,
  type AccountJwtSigner,
} from '../jwt';
import { decodeSignature, verifyWalletSignature } from '../wallet-verify';
import { fakeWallet, signWithFakeWallet } from '../testing/fake-wallets';
import {
  TEST_JWT_KEY_ID,
  TEST_JWT_PRIVATE_KEY_BASE64,
  TEST_JWT_PRIVATE_KEY_PEM,
  TEST_JWT_PUBLIC_KEY_PEM,
} from '../testing/test-signing-key';

const MESSAGE = buildChallengeMessage({
  domain: 'pokentara.example',
  uri: 'https://pokentara.example',
  address: fakeWallet('third').address,
  network: 'devnet',
  nonce: 'UNIT-TEST-NONCE',
  issuedAt: '2026-07-16T10:00:00.000Z',
  expiresAt: '2026-07-16T10:05:00.000Z',
});

describe('verifyWalletSignature', () => {
  it('accepts a real signature from the owning wallet', () => {
    const signature = decodeSignature(signWithFakeWallet('third', MESSAGE))!;
    expect(verifyWalletSignature(MESSAGE, signature, fakeWallet('third').address)).toBe(true);
  });

  it('rejects the right signature under the wrong wallet', () => {
    const signature = decodeSignature(signWithFakeWallet('third', MESSAGE))!;
    expect(verifyWalletSignature(MESSAGE, signature, fakeWallet('fresh').address)).toBe(false);
  });

  it('rejects a modified message', () => {
    const signature = decodeSignature(signWithFakeWallet('third', MESSAGE))!;
    expect(verifyWalletSignature(`${MESSAGE} `, signature, fakeWallet('third').address)).toBe(
      false,
    );
  });

  it('rejects malformed addresses and signatures without throwing', () => {
    const signature = decodeSignature(signWithFakeWallet('third', MESSAGE))!;
    expect(verifyWalletSignature(MESSAGE, signature, 'not-an-address')).toBe(false);
    expect(verifyWalletSignature(MESSAGE, new Uint8Array(63), fakeWallet('third').address)).toBe(
      false,
    );
    expect(verifyWalletSignature(MESSAGE, new Uint8Array(64), fakeWallet('third').address)).toBe(
      false,
    );
  });

  it('round-trips signatures through base64 decoding with strict validation', () => {
    const raw = signWithFakeWallet('third', MESSAGE);
    expect(decodeSignature(raw)).toHaveLength(64);
    expect(decodeSignature('definitely-not-base64!!!'.repeat(4))).toBeNull();
    expect(decodeSignature('AAAA')).toBeNull(); // too short
    expect(decodeSignature(42)).toBeNull();
    expect(decodeSignature(Buffer.alloc(80).toString('base64'))).toBeNull(); // wrong byte count
  });

  it('verifies against a brand-new random keypair (not just fixtures)', () => {
    const secret = ed25519.utils.randomSecretKey();
    const address = base58Encode(ed25519.getPublicKey(secret));
    const signature = ed25519.sign(new TextEncoder().encode(MESSAGE), secret);
    expect(verifyWalletSignature(MESSAGE, signature, address)).toBe(true);
    expect(verifyWalletSignature(MESSAGE, signature, fakeWallet('third').address)).toBe(false);
  });
});

describe('account signing key parsing', () => {
  it('accepts the PKCS#8 PEM form and the base64-PEM env form', () => {
    for (const raw of [TEST_JWT_PRIVATE_KEY_PEM, TEST_JWT_PRIVATE_KEY_BASE64]) {
      const parsed = parseAccountSigningKey(raw);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.privateKey.asymmetricKeyType).toBe('ec');
        expect(parsed.privateKey.asymmetricKeyDetails?.namedCurve).toBe('prime256v1');
      }
    }
  });

  it('accepts \\n-escaped PEM newlines (single-line env storage)', () => {
    const escaped = TEST_JWT_PRIVATE_KEY_PEM.replace(/\n/g, '\\n');
    expect(parseAccountSigningKey(escaped).ok).toBe(true);
  });

  it('rejects malformed values without throwing', () => {
    for (const raw of ['', 'garbage', Buffer.from('still garbage').toString('base64')]) {
      const parsed = parseAccountSigningKey(raw);
      expect(parsed).toEqual({ ok: false, problem: 'malformed' });
    }
  });

  it('rejects a public key where a private key is required', () => {
    const parsed = parseAccountSigningKey(TEST_JWT_PUBLIC_KEY_PEM);
    expect(parsed).toEqual({ ok: false, problem: 'not-private' });
  });

  it('rejects non-EC and wrong-curve keys (ES256 requires P-256)', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    }) as string;
    expect(parseAccountSigningKey(rsa)).toEqual({ ok: false, problem: 'wrong-type' });

    const p384 = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    }) as string;
    expect(parseAccountSigningKey(p384)).toEqual({ ok: false, problem: 'wrong-curve' });
  });
});

describe('account JWT (ES256)', () => {
  const ACCOUNT = '00000000-0000-4000-a000-000000000042';
  const parsed = parseAccountSigningKey(TEST_JWT_PRIVATE_KEY_PEM);
  if (!parsed.ok) throw new Error('test signing key fixture failed to parse');
  const signer: AccountJwtSigner = {
    privateKey: parsed.privateKey,
    keyId: TEST_JWT_KEY_ID,
    issuer: 'pokentara-api',
    audience: 'authenticated',
  };
  const publicKey = publicKeyFor(signer.privateKey);
  const expected = { keyId: signer.keyId, issuer: signer.issuer, audience: signer.audience };

  it('mints a public-key-verifiable ES256 token with kid, sub, role, iss and aud', () => {
    const token = mintAccountJwt(ACCOUNT, signer);
    const header = JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString()) as Record<
      string,
      unknown
    >;
    expect(header).toEqual({ alg: 'ES256', typ: 'JWT', kid: TEST_JWT_KEY_ID });

    const claims = verifyAccountJwt(token, publicKey, expected);
    expect(claims).toMatchObject({
      sub: ACCOUNT,
      role: 'authenticated',
      iss: 'pokentara-api',
      aud: 'authenticated',
    });
    expect(claims!.exp - claims!.iat).toBe(ACCOUNT_JWT_TTL_SECONDS);
  });

  it('rejects tampered payloads, wrong public keys and expired tokens', () => {
    const token = mintAccountJwt(ACCOUNT, signer);

    const [header, payload, signature] = token.split('.') as [string, string, string];
    const tampered = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub: string };
    tampered.sub = '00000000-0000-4000-a000-000000000999';
    const forged = `${header}.${Buffer.from(JSON.stringify(tampered)).toString(
      'base64url',
    )}.${signature}`;
    expect(verifyAccountJwt(forged, publicKey, expected)).toBeNull();

    const otherPublic = publicKeyFor(
      generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey,
    );
    expect(verifyAccountJwt(token, otherPublic, expected)).toBeNull();

    const expired = mintAccountJwt(ACCOUNT, signer, Date.now() - 10 * 60 * 1000);
    expect(verifyAccountJwt(expired, publicKey, expected)).toBeNull();
  });

  it('rejects wrong kid, wrong issuer and wrong audience expectations', () => {
    const token = mintAccountJwt(ACCOUNT, signer);
    expect(verifyAccountJwt(token, publicKey, { ...expected, keyId: 'rotated-away' })).toBeNull();
    expect(verifyAccountJwt(token, publicKey, { ...expected, issuer: 'someone-else' })).toBeNull();
    expect(verifyAccountJwt(token, publicKey, { ...expected, audience: 'anon' })).toBeNull();
  });

  it('never accepts alg downgrades: none and HMAC-signed tokens are rejected', () => {
    const token = mintAccountJwt(ACCOUNT, signer);
    const payload = token.split('.')[1]!;

    const noneHeader = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT', kid: TEST_JWT_KEY_ID }),
    ).toString('base64url');
    expect(verifyAccountJwt(`${noneHeader}.${payload}.`, publicKey, expected)).toBeNull();

    // Algorithm-confusion attempt: HS256 "signed" with public material as
    // the HMAC key must never verify against an asymmetric expectation.
    const hsHeader = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: TEST_JWT_KEY_ID }),
    ).toString('base64url');
    const hmac = createHmac('sha256', publicKey.export({ type: 'spki', format: 'pem' }) as string)
      .update(`${hsHeader}.${payload}`)
      .digest('base64url');
    expect(verifyAccountJwt(`${hsHeader}.${payload}.${hmac}`, publicKey, expected)).toBeNull();
  });

  it('keeps the TTL short (the browser never sees these anyway)', () => {
    expect(ACCOUNT_JWT_TTL_SECONDS).toBeLessThanOrEqual(600);
  });
});
