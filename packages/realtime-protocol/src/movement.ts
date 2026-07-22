/**
 * The ONE shared movement-step implementation. The authoritative server
 * simulates every accepted input through this function, and the client
 * predicts (and re-predicts during reconciliation) through the exact same
 * function with the exact same fixed dt — which is what makes prediction
 * deterministic instead of approximately-close.
 *
 * Speeds are passed in by callers from @pokentara/config's gameConfig (walk
 * 52 px/s, run 76 px/s); the client cannot influence them because the
 * server never reads speed off the wire.
 */
import type { Direction8, Rect, Vec2 } from '@pokentara/game-core';
import { moveWithCollision, resolveDirection } from '@pokentara/game-core';

/** Player collision body in world pixels, anchored at the feet center. */
export const PLAYER_BODY_W = 10;
export const PLAYER_BODY_H = 6;

export interface MovementIntent {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  run: boolean;
}

export interface MovementSpeeds {
  walkSpeed: number;
  runSpeed: number;
  /** Degrees of facing hysteresis (gameConfig.movement.directionHysteresisDeg). */
  directionHysteresisDeg: number;
}

export interface PlayerMovementState {
  /** Feet position in world pixels (sprite origin 0.5, 1). */
  x: number;
  y: number;
  facing: Direction8;
}

/** Normalized movement vector for an 8-way intent (diagonals are unit length). */
export function intentVector(intent: MovementIntent): Vec2 {
  const x = (intent.right ? 1 : 0) - (intent.left ? 1 : 0);
  const y = (intent.down ? 1 : 0) - (intent.up ? 1 : 0);
  if (x === 0 && y === 0) return { x: 0, y: 0 };
  const length = Math.hypot(x, y);
  return { x: x / length, y: y / length };
}

export interface StepResult extends PlayerMovementState {
  moving: boolean;
}

/**
 * Advance one player by one fixed input step. Pure and deterministic:
 * identical inputs against identical colliders always produce identical
 * output on server and client.
 */
export function stepPlayerMovement(
  state: PlayerMovementState,
  intent: MovementIntent,
  dtSeconds: number,
  colliders: readonly Rect[],
  bounds: Rect,
  speeds: MovementSpeeds,
): StepResult {
  const vector = intentVector(intent);
  if (vector.x === 0 && vector.y === 0) {
    return { x: state.x, y: state.y, facing: state.facing, moving: false };
  }
  const speed = intent.run ? speeds.runSpeed : speeds.walkSpeed;
  const delta = { x: vector.x * speed * dtSeconds, y: vector.y * speed * dtSeconds };
  const body: Rect = {
    x: state.x - PLAYER_BODY_W / 2,
    y: state.y - PLAYER_BODY_H,
    w: PLAYER_BODY_W,
    h: PLAYER_BODY_H,
  };
  const next = moveWithCollision(body, delta, colliders, bounds);
  const facing = resolveDirection(vector, state.facing, speeds.directionHysteresisDeg);
  return {
    x: next.x + PLAYER_BODY_W / 2,
    y: next.y + PLAYER_BODY_H,
    facing,
    moving: true,
  };
}
