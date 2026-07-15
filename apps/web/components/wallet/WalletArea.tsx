'use client';

/**
 * Wallet slot for the navigation bar. When wallet connection is disabled
 * (flag off or no Reown project id) this renders nothing at all — no
 * disabled button, and none of the wallet framework code is ever downloaded
 * because the adapter is loaded dynamically only from this branch.
 */
import dynamic from 'next/dynamic';
import type { SolanaNetwork } from '../../lib/env';

const ReownWallet = dynamic(() => import('./ReownWallet'), { ssr: false, loading: () => null });

export interface WalletAreaProps {
  enabled: boolean;
  projectId: string | undefined;
  network: SolanaNetwork;
}

export function WalletArea({ enabled, projectId, network }: WalletAreaProps) {
  if (!enabled || !projectId) return null;
  return <ReownWallet projectId={projectId} network={network} />;
}
