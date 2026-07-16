import { describe, expect, it } from 'vitest';
import {
  REFERRAL_CODE_ALPHABET,
  GENERATED_REFERRAL_CODE_LENGTH,
  REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS,
  RESERVED_REFERRAL_CODES,
  buildReferralUrl,
  generateReferralCode,
  isBlockedReferralTerm,
  isWellFormedReferralCode,
  normalizeReferralCode,
  resolveFirstTouch,
  validateCustomReferralCode,
} from '../referral';

describe('referral alphabet and generation', () => {
  it('excludes ambiguous characters (I, O, 0, 1) and has 32 entries', () => {
    for (const ambiguous of ['I', 'O', '0', '1']) {
      expect(REFERRAL_CODE_ALPHABET).not.toContain(ambiguous);
    }
    expect(REFERRAL_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(REFERRAL_CODE_ALPHABET).size).toBe(32);
  });

  it('generates seven characters strictly from the alphabet', () => {
    const code = generateReferralCode();
    expect(code).toHaveLength(GENERATED_REFERRAL_CODE_LENGTH);
    for (const ch of code) expect(REFERRAL_CODE_ALPHABET).toContain(ch);
  });

  it('maps injected bytes deterministically (masked to 5 bits, no bias)', () => {
    const bytes = new Uint8Array([0, 31, 32, 255, 64, 95, 128]);
    const code = generateReferralCode(() => bytes);
    // 32 & 31 = 0 and 255 & 31 = 31: full byte range folds onto the alphabet.
    expect(code[0]).toBe(REFERRAL_CODE_ALPHABET[0]);
    expect(code[1]).toBe(REFERRAL_CODE_ALPHABET[31]);
    expect(code[2]).toBe(REFERRAL_CODE_ALPHABET[0]);
    expect(code[3]).toBe(REFERRAL_CODE_ALPHABET[31]);
  });

  it('generated codes are themselves well-formed referral codes', () => {
    expect(isWellFormedReferralCode(generateReferralCode())).toBe(true);
  });
});

describe('custom referral codes', () => {
  it('accepts 3–12 character alphanumeric codes', () => {
    expect(validateCustomReferralCode('ABC').ok).toBe(true);
    expect(validateCustomReferralCode('MARKYYESTER').ok).toBe(true);
    expect(validateCustomReferralCode('A1B2C3D4E5F6').ok).toBe(true);
  });

  it('rejects out-of-bounds lengths', () => {
    expect(validateCustomReferralCode('AB').errors).toContain('too-short');
    expect(validateCustomReferralCode('A'.repeat(13)).errors).toContain('too-long');
  });

  it('rejects underscores, spaces and punctuation', () => {
    for (const bad of ['MARK_Y', 'MARK Y', 'MARK-Y', 'MARK.Y', 'MARK!']) {
      expect(validateCustomReferralCode(bad).errors, bad).toContain('invalid-characters');
    }
  });

  it('normalizes to uppercase and rejects reserved codes case-insensitively', () => {
    expect(normalizeReferralCode('markyyester')).toBe('MARKYYESTER');
    for (const reserved of RESERVED_REFERRAL_CODES) {
      expect(validateCustomReferralCode(reserved.toLowerCase()).errors, reserved).toContain(
        'reserved',
      );
    }
  });

  it('offensive-term hook matches substrings and accepts extra terms', () => {
    expect(isBlockedReferralTerm('XFUCKX')).toBe(true);
    expect(isBlockedReferralTerm('MARKY')).toBe(false);
    expect(isBlockedReferralTerm('BADWORD', ['badword'])).toBe(true);
  });
});

describe('referral URL and attribution', () => {
  it('builds the public /?ref=CODE format', () => {
    expect(buildReferralUrl('https://pokentara.com', 'Q29SZ4S')).toBe(
      'https://pokentara.com/?ref=Q29SZ4S',
    );
    expect(buildReferralUrl('https://pokentara.com/', 'markyyester')).toBe(
      'https://pokentara.com/?ref=MARKYYESTER',
    );
  });

  it('attribution cookie window is 30 days', () => {
    expect(REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('first-touch attribution is never overwritten', () => {
    expect(resolveFirstTouch('FIRST', 'SECOND')).toBe('FIRST');
    expect(resolveFirstTouch(null, 'SECOND')).toBe('SECOND');
  });
});
