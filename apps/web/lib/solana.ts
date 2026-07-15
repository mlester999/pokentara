/**
 * Minimal Solana address helpers for public display purposes only.
 * No keys, no signing, no RPC — pure string validation and formatting.
 */

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Plausibility check for a Solana public key: base58 alphabet (no 0, O, I,
 * l) and the length range that 32-byte keys encode to. This intentionally
 * does not prove the key exists on chain — it only prevents displaying
 * garbage or placeholder text as if it were an address.
 */
export function isPlausibleSolanaAddress(value: string | undefined | null): value is string {
  if (!value) return false;
  return BASE58_RE.test(value);
}

/** `7xKXtg2C…osgAsU` style truncation for compact address display. */
export function truncateAddress(address: string, visible = 4): string {
  if (address.length <= visible * 2 + 1) return address;
  return `${address.slice(0, visible)}…${address.slice(-visible)}`;
}
