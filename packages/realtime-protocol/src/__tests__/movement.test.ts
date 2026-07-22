import { describe, expect, it } from 'vitest';
import type { Rect } from '@pokentara/game-core';
import {
  INPUT_STEP_SECONDS,
  intentVector,
  PLAYER_BODY_H,
  PLAYER_BODY_W,
  stepPlayerMovement,
  type MovementIntent,
  type PlayerMovementState,
} from '../index';

const speeds = { walkSpeed: 52, runSpeed: 76, directionHysteresisDeg: 10 };
const bounds: Rect = { x: 0, y: 0, w: 640, h: 640 };
const idleIntent: MovementIntent = {
  up: false,
  down: false,
  left: false,
  right: false,
  run: false,
};

function at(x: number, y: number): PlayerMovementState {
  return { x, y, facing: 's' };
}

describe('intentVector', () => {
  it('normalizes diagonals to unit length', () => {
    const v = intentVector({ ...idleIntent, right: true, down: true });
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 10);
  });

  it('cancels opposing directions', () => {
    expect(intentVector({ ...idleIntent, left: true, right: true })).toEqual({ x: 0, y: 0 });
    expect(intentVector({ ...idleIntent, up: true, down: true })).toEqual({ x: 0, y: 0 });
  });
});

describe('stepPlayerMovement', () => {
  it('moves exactly walkSpeed × dt when walking straight', () => {
    const result = stepPlayerMovement(
      at(100, 100),
      { ...idleIntent, right: true },
      INPUT_STEP_SECONDS,
      [],
      bounds,
      speeds,
    );
    // The 1px collision sweep quantizes to whole pixels plus remainder.
    expect(result.x).toBeCloseTo(100 + 52 * INPUT_STEP_SECONDS, 5);
    expect(result.y).toBe(100);
    expect(result.facing).toBe('e');
    expect(result.moving).toBe(true);
  });

  it('moves exactly runSpeed × dt when running', () => {
    const result = stepPlayerMovement(
      at(100, 100),
      { ...idleIntent, down: true, run: true },
      INPUT_STEP_SECONDS,
      [],
      bounds,
      speeds,
    );
    expect(result.y).toBeCloseTo(100 + 76 * INPUT_STEP_SECONDS, 5);
    expect(result.facing).toBe('s');
  });

  it('never moves faster diagonally than straight', () => {
    const straight = stepPlayerMovement(
      at(100, 100),
      { ...idleIntent, right: true, run: true },
      INPUT_STEP_SECONDS,
      [],
      bounds,
      speeds,
    );
    const diagonal = stepPlayerMovement(
      at(100, 100),
      { ...idleIntent, right: true, down: true, run: true },
      INPUT_STEP_SECONDS,
      [],
      bounds,
      speeds,
    );
    const straightDist = Math.hypot(straight.x - 100, straight.y - 100);
    const diagonalDist = Math.hypot(diagonal.x - 100, diagonal.y - 100);
    expect(diagonalDist).toBeLessThanOrEqual(straightDist + 1e-9);
  });

  it('does not move on idle intent and keeps facing', () => {
    const result = stepPlayerMovement(
      at(50, 50),
      idleIntent,
      INPUT_STEP_SECONDS,
      [],
      bounds,
      speeds,
    );
    expect(result).toEqual({ x: 50, y: 50, facing: 's', moving: false });
  });

  it('stops at colliders', () => {
    const wall: Rect = { x: 110, y: 0, w: 10, h: 640 };
    let state = at(100, 100);
    for (let i = 0; i < 100; i += 1) {
      state = stepPlayerMovement(
        state,
        { ...idleIntent, right: true, run: true },
        INPUT_STEP_SECONDS,
        [wall],
        bounds,
        speeds,
      );
    }
    // Body right edge (x + w/2) may reach the wall's left edge but not pass.
    expect(state.x + PLAYER_BODY_W / 2).toBeLessThanOrEqual(110);
    expect(state.x + PLAYER_BODY_W / 2).toBeGreaterThan(108);
  });

  it('clamps to world bounds', () => {
    let state = at(5, 5);
    for (let i = 0; i < 50; i += 1) {
      state = stepPlayerMovement(
        state,
        { ...idleIntent, up: true, left: true, run: true },
        INPUT_STEP_SECONDS,
        [],
        bounds,
        speeds,
      );
    }
    expect(state.x).toBe(PLAYER_BODY_W / 2);
    expect(state.y).toBe(PLAYER_BODY_H);
  });

  it('is deterministic: same inputs produce identical trajectories', () => {
    const script: MovementIntent[] = [
      { ...idleIntent, right: true },
      { ...idleIntent, right: true, down: true },
      { ...idleIntent, down: true, run: true },
      { ...idleIntent, left: true },
      idleIntent,
      { ...idleIntent, up: true, run: true },
    ];
    const obstacles: Rect[] = [{ x: 120, y: 90, w: 16, h: 16 }];
    const runOnce = () => {
      let state = at(100, 100);
      const track: Array<{ x: number; y: number; facing: string }> = [];
      for (let i = 0; i < 40; i += 1) {
        state = stepPlayerMovement(
          state,
          script[i % script.length]!,
          INPUT_STEP_SECONDS,
          obstacles,
          bounds,
          speeds,
        );
        track.push({ x: state.x, y: state.y, facing: state.facing });
      }
      return track;
    };
    expect(runOnce()).toEqual(runOnce());
  });
});
