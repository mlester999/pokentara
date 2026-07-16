/**
 * Pre-game account gate. Resolves the authoritative entry state before the
 * Phaser runtime exists, shows honest checking / expired / error screens,
 * and only then lets the world mount. Local audio and interface settings
 * are untouched by every one of these states — they persist independently.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { gameBrand } from '@pokentara/config';
import { playerStore } from '../game/bridge';
import { resolveGameEntry, type GameEntry } from './entry';

type GateState =
  { phase: 'checking' } | { phase: 'allowed' } | { phase: 'blocked'; entry: GameEntry };

export function AccountGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>({ phase: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef(false);

  useEffect(() => {
    startedRef.current = false;
    void resolveGameEntry().then((entry) => {
      if (startedRef.current) return;
      startedRef.current = true;
      if (entry.kind === 'local') {
        playerStore.set({ mode: 'local', name: 'Wanderer' });
        setState({ phase: 'allowed' });
        return;
      }
      if (entry.kind === 'enter') {
        playerStore.set({
          mode: entry.testMode ? 'test' : 'online',
          name: entry.player.username,
          appearance: entry.player.appearance,
        });
        setState({ phase: 'allowed' });
        return;
      }
      if (entry.kind === 'redirect') {
        window.location.replace(entry.to);
        setState({ phase: 'blocked', entry });
        return;
      }
      setState({ phase: 'blocked', entry });
    });
  }, [attempt]);

  if (state.phase === 'allowed') return <>{children}</>;

  return (
    <div className="gate" data-testid="account-gate">
      <div className="gate__card pk-panel">
        <span className="gate__brand">{gameBrand.name}</span>
        {state.phase === 'checking' ? (
          <>
            <span className="gate__spinner" aria-hidden />
            <p role="status">Checking your account…</p>
          </>
        ) : state.entry.kind === 'redirect' ? (
          <p role="status">Taking you to sign in…</p>
        ) : state.entry.kind === 'expired' ? (
          <>
            <p role="alert" data-testid="gate-expired">
              Your session has expired.
            </p>
            {state.entry.signInUrl ? (
              <a className="gate__action" href={state.entry.signInUrl}>
                Sign in again
              </a>
            ) : null}
          </>
        ) : state.entry.kind === 'error' && state.entry.reason === 'misconfigured' ? (
          <p role="alert" data-testid="gate-misconfigured">
            This build is not configured for play. Authentication must be set up before the game can
            start.
          </p>
        ) : (
          <>
            <p role="alert" data-testid="gate-error">
              {state.entry.kind === 'error' && state.entry.reason === 'network'
                ? 'We could not reach Pokentara services. Check your connection.'
                : 'Pokentara services are unavailable right now. Please try again soon.'}
            </p>
            <button
              className="gate__action"
              onClick={() => {
                setState({ phase: 'checking' });
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
