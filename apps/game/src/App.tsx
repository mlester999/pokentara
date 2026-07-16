import { useEffect, useRef } from 'react';
import { AccountGate } from './account/AccountGate';
import { createPokentaraGame } from './game/createGame';
import { initTransitions } from './game/transitions';
import { initAudio } from './audio/audioManager';
import { attachKeyboard } from './input/keyboard';
import { initSettings } from './settings/persistence';
import { HudRoot } from './ui/HudRoot';
import { OverlayRoot } from './ui/OverlayRoot';
import { TransitionOverlay } from './ui/TransitionOverlay';

/** The Phase 1 world, mounted only once the account gate allows entry. */
function GameWorld() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const teardownSettings = initSettings();
    const teardownAudio = initAudio();
    const detachKeyboard = attachKeyboard();
    const game = createPokentaraGame(host);
    const teardownTransitions = initTransitions(game);
    return () => {
      teardownTransitions();
      detachKeyboard();
      teardownAudio();
      teardownSettings();
      game.destroy(true);
    };
  }, []);

  return (
    <div className="app-root">
      <div ref={hostRef} className="game-host" data-testid="game-host" />
      <HudRoot />
      <OverlayRoot />
      <TransitionOverlay />
    </div>
  );
}

export default function App() {
  return (
    <AccountGate>
      <GameWorld />
    </AccountGate>
  );
}
