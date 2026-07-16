'use client';

/**
 * Wallet settings: the verified primary Solana wallet and real session
 * controls. There is no email, no password and no fabricated device
 * history — every row is backed by the implemented backend. Wallet
 * recovery belongs to the wallet provider; Pokentara cannot recover a
 * lost wallet and never claims otherwise.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { truncateAddress } from '@pokentara/account-core';
import { accountApi, type ProfileState } from '../../../lib/account-api';
import { accountMessage } from '../../../lib/account-messages';
import { AccountShell } from '../../../components/account/AccountShell';
import { AccountNav } from '../../../components/account/AccountNav';
import { GuardFallback } from '../../../components/account/GuardFallback';
import { LiveRegion, StatusMessage } from '../../../components/account/fields';
import { useAccountGuard } from '../../../components/account/useAccountGuard';

export default function WalletSettingsPage() {
  const guard = useAccountGuard('onboarded');
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState<'one' | 'all' | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
    if (guard.status !== 'ready') return;
    const controller = new AbortController();
    void accountApi.profile(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        if (result.code !== 'aborted') setLoadError(accountMessage(result.code));
        return;
      }
      setProfile(result.data);
    });
    return () => controller.abort();
  }, [guard.status]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyAddress() {
    if (!profile?.wallet) return;
    try {
      await navigator.clipboard.writeText(profile.wallet.address);
      setCopied(true);
    } catch {
      setLoadError('Copying is not available in this browser. Select the address instead.');
    }
  }

  async function signOut(scope: 'one' | 'all') {
    if (signOutBusy) return;
    setSessionError(null);
    setSignOutBusy(scope);
    const result = scope === 'one' ? await accountApi.signOut() : await accountApi.signOutAll();
    setSignOutBusy(null);
    if (!result.ok) {
      setSessionError(accountMessage(result.code));
      return;
    }
    router.replace('/auth/connect');
  }

  if (guard.status !== 'ready') {
    return (
      <AccountShell title="Wallet" wide>
        <GuardFallback state={guard} />
      </AccountShell>
    );
  }

  return (
    <AccountShell title="Wallet" wide>
      <AccountNav />
      {loadError ? <StatusMessage kind="error">{loadError}</StatusMessage> : null}
      {!profile && !loadError ? (
        <div className="account-guard" role="status">
          <span className="account-submit__spinner" aria-hidden />
          <span>Loading your wallet details…</span>
        </div>
      ) : null}

      {profile ? (
        <div className="account-sections">
          <section className="account-section" aria-labelledby="wallet-primary">
            <h2 id="wallet-primary" className="account-section__title">
              Primary Solana wallet
            </h2>
            {profile.wallet ? (
              <>
                <dl className="account-facts">
                  <div className="account-facts__row">
                    <dt>Address</dt>
                    <dd data-testid="wallet-address" title={profile.wallet.address}>
                      {truncateAddress(profile.wallet.address, 6)}
                    </dd>
                  </div>
                  <div className="account-facts__row">
                    <dt>Network</dt>
                    <dd data-testid="wallet-network">{profile.wallet.network}</dd>
                  </div>
                  <div className="account-facts__row">
                    <dt>Ownership</dt>
                    <dd data-testid="wallet-verified">
                      {profile.wallet.verifiedAt ? 'Verified by signature' : 'Verification pending'}
                    </dd>
                  </div>
                  {profile.wallet.lastAuthenticatedAt ? (
                    <div className="account-facts__row">
                      <dt>Last signed in</dt>
                      <dd data-testid="wallet-last-auth">
                        {new Date(profile.wallet.lastAuthenticatedAt).toLocaleString()}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <div className="account-actions">
                  <button
                    type="button"
                    className="account-copyrow__button"
                    data-testid="copy-wallet-address"
                    onClick={() => void copyAddress()}
                  >
                    {copied ? 'Copied ✓' : 'Copy address'}
                  </button>
                </div>
                <LiveRegion>
                  {copied ? (
                    <StatusMessage kind="success">Wallet address copied.</StatusMessage>
                  ) : null}
                </LiveRegion>
              </>
            ) : (
              <p className="account-section__note">No wallet is linked to this account.</p>
            )}
            <p className="account-section__note">
              Your wallet provider is responsible for wallet recovery. Pokentara never holds your
              keys and cannot recover a lost wallet.
            </p>
          </section>

          <section className="account-section" aria-labelledby="wallet-sessions">
            <h2 id="wallet-sessions" className="account-section__title">
              Sessions
            </h2>
            <p className="account-section__note">
              Signing out ends your Pokentara session; your wallet stays connected in its own
              extension until you disconnect it there. Signing out everywhere revokes your session
              on every browser and device.
            </p>
            <LiveRegion>
              {sessionError ? <StatusMessage kind="error">{sessionError}</StatusMessage> : null}
            </LiveRegion>
            <div className="account-actions">
              <button
                type="button"
                className="account-submit account-submit--secondary"
                disabled={signOutBusy !== null}
                data-testid="sign-out"
                onClick={() => void signOut('one')}
              >
                {signOutBusy === 'one' ? 'Signing out…' : 'Sign out'}
              </button>
              <button
                type="button"
                className="account-submit account-submit--danger"
                disabled={signOutBusy !== null}
                data-testid="sign-out-all"
                onClick={() => void signOut('all')}
              >
                {signOutBusy === 'all' ? 'Signing out…' : 'Sign out everywhere'}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </AccountShell>
  );
}
