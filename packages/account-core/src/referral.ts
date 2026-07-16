/**
 * Referral-code rules: the server-generated default code, custom-code
 * validation, and first-touch attribution behavior. Codes are stored and
 * compared in their normalized uppercase form; the uppercase form is also
 * the public display form.
 */

/**
 * Default-code alphabet without ambiguous glyphs (no I, O, 0, 1).
 * 32 characters — a byte masked to 5 bits maps uniformly, so generation
 * from crypto bytes has no modulo bias.
 */
export const REFERRAL_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const GENERATED_REFERRAL_CODE_LENGTH = 7;

export const CUSTOM_REFERRAL_MIN_LENGTH = 3;
export const CUSTOM_REFERRAL_MAX_LENGTH = 12;

/** Reserved referral codes, compared against the normalized form. */
export const RESERVED_REFERRAL_CODES: readonly string[] = [
  'ADMIN',
  'ADMINISTRATOR',
  'MOD',
  'MODERATOR',
  'STAFF',
  'SUPPORT',
  'SYSTEM',
  'OFFICIAL',
  'POKENTARA',
  'KENS',
  'GOLD',
  'NULL',
  'UNDEFINED',
  'LOGIN',
  'SIGNUP',
  'REGISTER',
  'AUTH',
  'API',
  'OWNER',
  'DEVELOPER',
  'SECURITY',
];

/**
 * Development placeholder for the offensive-term filter. The hook exists so
 * a real moderation list can drop in later without changing call sites;
 * matching is substring-based on the normalized code.
 */
const DEFAULT_BLOCKED_TERMS: readonly string[] = ['FUCK', 'SHIT', 'CUNT', 'NAZI', 'RAPE'];

export function isBlockedReferralTerm(
  normalizedCode: string,
  extraTerms: readonly string[] = [],
): boolean {
  const terms = [...DEFAULT_BLOCKED_TERMS, ...extraTerms.map((t) => t.toUpperCase())];
  return terms.some((term) => normalizedCode.includes(term));
}

/** Uppercase normalization used for storage, uniqueness and display. */
export function normalizeReferralCode(raw: string): string {
  return raw.toUpperCase();
}

/** Byte source abstraction so tests can inject deterministic randomness. */
export type RandomBytes = (length: number) => Uint8Array;

const cryptoRandomBytes: RandomBytes = (length) => {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
};

/**
 * Generate a random default referral code. Cryptographically random by
 * default; each byte is masked to 5 bits which indexes the 32-character
 * alphabet uniformly (no bias, no predictable sequence).
 */
export function generateReferralCode(randomBytes: RandomBytes = cryptoRandomBytes): string {
  const bytes = randomBytes(GENERATED_REFERRAL_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < GENERATED_REFERRAL_CODE_LENGTH; i++) {
    code += REFERRAL_CODE_ALPHABET[(bytes[i] ?? 0) & 31];
  }
  return code;
}

export type ReferralCodeError = 'too-short' | 'too-long' | 'invalid-characters' | 'reserved';

export interface ReferralCodeValidation {
  ok: boolean;
  errors: ReferralCodeError[];
}

const CUSTOM_CODE_CHARSET = /^[A-Za-z0-9]+$/;

/** Validate a custom referral code (checked before normalization is stored). */
export function validateCustomReferralCode(raw: string): ReferralCodeValidation {
  const errors: ReferralCodeError[] = [];
  if (raw.length < CUSTOM_REFERRAL_MIN_LENGTH) errors.push('too-short');
  if (raw.length > CUSTOM_REFERRAL_MAX_LENGTH) errors.push('too-long');
  if (raw.length > 0 && !CUSTOM_CODE_CHARSET.test(raw)) errors.push('invalid-characters');
  if (RESERVED_REFERRAL_CODES.includes(normalizeReferralCode(raw))) errors.push('reserved');
  return { ok: errors.length === 0, errors };
}

/**
 * A generated default code is also subject to the shared charset rules —
 * used by tests and the availability path to treat both kinds uniformly.
 */
export function isWellFormedReferralCode(raw: string): boolean {
  return (
    raw.length >= CUSTOM_REFERRAL_MIN_LENGTH &&
    raw.length <= CUSTOM_REFERRAL_MAX_LENGTH &&
    CUSTOM_CODE_CHARSET.test(raw)
  );
}

/** Public referral URL format: the landing page with ?ref=CODE. */
export function buildReferralUrl(webOrigin: string, code: string): string {
  return `${webOrigin.replace(/\/$/, '')}/?ref=${normalizeReferralCode(code)}`;
}

/** Attribution window for the landing referral cookie. */
export const REFERRAL_ATTRIBUTION_DAYS = 30;
export const REFERRAL_ATTRIBUTION_MAX_AGE_SECONDS = REFERRAL_ATTRIBUTION_DAYS * 24 * 60 * 60;

/**
 * First-touch attribution: an existing valid attribution is never
 * overwritten by a later code. Returns the attribution that must be kept.
 */
export function resolveFirstTouch<T>(existing: T | null, incoming: T): T {
  return existing ?? incoming;
}

/** Phase 2 referral statuses. No qualification/reward engine exists yet. */
export const REFERRAL_EVENT_STATUSES = ['captured', 'registered', 'rejected'] as const;
export type ReferralEventStatus = (typeof REFERRAL_EVENT_STATUSES)[number];
