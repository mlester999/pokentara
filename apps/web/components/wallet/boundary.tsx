'use client';

/**
 * Framework-agnostic wallet boundary.
 *
 * The interface below is everything the landing page may know about a
 * wallet: connection status, a public address and connect/disconnect
 * commands. The Reown AppKit adapter implements it in ReownWallet.tsx;
 * automated tests implement it with a plain mock. Nothing outside this
 * boundary may import wallet-framework code, which also keeps the Phase 1
 * security limits (no signing, no balances, no transactions) structural.
 */
import { createContext, useContext } from 'react';

export type WalletStatus = 'disconnected' | 'connecting' | 'connected';

export interface WalletBoundary {
  status: WalletStatus;
  /** Base58 public address while connected, otherwise null. */
  address: string | null;
  /** Non-sensitive, human-readable error from the last operation, if any. */
  error: string | null;
  /** Open the wallet-selection interface. */
  connect: () => void;
  disconnect: () => void;
}

const WalletContext = createContext<WalletBoundary | null>(null);

export const WalletBoundaryProvider = WalletContext.Provider;

export function useWalletBoundary(): WalletBoundary | null {
  return useContext(WalletContext);
}
