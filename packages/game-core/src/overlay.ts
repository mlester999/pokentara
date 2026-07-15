/**
 * Centralized overlay state machine.
 *
 * Named layers (bottom to top): game world → world labels → interaction
 * prompts → persistent HUD → secondary panels → primary modal → confirmation
 * dialog → toasts → critical notices. Phase 1 uses the primary-modal and
 * confirmation layers; the reducer enforces that only one primary modal is
 * ever active and that Escape always dismisses the highest dismissible layer.
 */

export type ModalId = 'menu' | 'settings' | 'how-to-play' | 'dialogue';

export interface ModalState {
  id: ModalId;
  /** Modal to restore when this one closes via Escape/back (e.g. settings → menu). */
  returnTo: ModalId | null;
}

export interface OverlayState {
  modal: ModalState | null;
  /** Confirmation dialog rendered above the primary modal. */
  confirm: { id: string } | null;
}

export const initialOverlayState: OverlayState = {
  modal: null,
  confirm: null,
};

export type OverlayAction =
  | { type: 'OPEN_MODAL'; id: ModalId; returnTo?: ModalId | null }
  | { type: 'CLOSE_MODAL' }
  | { type: 'OPEN_CONFIRM'; id: string }
  | { type: 'CLOSE_CONFIRM' }
  | { type: 'ESCAPE' }
  | { type: 'CLOSE_ALL' };

export function overlayReducer(state: OverlayState, action: OverlayAction): OverlayState {
  switch (action.type) {
    case 'OPEN_MODAL':
      // Opening a conflicting primary modal replaces the previous one — only
      // one primary modal may ever be active. A pending confirm belongs to
      // the previous modal, so it is discarded too.
      return {
        modal: { id: action.id, returnTo: action.returnTo ?? null },
        confirm: null,
      };
    case 'CLOSE_MODAL':
      return { ...state, modal: null, confirm: null };
    case 'OPEN_CONFIRM':
      return { ...state, confirm: { id: action.id } };
    case 'CLOSE_CONFIRM':
      return { ...state, confirm: null };
    case 'ESCAPE': {
      // Escape closes only the highest dismissible interface.
      if (state.confirm) return { ...state, confirm: null };
      if (state.modal) {
        const returnTo = state.modal.returnTo;
        return {
          modal: returnTo ? { id: returnTo, returnTo: null } : null,
          confirm: null,
        };
      }
      return state;
    }
    case 'CLOSE_ALL':
      return initialOverlayState;
  }
}

/**
 * Local gameplay input must be ignored while any modal layer is active.
 * This blocks only this player's movement/interaction input — Pokentara is
 * an online world, so opening the Game Menu never pauses scenes, tweens,
 * world animation or (future) server simulation. There is deliberately no
 * "world paused" state anywhere in this state machine.
 */
export function isGameplayBlocked(state: OverlayState): boolean {
  return state.modal !== null || state.confirm !== null;
}
