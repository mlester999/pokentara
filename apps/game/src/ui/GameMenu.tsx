/**
 * The Game Menu. Pokentara is an online world, so this is deliberately not
 * a pause screen: opening it only blocks the local player's input while the
 * world keeps animating (and, in later phases, other players keep playing).
 * Only real, working actions appear here — no placeholder systems.
 */
import { gameBrand, gameConfig } from '@pokentara/config';
import { dispatchOverlay } from '../game/bridge';
import { gameEnv } from '../env';
import { Modal } from './Modal';

export function GameMenu() {
  return (
    <Modal
      title="Game Menu"
      onClose={() => dispatchOverlay({ type: 'CLOSE_MODAL' })}
      testId="game-menu"
    >
      <div className="game-menu">
        <button
          className="pk-button pk-button--primary game-menu__action"
          onClick={() => dispatchOverlay({ type: 'CLOSE_MODAL' })}
          data-testid="menu-return"
        >
          Return to Game
        </button>
        <button
          className="pk-button game-menu__action"
          onClick={() => dispatchOverlay({ type: 'OPEN_MODAL', id: 'settings', returnTo: 'menu' })}
          data-testid="menu-settings"
        >
          Settings
        </button>
        <button
          className="pk-button game-menu__action"
          onClick={() =>
            dispatchOverlay({ type: 'OPEN_MODAL', id: 'how-to-play', returnTo: 'menu' })
          }
          data-testid="menu-how-to-play"
        >
          How to Play
        </button>
        {gameEnv.webUrl ? (
          <a className="pk-button pk-button--ghost game-menu__action" href={gameEnv.webUrl}>
            Return to {gameBrand.name} website
          </a>
        ) : null}

        <p className="game-menu__build">
          {gameBrand.name} · Phase {gameConfig.build.phase} {gameConfig.build.label} · v
          {gameConfig.build.version}
        </p>
      </div>
    </Modal>
  );
}
