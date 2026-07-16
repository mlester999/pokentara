import { describe, expect, it } from 'vitest';
import {
  CSRF_HEADER_VALUE,
  isOriginAllowed,
  parseAllowedOrigins,
  validateMutationRequest,
} from '../origins';

describe('parseAllowedOrigins', () => {
  it('parses a comma-separated list of exact origins', () => {
    expect(parseAllowedOrigins('http://localhost:3000, http://localhost:5173')).toEqual([
      'http://localhost:3000',
      'http://localhost:5173',
    ]);
  });

  it('rejects wildcards outright — no wildcard CORS with credentials', () => {
    expect(() => parseAllowedOrigins('*')).toThrow(/Wildcard/);
    expect(() => parseAllowedOrigins('https://*.pokentara.com')).toThrow(/Wildcard/);
  });

  it('rejects non-origin entries (paths, bad schemes, garbage)', () => {
    expect(() => parseAllowedOrigins('https://pokentara.com/app')).toThrow(/bare origins/);
    expect(() => parseAllowedOrigins('ftp://pokentara.com')).toThrow(/http\(s\)/);
    expect(() => parseAllowedOrigins('not a url')).toThrow(/Invalid origin/);
  });

  it('deduplicates and ignores empty entries', () => {
    expect(parseAllowedOrigins('http://localhost:3000,,http://localhost:3000')).toEqual([
      'http://localhost:3000',
    ]);
  });
});

describe('mutation request validation (CSRF)', () => {
  const ALLOW = ['http://localhost:3000'];

  it('requires an allowlisted Origin header and the custom CSRF header', () => {
    expect(validateMutationRequest('http://localhost:3000', CSRF_HEADER_VALUE, ALLOW)).toBe(true);
    expect(validateMutationRequest('http://localhost:3000', undefined, ALLOW)).toBe(false);
    expect(validateMutationRequest(undefined, CSRF_HEADER_VALUE, ALLOW)).toBe(false);
    expect(validateMutationRequest('https://evil.com', CSRF_HEADER_VALUE, ALLOW)).toBe(false);
  });

  it('origin matching is exact', () => {
    expect(isOriginAllowed('http://localhost:3000', ALLOW)).toBe(true);
    expect(isOriginAllowed('http://localhost:3000.evil.com', ALLOW)).toBe(false);
    expect(isOriginAllowed('https://localhost:3000', ALLOW)).toBe(false);
  });
});
