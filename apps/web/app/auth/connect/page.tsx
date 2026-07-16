'use client';

/**
 * The single sign-in route: connect a Solana wallet, sign one server
 * challenge, enter Pokentara. Wallet-signature authentication is the only
 * way in — no email, no password.
 */
import dynamic from 'next/dynamic';
import { accountsFakeMode } from '../../../lib/account-api';
import { webEnv } from '../../../lib/env';
import { AccountShell } from '../../../components/account/AccountShell';
import { GuardFallback } from '../../../components/account/GuardFallback';
import { useAccountGuard } from '../../../components/account/useAccountGuard';

const ReownConnect = dynamic(() => import('../../../components/account/connect/ReownConnect'), {
  ssr: false,
  loading: () => null,
});
const FakeConnect = dynamic(() => import('../../../components/account/connect/FakeConnect'), {
  ssr: false,
  loading: () => null,
});

export default function ConnectPage() {
  const guard = useAccountGuard('guest');

  if (guard.status !== 'ready') {
    return (
      <AccountShell title="Sign in with your wallet">
        <GuardFallback state={guard} />
      </AccountShell>
    );
  }

  return (
    <AccountShell
      title="Sign in with your wallet"
      intro="Your Solana wallet is your Pokentara account. Connect it, sign one message to prove it is yours, and you are in."
    >
      {accountsFakeMode() ? (
        <FakeConnect />
      ) : webEnv.reownProjectId ? (
        <ReownConnect projectId={webEnv.reownProjectId} network={webEnv.solanaNetwork} />
      ) : (
        <div className="account-guard" data-testid="connect-unconfigured">
          <p role="alert">
            Wallet connection is not configured for this deployment (missing Reown project id).
            Sign-in is unavailable until the owner completes the wallet setup.
          </p>
        </div>
      )}
    </AccountShell>
  );
}
