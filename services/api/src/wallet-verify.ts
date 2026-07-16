/**
 * Solana wallet-signature verification — the ONLY place a signature is
 * checked, and it runs exclusively on the trusted API server. A Solana
 * address is the base58 encoding of a 32-byte ed25519 public key; wallets
 * sign the raw UTF-8 bytes of the challenge message.
 *
 * Nothing here trusts the client: the message comes from the server's own
 * stored challenge, the public key is decoded from the validated address,
 * and @noble/curves performs the cryptographic verification.
 */
import { ed25519 } from '@noble/curves/ed25519.js';
import { base58Decode, isValidSolanaAddress } from '@pokentara/account-core';

export const SIGNATURE_BYTES = 64;

/** Decode a base64 signature into exactly 64 bytes; null when malformed. */
export function decodeSignature(raw: unknown): Uint8Array | null {
  if (typeof raw !== 'string' || raw.length < 80 || raw.length > 120) return null;
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length !== SIGNATURE_BYTES) return null;
  // Round-trip guard (padding-insensitive): reject non-base64 noise that
  // Buffer.from silently skips.
  if (bytes.toString('base64').replace(/=+$/, '') !== raw.replace(/=+$/, '')) return null;
  return new Uint8Array(bytes);
}

/**
 * Cryptographically verify that `signature` signs the exact `message`
 * bytes under the wallet's public key. Every failure mode (bad address,
 * malformed signature, wrong key, modified message) returns false.
 */
export function verifyWalletSignature(
  message: string,
  signature: Uint8Array,
  walletAddress: string,
): boolean {
  if (!isValidSolanaAddress(walletAddress)) return false;
  if (signature.length !== SIGNATURE_BYTES) return false;
  const publicKey = base58Decode(walletAddress);
  if (!publicKey || publicKey.length !== 32) return false;
  try {
    return ed25519.verify(signature, new TextEncoder().encode(message), publicKey);
  } catch {
    return false;
  }
}
