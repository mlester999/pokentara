import { describe, expect, it } from 'vitest';
import { isPlausibleSolanaAddress, truncateAddress } from '../../lib/solana';

describe('isPlausibleSolanaAddress', () => {
  it('accepts well-formed base58 keys', () => {
    expect(isPlausibleSolanaAddress('So11111111111111111111111111111111111111112')).toBe(true);
    expect(isPlausibleSolanaAddress('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).toBe(true);
  });

  it('rejects empty, placeholder and malformed values', () => {
    expect(isPlausibleSolanaAddress(undefined)).toBe(false);
    expect(isPlausibleSolanaAddress(null)).toBe(false);
    expect(isPlausibleSolanaAddress('')).toBe(false);
    expect(isPlausibleSolanaAddress('coming soon')).toBe(false);
    expect(isPlausibleSolanaAddress('0x1234567890abcdef')).toBe(false); // EVM-style
    expect(isPlausibleSolanaAddress('short')).toBe(false);
    expect(isPlausibleSolanaAddress('O0Il'.repeat(10))).toBe(false); // excluded chars
    expect(isPlausibleSolanaAddress('a'.repeat(45))).toBe(false); // too long
  });
});

describe('truncateAddress', () => {
  it('truncates long addresses with an ellipsis', () => {
    expect(truncateAddress('So11111111111111111111111111111111111111112')).toBe('So11…1112');
    expect(truncateAddress('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 6)).toBe(
      'EPjFWd…yTDt1v',
    );
  });

  it('returns short values unchanged', () => {
    expect(truncateAddress('abcdefgh')).toBe('abcdefgh');
  });
});
