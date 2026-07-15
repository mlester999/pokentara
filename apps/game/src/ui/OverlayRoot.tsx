/**
 * Renders the active overlay layers from the centralized overlay store.
 * Only one primary modal can be active (enforced by the reducer).
 */
import { overlayStore } from '../game/bridge';
import { DialoguePanel } from './DialoguePanel';
import { GameMenu } from './GameMenu';
import { HowToPlay } from './HowToPlay';
import { SettingsPanel } from './SettingsPanel';
import { useStoreState } from './hooks';

export function OverlayRoot() {
  const { overlay, dialogue } = useStoreState(overlayStore);

  if (!overlay.modal) return null;

  switch (overlay.modal.id) {
    case 'menu':
      return <GameMenu />;
    case 'settings':
      return <SettingsPanel />;
    case 'how-to-play':
      return <HowToPlay />;
    case 'dialogue':
      return dialogue ? <DialoguePanel payload={dialogue} /> : null;
  }
}
