/**
 * Solana wallet identity primitives shared by the API, the web client and
 * every test: base58 validation, canonical address handling and the
 * SIWS-style authentication challenge message.
 *
 * Pure and dependency-free — cryptographic signature verification lives
 * only on the trusted API server (services/api), never here and never in
 * a browser bundle.
 */

export const SOLANA_CHAIN = 'solana';
export const SOLANA_NETWORKS = ['mainnet-beta', 'devnet', 'testnet'] as const;
export type SolanaNetwork = (typeof SOLANA_NETWORKS)[number];

export function isSolanaNetwork(value: string): value is SolanaNetwork {
  return (SOLANA_NETWORKS as readonly string[]).includes(value);
}

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map([...BASE58_ALPHABET].map((char, index) => [char, index]));

/** Decode a base58 string; null for any invalid character. Pure TS. */
export function base58Decode(value: string): Uint8Array | null {
  // Validate every character first (including the leading '1's).
  for (const char of value) {
    if (!BASE58_MAP.has(char)) return null;
  }
  // Each leading '1' encodes one leading zero byte; the rest is a base-58
  // number accumulated into a little-endian byte array.
  let zeros = 0;
  while (zeros < value.length && value[zeros] === '1') zeros++;
  const bytes: number[] = [];
  for (const char of value.slice(zeros)) {
    let carry = BASE58_MAP.get(char)!;
    for (let i = 0; i < bytes.length; i++) {
      const x = (bytes[i] ?? 0) * 58 + carry;
      bytes[i] = x & 0xff;
      carry = x >> 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  const output = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) output[zeros + i] = bytes[bytes.length - 1 - i] ?? 0;
  return output;
}

export function base58Encode(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (const byte of bytes.slice(zeros)) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      const x = ((digits[i] ?? 0) << 8) + carry;
      digits[i] = x % 58;
      carry = Math.floor(x / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let output = '1'.repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i--) output += BASE58_ALPHABET[digits[i] ?? 0];
  return output;
}

/**
 * A valid Solana wallet address is the base58 encoding of exactly 32 bytes
 * (an ed25519 public key). Base58 is case-sensitive, so the canonical
 * stored form IS the exact validated string — no case folding.
 */
export function isValidSolanaAddress(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 32 || value.length > 44) return false;
  const decoded = base58Decode(value);
  return decoded !== null && decoded.length === 32;
}

/** Canonical stored form of a wallet address; null when invalid. */
export function normalizeSolanaAddress(value: unknown): string | null {
  return isValidSolanaAddress(value) ? value : null;
}

/** `7xKX…gAsU` style truncation for logs and compact display. */
export function truncateAddress(address: string, visible = 4): string {
  if (address.length <= visible * 2 + 1) return address;
  return `${address.slice(0, visible)}…${address.slice(-visible)}`;
}

// ---------------------------------------------------------------------------
// Authentication challenge message (SIWS-conventions).
// ---------------------------------------------------------------------------

/** Challenge lifetime — short enough that a leaked message dies quickly. */
export const CHALLENGE_TTL_SECONDS = 300;

export const CHALLENGE_STATEMENT =
  'Pokentara authentication: this signature only proves you own this wallet. ' +
  'No blockchain transaction will occur, nothing will be transferred, and no ' +
  'spending approval is granted.';

export interface ChallengeFields {
  /** Host that issued the challenge (e.g. pokentara.example). */
  domain: string;
  /** Full origin URI the sign-in request came from. */
  uri: string;
  /** Canonical base58 wallet address the challenge is bound to. */
  address: string;
  network: SolanaNetwork;
  /** Server-generated single-use nonce. */
  nonce: string;
  /** ISO timestamps. */
  issuedAt: string;
  expiresAt: string;
}

/**
 * Build the exact challenge message the wallet signs. The server stores
 * this string and verifies the signature against THESE bytes — a client
 * can never substitute its own message.
 */
export function buildChallengeMessage(fields: ChallengeFields): string {
  return [
    `${fields.domain} wants you to sign in with your Solana account:`,
    fields.address,
    '',
    CHALLENGE_STATEMENT,
    '',
    `URI: ${fields.uri}`,
    'Version: 1',
    `Chain ID: ${SOLANA_CHAIN}:${fields.network}`,
    `Nonce: ${fields.nonce}`,
    `Issued At: ${fields.issuedAt}`,
    `Expiration Time: ${fields.expiresAt}`,
  ].join('\n');
}

/** True when `nowMs` falls outside the challenge validity window. */
export function isChallengeExpired(expiresAt: string, nowMs: number): boolean {
  const expiry = Date.parse(expiresAt);
  return Number.isNaN(expiry) || nowMs >= expiry;
}
