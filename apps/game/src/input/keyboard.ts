/**
 * Global keyboard handling: WASD/arrow movement state, edge-triggered E
 * interaction (held E never repeats), Escape for the overlay stack, and
 * full input reset on focus loss. Typing in any form field suppresses
 * gameplay keys entirely.
 */
import { isTypingTarget } from '@pokentara/game-core';
import {
  dispatchOverlay,
  gameEvents,
  inputStore,
  overlayStore,
  resetMovementInput,
  uiStore,
} from '../game/bridge';

type MovementKey = 'up' | 'down' | 'left' | 'right';

const MOVEMENT_CODES: Record<string, MovementKey> = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

function isTypingActive(): boolean {
  const el = document.activeElement;
  return isTypingTarget(el?.tagName, el instanceof HTMLElement && el.isContentEditable);
}

function handleEscape(): void {
  const { overlay } = overlayStore.get();
  if (overlay.modal || overlay.confirm) {
    dispatchOverlay({ type: 'ESCAPE' });
  } else if (!uiStore.get().transitionActive) {
    // The Game Menu never opens mid-transition (conflicting actions are
    // disabled); it does not pause the world either way.
    dispatchOverlay({ type: 'OPEN_MODAL', id: 'menu' });
  }
}

export function attachKeyboard(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code === 'Escape') {
      handleEscape();
      return;
    }
    if (isTypingActive()) return;

    const movement = MOVEMENT_CODES[event.code];
    if (movement) {
      event.preventDefault();
      inputStore.set({ [movement]: true });
      return;
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      // Hold-to-run. No preventDefault: Shift must keep its normal browser
      // behavior for anything else, and alone it moves nothing.
      inputStore.set({ runHeld: true });
      return;
    }
    if (event.code === 'KeyE' && !event.repeat) {
      const ui = uiStore.get();
      // Edge-triggered and gated: held E never repeats, and interaction is
      // ignored while a modal or a map transition is active.
      if (!ui.gameplayBlocked && !ui.transitionActive) {
        gameEvents.emitInteract();
      }
    }
  };

  const onKeyUp = (event: KeyboardEvent) => {
    const movement = MOVEMENT_CODES[event.code];
    if (movement) inputStore.set({ [movement]: false });
    // Shift release is honored even mid-typing so run state can never stick.
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      inputStore.set({ runHeld: false });
    }
  };

  const onBlur = () => {
    resetMovementInput();
    inputStore.set({ windowFocused: false });
  };
  const onFocus = () => inputStore.set({ windowFocused: true });
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') resetMovementInput();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
