'use client';

/**
 * The connect-and-sign flow shared by every signer implementation:
 *
 *   1. Connect a Solana wallet (Reown modal or dev fixture).
 *   2. Request a single-use challenge from the trusted API.
 *   3. The wallet signs the exact server message (no transaction).
 *   4. The server verifies the signature and issues the HttpOnly session.
 *   5. New accounts continue to character onboarding; onboarded accounts
 *      return to the game (or the validated return target).
 */
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { truncateAddress } from '@pokentara/account-core';
import { accountApi } from '../../../lib/account-api';
import { accountMessage } from '../../../lib/account-messages';
import { currentReturnTarget, defaultPostAuthTarget, withReturn } from '../../../lib/safe-return';
import { LiveRegion, StatusMessage } from '../fields';
import { SignatureRejectedError, type WalletSigner } from './signer';

type FlowPhase = 'idle' | 'signing' | 'verifying' | 'done';

export function ConnectFlow({ signer }: { signer: WalletSigner }) {
  const router = useRouter();
  const [phase, setPhase] = useState<FlowPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [expiredNotice, setExpiredNotice] = useState(false);

  useEffect(() => {
    setExpiredNotice(new URLSearchParams(window.location.search).get('expired') === '1');
  }, []);

  async function signToEnter() {
    if (phase === 'signing' || phase === 'verifying') return;
    setError(null);
    const address = signer.address;
    if (!address) {
      setError(accountMessage('wallet-not-connected'));
      return;
    }

    setPhase('signing');
    const challenge = await accountApi.challenge(address);
    if (!challenge.ok) {
      setPhase('idle');
      setError(accountMessage(challenge.code));
      return;
    }

    let signature: string;
    try {
      signature = await signer.signMessage(challenge.data.message);
    } catch (cause) {
      setPhase('idle');
      setError(
        accountMessage(
          cause instanceof SignatureRejectedError ? 'signature-rejected' : 'signature-invalid',
        ),
      );
      return;
    }

    setPhase('verifying');
    const verified = await accountApi.verifyWallet(address, challenge.data.nonce, signature);
    if (!verified.ok) {
      setPhase('idle');
      setError(accountMessage(verified.code));
      return;
    }

    setPhase('done');
    const returnTarget = currentReturnTarget();
    const target = verified.data.onboardingComplete
      ? (returnTarget ?? defaultPostAuthTarget())
      : withReturn('/onboarding', returnTarget);
    if (target.startsWith('/')) router.replace(target);
    else window.location.replace(target);
  }

  return (
    <div className="connect-flow" data-testid="connect-flow">
      {expiredNotice ? (
        <StatusMessage kind="info">Your session expired. Please sign in again.</StatusMessage>
      ) : null}

      <ol className="connect-flow__steps" aria-label="Sign-in steps">
        <li
          className={
            signer.status === 'connected'
              ? 'connect-flow__step connect-flow__step--done'
              : 'connect-flow__step connect-flow__step--active'
          }
        >
          Connect your Solana wallet
        </li>
        <li
          className={
            phase === 'done'
              ? 'connect-flow__step connect-flow__step--done'
              : signer.status === 'connected'
                ? 'connect-flow__step connect-flow__step--active'
                : 'connect-flow__step'
          }
        >
          Sign one message to prove ownership — no transaction, nothing is transferred
        </li>
      </ol>

      {signer.status !== 'connected' ? (
        <button
          type="button"
          className="account-submit"
          data-testid="connect-wallet"
          disabled={signer.status === 'connecting'}
          onClick={() => signer.connect()}
        >
          {signer.status === 'connecting' ? 'Connecting…' : 'Connect Wallet'}
        </button>
      ) : (
        <div className="connect-flow__connected">
          <span className="connect-flow__address pk-mono" data-testid="connected-address">
            {truncateAddress(signer.address ?? '')}
          </span>
          <button
            type="button"
            className="account-submit"
            data-testid="sign-to-enter"
            disabled={phase === 'signing' || phase === 'verifying' || phase === 'done'}
            onClick={() => void signToEnter()}
          >
            {phase === 'signing' ? (
              <>
                <span className="account-submit__spinner" aria-hidden />
                Waiting for your wallet…
              </>
            ) : phase === 'verifying' ? (
              <>
                <span className="account-submit__spinner" aria-hidden />
                Verifying signature…
              </>
            ) : phase === 'done' ? (
              'Signed in — continuing…'
            ) : (
              'Sign to Enter'
            )}
          </button>
          <button
            type="button"
            className="account-submit account-submit--secondary"
            data-testid="disconnect-wallet"
            disabled={phase === 'signing' || phase === 'verifying'}
            onClick={() => {
              // Explicit disconnect also revokes any Pokentara session
              // (first-version rule); without one the API answers signed-out.
              void accountApi.signOut();
              void signer.disconnect();
            }}
          >
            Disconnect
          </button>
        </div>
      )}

      <LiveRegion>
        {error ? <StatusMessage kind="error">{error}</StatusMessage> : null}
        {signer.error ? <StatusMessage kind="error">{signer.error}</StatusMessage> : null}
      </LiveRegion>

      <p className="connect-flow__note">
        Pokentara never asks for your seed phrase or private keys, and signing in never creates a
        blockchain transaction. Your wallet provider handles wallet recovery — Pokentara cannot
        recover a lost wallet.
      </p>
    </div>
  );
}
