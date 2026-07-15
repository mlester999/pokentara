import { describe, expect, it } from 'vitest';
import {
  canRequestTransition,
  initialTransitionState,
  isTransitionActive,
  resolveSpawn,
  resolveTransition,
  transitionReducer,
  type SpawnMarker,
  type TransitionDef,
  type TransitionState,
} from '../transition';

const COOLDOWN = 400;

function request(state: TransitionState, id = 'lodge-entry', nowMs = 1000): TransitionState {
  return transitionReducer(state, { type: 'REQUEST', id, nowMs, cooldownMs: COOLDOWN });
}

describe('transitionReducer', () => {
  it('runs a full cycle: idle → fading-out → loading → fading-in → idle', () => {
    let state = request(initialTransitionState);
    expect(state.phase).toBe('fading-out');
    expect(state.activeTransitionId).toBe('lodge-entry');
    expect(isTransitionActive(state)).toBe(true);

    state = transitionReducer(state, { type: 'FADE_OUT_DONE' });
    expect(state.phase).toBe('loading');

    state = transitionReducer(state, { type: 'MAP_READY' });
    expect(state.phase).toBe('fading-in');

    state = transitionReducer(state, { type: 'FADE_IN_DONE', nowMs: 2000 });
    expect(state.phase).toBe('idle');
    expect(state.activeTransitionId).toBeNull();
    expect(state.completedAtMs).toBe(2000);
    expect(isTransitionActive(state)).toBe(false);
  });

  it('rejects duplicate requests in every active phase (held E, double taps)', () => {
    let state = request(initialTransitionState);
    const duringFadeOut = request(state, 'other', 1100);
    expect(duringFadeOut).toBe(state); // unchanged reference: fully ignored

    state = transitionReducer(state, { type: 'FADE_OUT_DONE' });
    expect(request(state, 'other', 1200)).toBe(state);

    state = transitionReducer(state, { type: 'MAP_READY' });
    expect(request(state, 'other', 1300)).toBe(state);
  });

  it('enforces the post-completion cooldown against instant re-entry', () => {
    let state = request(initialTransitionState);
    state = transitionReducer(state, { type: 'FADE_OUT_DONE' });
    state = transitionReducer(state, { type: 'MAP_READY' });
    state = transitionReducer(state, { type: 'FADE_IN_DONE', nowMs: 2000 });

    expect(canRequestTransition(state, 2000 + COOLDOWN - 1, COOLDOWN)).toBe(false);
    expect(request(state, 'lodge-exit', 2000 + COOLDOWN - 1)).toBe(state);

    expect(canRequestTransition(state, 2000 + COOLDOWN, COOLDOWN)).toBe(true);
    expect(request(state, 'lodge-exit', 2000 + COOLDOWN).phase).toBe('fading-out');
  });

  it('ignores out-of-order phase events', () => {
    const idle = initialTransitionState;
    expect(transitionReducer(idle, { type: 'FADE_OUT_DONE' })).toBe(idle);
    expect(transitionReducer(idle, { type: 'MAP_READY' })).toBe(idle);
    expect(transitionReducer(idle, { type: 'FADE_IN_DONE', nowMs: 1 })).toBe(idle);

    const fadingOut = request(idle);
    expect(transitionReducer(fadingOut, { type: 'MAP_READY' })).toBe(fadingOut);
    expect(transitionReducer(fadingOut, { type: 'FADE_IN_DONE', nowMs: 1 })).toBe(fadingOut);
  });

  it('RESET returns to a clean idle state', () => {
    const state = request(initialTransitionState);
    const reset = transitionReducer(state, { type: 'RESET' });
    expect(reset).toEqual(initialTransitionState);
  });
});

describe('resolveTransition', () => {
  const defs: TransitionDef[] = [
    {
      id: 'dawnroot-lodge-entry',
      fromMapId: 'dawnroot-crossing',
      toMapId: 'dawnroot-lodge',
      destinationSpawnId: 'lodge-entry-spawn',
    },
  ];

  it('finds a definition by id and returns null for unknown ids', () => {
    expect(resolveTransition(defs, 'dawnroot-lodge-entry')?.toMapId).toBe('dawnroot-lodge');
    expect(resolveTransition(defs, 'missing')).toBeNull();
  });
});

describe('resolveSpawn', () => {
  const spawns: SpawnMarker[] = [
    { id: 'lodge-entry-spawn', x: 120, y: 150, facing: 'n' },
    { id: 'lodge-outside', x: 384, y: 200, facing: 's' },
  ];
  const fallback = { x: 50, y: 60 };

  it('resolves named destination and return spawns with their facing', () => {
    expect(resolveSpawn(spawns, 'lodge-entry-spawn', fallback)).toMatchObject({
      x: 120,
      y: 150,
      facing: 'n',
    });
    expect(resolveSpawn(spawns, 'lodge-outside', fallback)).toMatchObject({
      x: 384,
      y: 200,
      facing: 's',
    });
  });

  it('falls back to the default spawn facing south for missing/unknown ids', () => {
    expect(resolveSpawn(spawns, undefined, fallback)).toMatchObject({ x: 50, y: 60, facing: 's' });
    expect(resolveSpawn(spawns, 'nope', fallback)).toMatchObject({ x: 50, y: 60, facing: 's' });
  });
});
