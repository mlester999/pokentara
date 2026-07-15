'use client';

/**
 * Reown AppKit (Solana) implementation of the WalletBoundary.
 *
 * Phase 1 scope: connect, disconnect, show/copy the public address, restore
 * the provider's own persisted session after refresh. Nothing else — no
 * message signing, no balance reads, no transactions, no token gating.
 * AppKit's own modal handles wallet discovery, missing-extension guidance
 * and connection rejection UX; unexpected provider errors surface as a
 * short non-sensitive message through the boundary.
 */
import { useMemo, useState } from 'react';
import { createAppKit, useAppKit, useAppKitAccount, useDisconnect } from '@reown/appkit/react';
import { solana, solanaDevnet, solanaTestnet } from '@reown/appkit/networks';
import { SolanaAdapter } from '@reown/appkit-adapter-solana/react';
import { gameBrand } from '@pokentara/config';
import type { SolanaNetwork } from '../../lib/env';
import type { WalletBoundary, WalletStatus } from './boundary';
import { WalletBoundaryProvider } from './boundary';
import { WalletControl } from './WalletControl';

const NETWORKS = {
  'mainnet-beta': solana,
  devnet: solanaDevnet,
  testnet: solanaTestnet,
} as const;

let initialized = false;

function ensureAppKit(projectId: string, network: SolanaNetwork): void {
  if (initialized) return;
  initialized = true;
  createAppKit({
    adapters: [new SolanaAdapter()],
    networks: [NETWORKS[network]],
    projectId,
    metadata: {
      name: gameBrand.name,
      description: gameBrand.description,
      url: window.location.origin,
      icons: [`${window.location.origin}${gameBrand.logo.faviconPath}`],
    },
    themeMode: 'dark',
    features: {
      analytics: false,
      email: false,
      socials: false,
      swaps: false,
      onramp: false,
    },
  });
}

function ReownBoundary() {
  const { open } = useAppKit();
  const account = useAppKitAccount();
  const { disconnect } = useDisconnect();
  const [error, setError] = useState<string | null>(null);

  const status: WalletStatus =
    account.status === 'connected' && account.address
      ? 'connected'
      : account.status === 'connecting' || account.status === 'reconnecting'
        ? 'connecting'
        : 'disconnected';

  const boundary = useMemo<WalletBoundary>(
    () => ({
      status,
      address: status === 'connected' ? (account.address ?? null) : null,
      error,
      connect: () => {
        setError(null);
        Promise.resolve(open({ view: 'Connect' })).catch(() => {
          setError('Wallet connection failed. Please try again.');
        });
      },
      disconnect: () => {
        setError(null);
        Promise.resolve(disconnect()).catch(() => {
          setError('Could not disconnect cleanly. Refresh if the state looks wrong.');
        });
      },
    }),
    [status, account.address, error, open, disconnect],
  );

  return (
    <WalletBoundaryProvider value={boundary}>
      <WalletControl />
    </WalletBoundaryProvider>
  );
}

export default function ReownWallet({
  projectId,
  network,
}: {
  projectId: string;
  network: SolanaNetwork;
}) {
  ensureAppKit(projectId, network);
  return <ReownBoundary />;
}
