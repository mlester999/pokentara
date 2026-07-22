/**
 * Persistent HUD: identity card (top-left), area + Game Menu (top-right),
 * contextual interaction prompt (bottom-center, keyboard layouts only).
 * Every value shown is backed by real Phase 1 state — no fake balances,
 * counts or latency numbers.
 */
import { useMemo } from 'react';
import { gameBrand, gameConfig } from '@pokentara/config';
import { shouldShowTouchControls } from '@pokentara/game-core';
import {
  deviceHasTouch,
  dispatchOverlay,
  playerStore,
  settingsStore,
  uiStore,
  worldStore,
} from '../game/bridge';
import { paintAppearancePortraitDataUrl } from '@pokentara/world-art';
import { ActionButton } from './ActionButton';
import { ChannelSelector } from './ChannelSelector';
import { VirtualJoystick } from './VirtualJoystick';
import { useStoreState } from './hooks';

export function HudRoot() {
  const world = useStoreState(worldStore);
  const settings = useStoreState(settingsStore);
  const ui = useStoreState(uiStore);
  const player = useStoreState(playerStore);
  const portrait = useMemo(
    () => paintAppearancePortraitDataUrl(player.appearance),
    [player.appearance],
  );
  const touchControls = shouldShowTouchControls(settings.touchControls, deviceHasTouch());

  return (
    <>
      <div className="hud" data-testid="hud">
        {/* One flex row for both top clusters so they can never overlap,
            no matter how narrow the viewport gets. */}
        <div className="hud__top">
          <div className="hud__top-left">
            <div className="player-card pk-panel" data-testid="player-card">
              <img className="player-card__portrait" src={portrait} alt="" aria-hidden />
              <div className="player-card__meta">
                <span className="player-card__name">{player.name}</span>
                <span className="player-card__badge">
                  Phase {gameConfig.build.phase} · {gameConfig.build.label} v
                  {gameConfig.build.version}
                </span>
                <span className="player-card__session" data-testid="session-indicator">
                  <span className="player-card__dot" aria-hidden />
                  {player.mode === 'online'
                    ? 'Signed in'
                    : player.mode === 'test'
                      ? 'Test mode · fake accounts'
                      : 'Local dev session'}
                </span>
              </div>
            </div>
          </div>

          <div className="hud__top-right">
            <ChannelSelector />
            <span className="area-badge pk-panel" data-testid="area-badge">
              {world.areaName || gameBrand.name}
            </span>
            <button
              className="hud-icon-button pk-panel"
              aria-label="Game menu"
              title="Game menu"
              data-testid="menu-button"
              onClick={() => {
                if (!uiStore.get().transitionActive) {
                  dispatchOverlay({ type: 'OPEN_MODAL', id: 'menu' });
                }
              }}
            >
              {/* Settings-gear mark: the world never pauses, so no pause bars. */}
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
                <path
                  fillRule="evenodd"
                  d="M14.1 6.7l-1.6-.3a4.8 4.8 0 0 0-.5-1.2l.9-1.4-1.5-1.5-1.4.9c-.4-.2-.8-.4-1.2-.5L8.5 1.1h-2l-.3 1.6c-.4.1-.8.3-1.2.5l-1.4-.9-1.5 1.5.9 1.4c-.2.4-.4.8-.5 1.2l-1.6.3v2l1.6.3c.1.4.3.8.5 1.2l-.9 1.4 1.5 1.5 1.4-.9c.4.2.8.4 1.2.5l.3 1.6h2l.3-1.6c.4-.1.8-.3 1.2-.5l1.4.9 1.5-1.5-.9-1.4c.2-.4.4-.8.5-1.2l1.6-.3v-2zM7.5 9.8a2.3 2.3 0 1 1 0-4.6 2.3 2.3 0 0 1 0 4.6z"
                  fill="currentColor"
                />
              </svg>
            </button>
          </div>
        </div>

        {!touchControls && world.targetId && !ui.gameplayBlocked && !ui.transitionActive ? (
          <div className="interaction-prompt" data-testid="interaction-prompt">
            <kbd>E</kbd>
            <span>{world.targetLabel}</span>
          </div>
        ) : null}
      </div>

      {touchControls ? (
        <>
          <VirtualJoystick />
          <ActionButton />
        </>
      ) : null}
    </>
  );
}
