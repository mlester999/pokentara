/**
 * The single bridge between the Phaser runtime and the React interface.
 *
 * All shared state lives in small change-driven stores (no per-frame React
 * renders); commands from the interface to the game flow through a tiny
 * typed event emitter. Nothing else may couple the two worlds.
 */
import type {
  Direction8,
  OverlayAction,
  OverlayState,
  TransitionPhase,
} from '@pokentara/game-core';
import {
  createStore,
  defaultSettings,
  initialOverlayState,
  isGameplayBlocked,
  overlayReducer,
  type GameSettings,
} from '@pokentara/game-core';
import { defaultAppearance, type CharacterAppearance } from '@pokentara/account-core';

/**
 * The player's public identity for rendering: name, validated appearance
 * and session mode. This is the ONLY account data allowed across the
 * bridge — no tokens, emails, ids or session objects exist in Phaser state
 * (enforced by the parsePublicPlayer boundary in account/entry.ts).
 */
export const playerStore = createStore({
  name: 'Wanderer',
  /**
   * `local`  — explicit disabled auth mode (Phase 1 local development).
   * `test`   — fake development harness session (never production).
   * `online` — real hosted authenticated session.
   */
  mode: 'local' as 'local' | 'test' | 'online',
  appearance: { ...defaultAppearance } as CharacterAppearance,
});

/** Raw input state written by the keyboard module and the virtual joystick. */
export const inputStore = createStore({
  up: false,
  down: false,
  left: false,
  right: false,
  /** True while either Shift key is held (hold-to-run). */
  runHeld: false,
  joyX: 0,
  joyY: 0,
  windowFocused: true,
});

export function resetMovementInput(): void {
  inputStore.set({
    up: false,
    down: false,
    left: false,
    right: false,
    runHeld: false,
    joyX: 0,
    joyY: 0,
  });
}

/** World state published by the Phaser scene for the HUD. */
export const worldStore = createStore({
  ready: false,
  /** Active map id — the single source of the current-map state. */
  mapId: '',
  /** Map the player came from through the last transition, when any. */
  previousMapId: null as string | null,
  areaName: '',
  playerX: 0,
  playerY: 0,
  direction: 's' as Direction8,
  moving: false,
  targetId: null as string | null,
  targetLabel: '',
  targetType: '',
});

/** Map-transition presentation state consumed by the fade overlay. */
export const transitionStore = createStore({
  phase: 'idle' as TransitionPhase,
  /** Fade duration for the current phase in ms (reduced-motion aware). */
  fadeMs: 0,
  /** True only when map activation genuinely takes long enough to show it. */
  showLoading: false,
});

/** Settings state (persisted separately; see settings/persistence.ts). */
export const settingsStore = createStore<GameSettings>({ ...defaultSettings });

/** Interface flags the scene consumes every frame. */
export const uiStore = createStore({
  gameplayBlocked: false,
  reducedMotion: false,
  /** True while a map transition runs; blocks local input and menu opening. */
  transitionActive: false,
});

export interface DialoguePayload {
  kind: 'npc' | 'inspect';
  speaker: string;
  lines: readonly string[];
}

/** Overlay state machine (game-core reducer) held in a store so both the
 * scene and React can dispatch and observe. */
export const overlayStore = createStore({
  overlay: initialOverlayState as OverlayState,
  dialogue: null as DialoguePayload | null,
});

export function dispatchOverlay(action: OverlayAction): void {
  const current = overlayStore.get();
  const next = overlayReducer(current.overlay, action);
  const dialogueStillOpen = next.modal?.id === 'dialogue';
  overlayStore.set({
    overlay: next,
    dialogue: dialogueStillOpen ? current.dialogue : null,
  });
  uiStore.set({ gameplayBlocked: isGameplayBlocked(next) });
}

export function openDialogue(payload: DialoguePayload): void {
  overlayStore.set({ dialogue: payload });
  dispatchOverlay({ type: 'OPEN_MODAL', id: 'dialogue' });
}

/** Commands from the interface (E key, mobile action button) to the scene. */
type InteractListener = () => void;
const interactListeners = new Set<InteractListener>();

export const gameEvents = {
  onInteract(listener: InteractListener): () => void {
    interactListeners.add(listener);
    return () => interactListeners.delete(listener);
  },
  emitInteract(): void {
    for (const listener of interactListeners) listener();
  },
};

/** True on devices with a touch digitizer. */
export function deviceHasTouch(): boolean {
  return (
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  );
}
