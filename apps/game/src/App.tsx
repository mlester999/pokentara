import { useEffect, useRef } from 'react';
import { AccountGate } from './account/AccountGate';
import { playerStore } from './game/bridge';
import { createPokentaraGame } from './game/createGame';
import { initTransitions } from './game/transitions';
import { initAudio } from './audio/audioManager';
import { attachKeyboard } from './input/keyboard';
import { realtimeClient } from './net/client';
import { initSettings } from './settings/persistence';
import { ChatPanel } from './ui/ChatPanel';
import { ConnectionStatusOverlay } from './ui/ConnectionStatus';
import { HudRoot } from './ui/HudRoot';
import { OverlayRoot } from './ui/OverlayRoot';
import { TransitionOverlay } from './ui/TransitionOverlay';

/** The game world, mounted only once the account gate allows entry. */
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
    // Authenticated entries (hosted or the fake test harness) join the
    // realtime multiplayer world; the local Wanderer mode never connects.
    const mode = playerStore.get().mode;
    if (mode === 'online' || mode === 'test') realtimeClient.start();
    return () => {
      realtimeClient.stop();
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
      <ChatPanel />
      <ConnectionStatusOverlay />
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
