'use client';

/**
 * Reown AppKit (Solana) signer for the authentication flow. Mirrors the
 * landing page's ReownWallet initialization; adds exactly one capability:
 * signMessage over the server challenge. No balances, no transactions, no
 * approvals — the adapter cannot be asked for anything else from here.
 */
import { useMemo, useState } from 'react';
import {
  createAppKit,
  useAppKit,
  useAppKitAccount,
  useAppKitProvider,
  useDisconnect,
} from '@reown/appkit/react';
import { solana, solanaDevnet, solanaTestnet } from '@reown/appkit/networks';
import { SolanaAdapter } from '@reown/appkit-adapter-solana/react';
import { gameBrand } from '@pokentara/config';
import type { SolanaNetwork } from '../../../lib/env';
import { ConnectFlow } from './ConnectFlow';
import { SignatureRejectedError, type WalletSigner } from './signer';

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
    features: { analytics: false, email: false, socials: false, swaps: false, onramp: false },
  });
}

interface SolanaProviderLike {
  signMessage?: (message: Uint8Array) => Promise<Uint8Array>;
}

function ReownSignerFlow() {
  const { open } = useAppKit();
  const account = useAppKitAccount();
  const { disconnect } = useDisconnect();
  const { walletProvider } = useAppKitProvider<SolanaProviderLike>('solana');
  const [error, setError] = useState<string | null>(null);

  const status =
    account.status === 'connected' && account.address
      ? 'connected'
      : account.status === 'connecting' || account.status === 'reconnecting'
        ? 'connecting'
        : 'disconnected';

  const signer = useMemo<WalletSigner>(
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
      disconnect: async () => {
        setError(null);
        try {
          await disconnect();
        } catch {
          setError('Could not disconnect cleanly. Refresh if the state looks wrong.');
        }
      },
      signMessage: async (message: string) => {
        if (!walletProvider?.signMessage) {
          throw new Error('wallet-cannot-sign');
        }
        try {
          const signature = await walletProvider.signMessage(new TextEncoder().encode(message));
          return Buffer.from(signature).toString('base64');
        } catch {
          // Wallets throw on user rejection; never inspect/expose details.
          throw new SignatureRejectedError();
        }
      },
    }),
    [status, account.address, error, open, disconnect, walletProvider],
  );

  return <ConnectFlow signer={signer} />;
}

export default function ReownConnect({
  projectId,
  network,
}: {
  projectId: string;
  network: SolanaNetwork;
}) {
  ensureAppKit(projectId, network);
  return <ReownSignerFlow />;
}
