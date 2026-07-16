import { describe, expect, it } from 'vitest';
import {
  base58Decode,
  base58Encode,
  buildChallengeMessage,
  CHALLENGE_STATEMENT,
  isChallengeExpired,
  isSolanaNetwork,
  isValidSolanaAddress,
  normalizeSolanaAddress,
  truncateAddress,
} from '../wallet';

// Well-known valid 32-byte base58 values.
const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';
const SYSTEM_PROGRAM = '11111111111111111111111111111111';

describe('base58', () => {
  it('round-trips arbitrary bytes including leading zeros', () => {
    const cases = [
      new Uint8Array([]),
      new Uint8Array([0]),
      new Uint8Array([0, 0, 1, 2, 3]),
      new Uint8Array([255, 254, 0, 128, 7]),
      new Uint8Array(Array.from({ length: 32 }, (_, i) => (i * 37) % 256)),
    ];
    for (const bytes of cases) {
      const decoded = base58Decode(base58Encode(bytes));
      expect(decoded).not.toBeNull();
      expect([...decoded!]).toEqual([...bytes]);
    }
  });

  it('decodes known Solana constants to 32 bytes', () => {
    expect(base58Decode(WRAPPED_SOL_MINT)?.length).toBe(32);
    expect(base58Decode(SYSTEM_PROGRAM)?.length).toBe(32);
  });

  it('rejects characters outside the base58 alphabet', () => {
    expect(base58Decode('0OIl')).toBeNull();
    expect(base58Decode('hello world')).toBeNull();
    expect(base58Decode('abc+def')).toBeNull();
  });
});

describe('solana addresses', () => {
  it('accepts valid 32-byte addresses', () => {
    expect(isValidSolanaAddress(WRAPPED_SOL_MINT)).toBe(true);
    expect(isValidSolanaAddress(SYSTEM_PROGRAM)).toBe(true);
  });

  it('rejects wrong lengths, wrong types and malformed base58', () => {
    expect(isValidSolanaAddress('abc')).toBe(false);
    expect(isValidSolanaAddress(`${WRAPPED_SOL_MINT}AAAAAAAA`)).toBe(false);
    expect(isValidSolanaAddress('O0Il'.repeat(10))).toBe(false);
    expect(isValidSolanaAddress(42)).toBe(false);
    expect(isValidSolanaAddress(null)).toBe(false);
    expect(isValidSolanaAddress('')).toBe(false);
    // 31 and 33 byte payloads encode to plausible-looking strings but fail.
    expect(isValidSolanaAddress(base58Encode(new Uint8Array(31).fill(7)))).toBe(false);
    expect(isValidSolanaAddress(base58Encode(new Uint8Array(33).fill(7)))).toBe(false);
  });

  it('normalization preserves the exact case-sensitive base58 form', () => {
    expect(normalizeSolanaAddress(WRAPPED_SOL_MINT)).toBe(WRAPPED_SOL_MINT);
    // Base58 is case-sensitive: a re-cased string is a DIFFERENT address
    // (when it decodes at all), never a normalization of the original.
    const lowercased = normalizeSolanaAddress(WRAPPED_SOL_MINT.toLowerCase());
    expect(lowercased).not.toBe(WRAPPED_SOL_MINT);
    expect(normalizeSolanaAddress('not-an-address')).toBeNull();
    expect(normalizeSolanaAddress('O0Il'.repeat(9))).toBeNull();
  });

  it('truncates addresses for display and logs', () => {
    expect(truncateAddress(WRAPPED_SOL_MINT)).toBe('So11…1112');
    expect(truncateAddress('short')).toBe('short');
  });

  it('recognizes only the supported networks', () => {
    expect(isSolanaNetwork('mainnet-beta')).toBe(true);
    expect(isSolanaNetwork('devnet')).toBe(true);
    expect(isSolanaNetwork('testnet')).toBe(true);
    expect(isSolanaNetwork('mainnet')).toBe(false);
    expect(isSolanaNetwork('ethereum')).toBe(false);
  });
});

describe('challenge message', () => {
  const fields = {
    domain: 'pokentara.example',
    uri: 'https://pokentara.example',
    address: WRAPPED_SOL_MINT,
    network: 'mainnet-beta' as const,
    nonce: 'NONCE1234567890',
    issuedAt: '2026-07-16T10:00:00.000Z',
    expiresAt: '2026-07-16T10:05:00.000Z',
  };

  it('binds every required field into the signed text', () => {
    const message = buildChallengeMessage(fields);
    expect(message).toContain('pokentara.example wants you to sign in');
    expect(message).toContain(WRAPPED_SOL_MINT);
    expect(message).toContain('URI: https://pokentara.example');
    expect(message).toContain('Chain ID: solana:mainnet-beta');
    expect(message).toContain('Nonce: NONCE1234567890');
    expect(message).toContain('Issued At: 2026-07-16T10:00:00.000Z');
    expect(message).toContain('Expiration Time: 2026-07-16T10:05:00.000Z');
  });

  it('tells the signer no transaction will occur', () => {
    expect(buildChallengeMessage(fields)).toContain(CHALLENGE_STATEMENT);
    expect(CHALLENGE_STATEMENT).toContain('No blockchain transaction will occur');
  });

  it('changes completely when any bound field changes', () => {
    const base = buildChallengeMessage(fields);
    expect(buildChallengeMessage({ ...fields, nonce: 'OTHER' })).not.toBe(base);
    expect(buildChallengeMessage({ ...fields, domain: 'evil.example' })).not.toBe(base);
    expect(buildChallengeMessage({ ...fields, network: 'devnet' })).not.toBe(base);
    expect(buildChallengeMessage({ ...fields, address: SYSTEM_PROGRAM })).not.toBe(base);
  });

  it('expiry math is strict and rejects malformed timestamps', () => {
    const expiry = Date.parse(fields.expiresAt);
    expect(isChallengeExpired(fields.expiresAt, expiry - 1)).toBe(false);
    expect(isChallengeExpired(fields.expiresAt, expiry)).toBe(true);
    expect(isChallengeExpired('not-a-date', 0)).toBe(true);
  });
});
