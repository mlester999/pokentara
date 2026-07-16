'use client';

/**
 * Authoritative route guarding for account pages. The API's /auth/session
 * endpoint is the single source of truth — pages render only after the
 * session state proves the visitor belongs here, and everyone else is
 * routed to the step they actually need (connect-and-sign, onboarding or
 * the game). Editing frontend state cannot shortcut this: the game client
 * re-checks the same endpoint itself.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { resolveAccountRoute } from '@pokentara/account-core';
import {
  accountApi,
  accountsConfigured,
  accountsMisconfigured,
  type SessionState,
} from '../../lib/account-api';
import { currentReturnTarget, defaultPostAuthTarget, withReturn } from '../../lib/safe-return';

export type GuardRequirement = 'guest' | 'authenticated' | 'onboarded';

export type GuardState =
  | { status: 'checking' }
  | { status: 'unconfigured' }
  | { status: 'misconfigured' }
  | { status: 'error'; code: string }
  | { status: 'redirecting' }
  | { status: 'ready'; session: SessionState };

function navigate(router: ReturnType<typeof useRouter>, target: string): void {
  if (target.startsWith('/')) {
    router.replace(target);
  } else {
    window.location.replace(target);
  }
}

export function useAccountGuard(requirement: GuardRequirement): GuardState {
  const router = useRouter();
  const [state, setState] = useState<GuardState>({ status: 'checking' });

  useEffect(() => {
    if (accountsMisconfigured()) {
      // Broken production auth configuration: fail closed with a clear
      // error — never pretend accounts simply don't exist.
      setState({ status: 'misconfigured' });
      return;
    }
    if (!accountsConfigured()) {
      setState({ status: 'unconfigured' });
      return;
    }
    const controller = new AbortController();

    void accountApi.session(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        if (result.code !== 'aborted') setState({ status: 'error', code: result.code });
        return;
      }
      const session = result.data;
      const route = resolveAccountRoute({
        authenticated: session.authenticated,
        onboardingComplete: session.onboardingComplete ?? false,
      });
      const returnTarget = currentReturnTarget();

      const redirect = (target: string) => {
        setState({ status: 'redirecting' });
        navigate(router, target);
      };

      const connectPath = (preserveHere: boolean) => {
        const base = session.expired ? '/auth/connect?expired=1' : '/auth/connect';
        const target = preserveHere ? (returnTarget ?? window.location.pathname) : returnTarget;
        return withReturn(base, target);
      };

      if (requirement === 'guest') {
        // The connect page itself: signed-out visitors stay; everyone else
        // moves to their real next step.
        if (route === 'connect') setState({ status: 'ready', session });
        else if (route === 'onboarding') redirect(withReturn('/onboarding', returnTarget));
        else redirect(returnTarget ?? defaultPostAuthTarget());
        return;
      }

      if (requirement === 'authenticated') {
        // The onboarding page: needs a signed-in wallet account.
        if (route === 'connect') redirect(connectPath(false));
        else if (route === 'onboarding') setState({ status: 'ready', session });
        else redirect(returnTarget ?? '/account');
        return;
      }

      // requirement === 'onboarded' (settings areas)
      if (route === 'connect') {
        redirect(connectPath(true));
      } else if (route === 'onboarding') {
        redirect(withReturn('/onboarding', returnTarget ?? window.location.pathname));
      } else {
        setState({ status: 'ready', session });
      }
    });

    return () => controller.abort();
  }, [requirement, router]);

  return state;
}
