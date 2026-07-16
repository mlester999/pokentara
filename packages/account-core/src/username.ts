/**
 * Username rules shared by client validation, the API gateway and (mirrored
 * as SQL constraints) the database. Display casing is preserved; uniqueness
 * is decided on the lowercase normalized form.
 */

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 16;

/** Reserved and misleading names, compared against the normalized form. */
export const RESERVED_USERNAMES: readonly string[] = [
  'admin',
  'administrator',
  'mod',
  'moderator',
  'staff',
  'support',
  'system',
  'official',
  'pokentara',
  'kens',
  'gold',
  'null',
  'undefined',
  'everyone',
  'here',
  'developer',
  'owner',
  'security',
];

/** Lowercase normalization used for every uniqueness comparison. */
export function normalizeUsername(raw: string): string {
  return raw.toLowerCase();
}

export type UsernameError =
  | 'too-short'
  | 'too-long'
  | 'invalid-characters'
  | 'leading-underscore'
  | 'trailing-underscore'
  | 'repeated-separator'
  | 'reserved';

export interface UsernameValidation {
  ok: boolean;
  errors: UsernameError[];
}

const USERNAME_CHARSET = /^[A-Za-z0-9_]+$/;

/**
 * Validate a display username. Returns every failed rule so forms can show
 * complete feedback instead of one error at a time.
 */
export function validateUsername(raw: string): UsernameValidation {
  const errors: UsernameError[] = [];
  if (raw.length < USERNAME_MIN_LENGTH) errors.push('too-short');
  if (raw.length > USERNAME_MAX_LENGTH) errors.push('too-long');
  if (raw.length > 0 && !USERNAME_CHARSET.test(raw)) errors.push('invalid-characters');
  if (raw.startsWith('_')) errors.push('leading-underscore');
  if (raw.endsWith('_')) errors.push('trailing-underscore');
  if (raw.includes('__')) errors.push('repeated-separator');
  if (RESERVED_USERNAMES.includes(normalizeUsername(raw))) errors.push('reserved');
  return { ok: errors.length === 0, errors };
}
