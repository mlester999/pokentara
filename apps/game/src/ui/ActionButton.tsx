/**
 * Mobile contextual action button: lower-right safe zone, hidden entirely
 * when no valid target is in range, dynamic label/icon, double-tap guard.
 */
import { useRef } from 'react';
import { gameConfig } from '@pokentara/config';
import { gameEvents, uiStore, worldStore } from '../game/bridge';
import { useStoreState } from './hooks';

function TargetIcon({ type }: { type: string }) {
  if (type === 'npc') {
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
        <path d="M3 4h18v12H11l-5 5v-5H3z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function ActionButton() {
  const world = useStoreState(worldStore);
  const ui = useStoreState(uiStore);
  const lastPress = useRef(0);

  if (!world.targetId || ui.gameplayBlocked || ui.transitionActive) return null;

  return (
    <button
      className="action-button"
      data-testid="action-button"
      onPointerDown={(event) => {
        event.preventDefault();
        const now = performance.now();
        if (now - lastPress.current < gameConfig.interaction.activationCooldownMs) return;
        lastPress.current = now;
        gameEvents.emitInteract();
      }}
      aria-label={`${world.targetLabel}`}
    >
      <TargetIcon type={world.targetType} />
      <span className="action-button__label">{world.targetLabel}</span>
    </button>
  );
}
