'use client';

/**
 * What renders while a guard resolves — and the honest states when the
 * account system is unreachable or not configured for this deployment.
 */
import Link from 'next/link';
import { accountMessage } from '../../lib/account-messages';
import type { GuardState } from './useAccountGuard';

export function GuardFallback({ state }: { state: GuardState }) {
  if (state.status === 'checking' || state.status === 'redirecting') {
    return (
      <div className="account-guard" role="status" data-testid="guard-checking">
        <span className="account-submit__spinner" aria-hidden />
        <span>Checking your session…</span>
      </div>
    );
  }
  if (state.status === 'unconfigured') {
    return (
      <div className="account-guard" data-testid="guard-unconfigured">
        <p>Pokentara accounts are not configured for this deployment yet.</p>
        <Link className="account-link" href="/">
          Back to the landing page
        </Link>
      </div>
    );
  }
  if (state.status === 'misconfigured') {
    return (
      <div className="account-guard" data-testid="guard-misconfigured">
        <p role="alert">
          Pokentara accounts are misconfigured for this deployment. Sign-in is unavailable until the
          configuration is fixed.
        </p>
        <Link className="account-link" href="/">
          Back to the landing page
        </Link>
      </div>
    );
  }
  if (state.status === 'error') {
    const sessionExpired = state.code === 'session-expired';
    return (
      <div className="account-guard" data-testid="guard-error">
        <p role="alert">{accountMessage(state.code)}</p>
        {sessionExpired ? (
          <Link className="account-link" href="/auth/connect">
            Connect and sign in again
          </Link>
        ) : null}
      </div>
    );
  }
  return null;
}
