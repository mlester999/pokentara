/**
 * Multiplayer connection-status UX. Blocking states cover the world with
 * an honest overlay (never a silent fallback); transient reconnects show
 * a compact non-blocking banner. All state text lives in an aria-live
 * region so screen readers hear connection changes.
 */
import { multiplayerStore, type ConnectionStatus } from '../game/bridge';
import { realtimeClient } from '../net/client';
import { useStoreState } from './hooks';

const BLOCKING: ReadonlySet<ConnectionStatus> = new Set([
  'connecting',
  'authenticating',
  'joining',
  'lost',
  'replaced',
  'protocol-mismatch',
  'unavailable',
]);

const LABELS: Record<ConnectionStatus, string> = {
  offline: '',
  connecting: 'Connecting to the world…',
  authenticating: 'Authenticating…',
  joining: 'Joining your channel…',
  synchronized: '',
  reconnecting: 'Connection lost — reconnecting…',
  lost: 'The connection to the world was lost.',
  replaced: 'This account entered the world from another window.',
  'protocol-mismatch': 'This game version is out of date. Refresh to update.',
  unavailable: 'The world is unavailable for this account right now.',
};

export function ConnectionStatusOverlay() {
  const mp = useStoreState(multiplayerStore);
  if (!mp.enabled || mp.status === 'offline' || mp.status === 'synchronized') {
    return (
      <span className="sr-only" role="status" aria-live="polite" data-testid="connection-live">
        {mp.status === 'synchronized' ? 'Connected to the world.' : ''}
      </span>
    );
  }

  if (mp.status === 'reconnecting') {
    return (
      <div className="conn-banner" role="status" aria-live="polite" data-testid="connection-banner">
        <span className="conn-banner__dot" aria-hidden />
        {LABELS.reconnecting}
      </div>
    );
  }

  if (!BLOCKING.has(mp.status)) return null;

  const spinner =
    mp.status === 'connecting' || mp.status === 'authenticating' || mp.status === 'joining';

  return (
    <div className="conn-overlay" data-testid="connection-overlay" data-status={mp.status}>
      <div className="conn-overlay__card pk-panel" role="status" aria-live="assertive">
        {spinner ? <span className="gate__spinner" aria-hidden /> : null}
        <p>{LABELS[mp.status]}</p>
        {mp.status === 'lost' ? (
          <button
            className="pk-button pk-button--primary"
            onClick={() => realtimeClient.start()}
            data-testid="connection-retry"
          >
            Try again
          </button>
        ) : null}
        {mp.status === 'replaced' ? (
          <button
            className="pk-button pk-button--primary"
            onClick={() => realtimeClient.start()}
            data-testid="connection-takeover"
          >
            Play here instead
          </button>
        ) : null}
        {mp.status === 'protocol-mismatch' ? (
          <button
            className="pk-button pk-button--primary"
            onClick={() => window.location.reload()}
            data-testid="connection-refresh"
          >
            Refresh
          </button>
        ) : null}
      </div>
    </div>
  );
}
