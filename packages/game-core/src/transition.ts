/**
 * Map-transition state machine and content types.
 *
 * A transition moves the player between maps through a strict phase cycle:
 * idle → fading-out → loading → fading-in → idle. The reducer rejects any
 * request that arrives while a transition is active (held keys, double taps)
 * and enforces a completion cooldown so a transition can never re-fire the
 * instant the previous one lands (no accidental re-entry loops).
 */
import type { Direction8 } from './direction';
import type { Vec2 } from './vector';

/** A named travel edge between two maps. */
export interface TransitionDef {
  /** Unique transition id, e.g. 'dawnroot-lodge-entry'. */
  id: string;
  fromMapId: string;
  toMapId: string;
  /** Named spawn marker on the destination map. */
  destinationSpawnId: string;
}

/** A named spawn point on a map, with the facing the player arrives in. */
export interface SpawnMarker {
  id: string;
  x: number;
  y: number;
  facing: Direction8;
}

export type TransitionPhase = 'idle' | 'fading-out' | 'loading' | 'fading-in';

export interface TransitionState {
  phase: TransitionPhase;
  /** The transition currently executing, null while idle. */
  activeTransitionId: string | null;
  /** When the last transition finished (ms clock), for the re-entry cooldown. */
  completedAtMs: number | null;
}

export const initialTransitionState: TransitionState = {
  phase: 'idle',
  activeTransitionId: null,
  completedAtMs: null,
};

export type TransitionEvent =
  | { type: 'REQUEST'; id: string; nowMs: number; cooldownMs: number }
  | { type: 'FADE_OUT_DONE' }
  | { type: 'MAP_READY' }
  | { type: 'FADE_IN_DONE'; nowMs: number }
  | { type: 'RESET' };

/** Whether a new transition may start right now. */
export function canRequestTransition(
  state: TransitionState,
  nowMs: number,
  cooldownMs: number,
): boolean {
  if (state.phase !== 'idle') return false;
  if (state.completedAtMs !== null && nowMs - state.completedAtMs < cooldownMs) return false;
  return true;
}

/** True while any transition phase other than idle is active. */
export function isTransitionActive(state: TransitionState): boolean {
  return state.phase !== 'idle';
}

/**
 * Advance the transition machine. Out-of-order events are ignored (each
 * phase accepts exactly one event), which makes the runtime side impossible
 * to double-fire.
 */
export function transitionReducer(state: TransitionState, event: TransitionEvent): TransitionState {
  switch (event.type) {
    case 'REQUEST':
      if (!canRequestTransition(state, event.nowMs, event.cooldownMs)) return state;
      return { ...state, phase: 'fading-out', activeTransitionId: event.id };
    case 'FADE_OUT_DONE':
      if (state.phase !== 'fading-out') return state;
      return { ...state, phase: 'loading' };
    case 'MAP_READY':
      if (state.phase !== 'loading') return state;
      return { ...state, phase: 'fading-in' };
    case 'FADE_IN_DONE':
      if (state.phase !== 'fading-in') return state;
      return { phase: 'idle', activeTransitionId: null, completedAtMs: event.nowMs };
    case 'RESET':
      return { ...initialTransitionState };
  }
}

/** Look up a transition definition by id. */
export function resolveTransition(
  defs: readonly TransitionDef[],
  id: string,
): TransitionDef | null {
  return defs.find((def) => def.id === id) ?? null;
}

/**
 * Resolve a named spawn marker, falling back to the map's default spawn
 * (facing south) when the id is missing or unknown — a bad content id may
 * never strand the player.
 */
export function resolveSpawn(
  spawns: readonly SpawnMarker[],
  spawnId: string | null | undefined,
  defaultSpawn: Vec2,
): SpawnMarker {
  if (spawnId) {
    const marker = spawns.find((spawn) => spawn.id === spawnId);
    if (marker) return marker;
  }
  return { id: 'default', x: defaultSpawn.x, y: defaultSpawn.y, facing: 's' };
}
