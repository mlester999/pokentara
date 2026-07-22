/**
 * DEVELOPMENT/TEST FIXTURES ONLY — deterministic Solana keypairs for the
 * fake authentication harness and the automated test suites. The seeds are
 * fixed, publicly known constants: they exist so tests can produce REAL
 * ed25519 signatures that the REAL verification code checks — nothing in
 * the verification path is stubbed. Never fund or reuse these keys.
 *
 * The marker string "pokentara-fake-wallet" is scanned for by
 * scripts/check-prod-bundles.mjs to prove no production artifact contains
 * these fixtures.
 */
import { ed25519 } from '@noble/curves/ed25519.js';
import { base58Encode } from '@pokentara/account-core';

export interface FakeWallet {
  label: 'onboarded' | 'buddy' | 'fresh' | 'third';
  /** 32-byte ed25519 seed, hex. Public, deterministic, dev-only. */
  seedHex: string;
  /** Base58 Solana address derived from the seed. */
  address: string;
}

function seedFrom(tag: string): string {
  // 32 deterministic bytes derived from a readable dev-only tag.
  const bytes = new Uint8Array(32);
  const label = `pokentara-fake-wallet:${tag}`;
  for (let i = 0; i < 32; i++) {
    bytes[i] = (label.charCodeAt(i % label.length) * 31 + i * 7) % 256;
  }
  return Buffer.from(bytes).toString('hex');
}

function walletFrom(label: FakeWallet['label']): FakeWallet {
  const seedHex = seedFrom(label);
  const publicKey = ed25519.getPublicKey(Uint8Array.from(Buffer.from(seedHex, 'hex')));
  return { label, seedHex, address: base58Encode(publicKey) };
}

/**
 * The documented fake wallets:
 *  - onboarded → fully onboarded account (username Marky, code Q29SZ4S)
 *  - buddy     → second fully onboarded account (username Scout) so
 *                multi-client multiplayer tests have two real players
 *  - fresh     → account exists after first sign-in, no character yet
 *  - third     → never pre-registered; exercises first-login creation
 */
export const FAKE_WALLETS: readonly FakeWallet[] = [
  walletFrom('onboarded'),
  walletFrom('buddy'),
  walletFrom('fresh'),
  walletFrom('third'),
];

export function fakeWallet(label: FakeWallet['label']): FakeWallet {
  const wallet = FAKE_WALLETS.find((entry) => entry.label === label);
  if (!wallet) throw new Error(`unknown fake wallet: ${label}`);
  return wallet;
}

/** Sign a challenge message with a fake wallet (base64 signature). */
export function signWithFakeWallet(label: FakeWallet['label'], message: string): string {
  const wallet = fakeWallet(label);
  const signature = ed25519.sign(
    new TextEncoder().encode(message),
    Uint8Array.from(Buffer.from(wallet.seedHex, 'hex')),
  );
  return Buffer.from(signature).toString('base64');
}
