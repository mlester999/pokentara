/**
 * Reusable map-transition controller.
 *
 * Drives the pure transition state machine from @pokentara/game-core and
 * performs the runtime side of each phase: lock local input, fade the
 * screen to dark, restart the world scene on the destination map, place the
 * player at the named spawn marker, then fade back in and restore input.
 * Duplicate requests (held E, double taps) are rejected by the machine, and
 * a completion cooldown prevents accidental instant re-entry.
 */
import type Phaser from 'phaser';
import { gameConfig } from '@pokentara/config';
import {
  initialTransitionState,
  resolveTransition,
  transitionReducer,
  type TransitionEvent,
  type TransitionPhase,
  type TransitionState,
} from '@pokentara/game-core';
import { getMapById, mapTransitions } from '@pokentara/world-art';
import { playEffect } from '../audio/audioManager';
import { resetMovementInput, transitionStore, uiStore, worldStore } from './bridge';

let machine: TransitionState = { ...initialTransitionState };
let game: Phaser.Game | null = null;
let timers: number[] = [];

function schedule(fn: () => void, ms: number): void {
  const timer = window.setTimeout(() => {
    timers = timers.filter((t) => t !== timer);
    fn();
  }, ms);
  timers.push(timer);
}

function dispatch(event: TransitionEvent): boolean {
  const next = transitionReducer(machine, event);
  const changed = next !== machine;
  machine = next;
  return changed;
}

function fadeDuration(kind: 'out' | 'in'): number {
  if (uiStore.get().reducedMotion) return gameConfig.transition.reducedMotionFadeMs;
  return kind === 'out' ? gameConfig.transition.fadeOutMs : gameConfig.transition.fadeInMs;
}

export function getTransitionPhase(): TransitionPhase {
  return machine.phase;
}

/**
 * Request a named transition. Returns true only when the transition
 * actually starts; anything invalid or mid-transition is a silent no-op.
 */
export function requestTransition(transitionId: string): boolean {
  if (!game) return false;
  // Validate the interaction is still meaningful before moving anything.
  const def = resolveTransition(mapTransitions, transitionId);
  if (!def) return false;
  if (def.fromMapId !== worldStore.get().mapId) return false;
  if (!getMapById(def.toMapId)) return false;
  if (
    !dispatch({
      type: 'REQUEST',
      id: def.id,
      nowMs: performance.now(),
      cooldownMs: gameConfig.transition.reentryCooldownMs,
    })
  ) {
    return false;
  }

  // Lock local movement/interaction input for the whole transition.
  resetMovementInput();
  uiStore.set({ transitionActive: true });
  const fadeOut = fadeDuration('out');
  transitionStore.set({ phase: 'fading-out', fadeMs: fadeOut, showLoading: false });
  playEffect('door');

  schedule(() => {
    if (!dispatch({ type: 'FADE_OUT_DONE' })) return;
    transitionStore.set({ phase: 'loading' });
    // The loading mark appears only when activation genuinely takes long.
    schedule(() => {
      if (machine.phase === 'loading') transitionStore.set({ showLoading: true });
    }, gameConfig.transition.loadingIndicatorDelayMs);
    const scene = game?.scene.getScene('world');
    if (scene) {
      scene.scene.restart({ mapId: def.toMapId, spawnId: def.destinationSpawnId });
    } else {
      // Scene unavailable (teardown race): abort cleanly instead of hanging.
      dispatch({ type: 'RESET' });
      transitionStore.set({ phase: 'idle', showLoading: false });
      uiStore.set({ transitionActive: false });
    }
  }, fadeOut);
  return true;
}

/**
 * Server-authorized map transition (Phase 3 multiplayer): the game server
 * has already validated the door and moved the authoritative position; the
 * client's only job is the polished fade into the destination. Runs the
 * exact same phase machine as local transitions, so duplicate requests and
 * re-entry cooldowns behave identically online and offline.
 */
export function applyServerTransition(
  mapId: string,
  spawn: { x: number; y: number; facing: string },
  transitionId: string | null,
): boolean {
  if (!game) return false;
  if (!getMapById(mapId)) return false;
  if (
    !dispatch({
      type: 'REQUEST',
      id: `server:${transitionId ?? 'resync'}`,
      nowMs: performance.now(),
      cooldownMs: 0,
    })
  ) {
    return false;
  }

  resetMovementInput();
  uiStore.set({ transitionActive: true });
  const fadeOut = fadeDuration('out');
  transitionStore.set({ phase: 'fading-out', fadeMs: fadeOut, showLoading: false });
  playEffect('door');

  schedule(() => {
    if (!dispatch({ type: 'FADE_OUT_DONE' })) return;
    transitionStore.set({ phase: 'loading' });
    schedule(() => {
      if (machine.phase === 'loading') transitionStore.set({ showLoading: true });
    }, gameConfig.transition.loadingIndicatorDelayMs);
    const scene = game?.scene.getScene('world');
    if (scene) {
      scene.scene.restart({ mapId, spawnOverride: spawn });
    } else {
      dispatch({ type: 'RESET' });
      transitionStore.set({ phase: 'idle', showLoading: false });
      uiStore.set({ transitionActive: false });
    }
  }, fadeOut);
  return true;
}

/**
 * Called by the world scene once its map is fully built. A no-op outside a
 * transition (e.g. the initial boot load).
 */
export function notifyMapReady(): void {
  if (!dispatch({ type: 'MAP_READY' })) return;
  const fadeIn = fadeDuration('in');
  transitionStore.set({ phase: 'fading-in', fadeMs: fadeIn, showLoading: false });
  schedule(() => {
    if (!dispatch({ type: 'FADE_IN_DONE', nowMs: performance.now() })) return;
    transitionStore.set({ phase: 'idle' });
    // Restore local input.
    uiStore.set({ transitionActive: false });
  }, fadeIn);
}

/** Bind the controller to the running game. Returns a teardown. */
export function initTransitions(g: Phaser.Game): () => void {
  game = g;
  machine = { ...initialTransitionState };
  transitionStore.set({ phase: 'idle', fadeMs: 0, showLoading: false });
  uiStore.set({ transitionActive: false });
  return () => {
    for (const timer of timers) window.clearTimeout(timer);
    timers = [];
    game = null;
    machine = { ...initialTransitionState };
    transitionStore.set({ phase: 'idle', fadeMs: 0, showLoading: false });
    uiStore.set({ transitionActive: false });
  };
}
