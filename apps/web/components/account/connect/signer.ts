/**
 * Wallet signer boundary for authentication. Exactly like the landing
 * page's WalletBoundary, nothing outside the two implementations may
 * import wallet-framework code:
 *
 *  - ReownConnect (hosted + fake-with-real-wallet) drives Reown AppKit.
 *  - FakeConnect (fake mode only) signs with the deterministic dev
 *    fixtures served by the fake API harness — the SERVER still performs
 *    real ed25519 verification.
 *
 * Signing happens once per login to answer the server challenge; the
 * signature is never stored, reused or persisted anywhere client-side.
 */

export type SignerStatus = 'disconnected' | 'connecting' | 'connected';

export interface WalletSigner {
  status: SignerStatus;
  /** Base58 public address while connected, otherwise null. */
  address: string | null;
  /** Non-sensitive, human-readable error from the last operation, if any. */
  error: string | null;
  connect: () => void;
  disconnect: () => Promise<void> | void;
  /**
   * Sign the challenge message; resolves to a base64 signature. Rejects
   * with { code: 'signature-rejected' } when the user declines.
   */
  signMessage: (message: string) => Promise<string>;
}

export class SignatureRejectedError extends Error {
  readonly code = 'signature-rejected';
  constructor() {
    super('The signature request was declined.');
  }
}
