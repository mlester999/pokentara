import { describe, expect, it } from 'vitest';
import type { Rect } from '@pokentara/game-core';
import {
  INPUT_STEP_SECONDS,
  LocalPredictor,
  RECONCILE_SNAP_THRESHOLD_PX,
  stepPlayerMovement,
  type MovementIntent,
  type PlayerMovementState,
} from '../index';

const speeds = { walkSpeed: 52, runSpeed: 76, directionHysteresisDeg: 10 };
const bounds: Rect = { x: 0, y: 0, w: 640, h: 640 };
const idle: MovementIntent = { up: false, down: false, left: false, right: false, run: false };
const right: MovementIntent = { ...idle, right: true };

function makePredictor(start: PlayerMovementState = { x: 100, y: 100, facing: 's' }) {
  return new LocalPredictor(start, [], bounds, speeds);
}

describe('LocalPredictor', () => {
  it('moves immediately on local input (no round trip)', () => {
    const predictor = makePredictor();
    const { state } = predictor.applyLocalInput(right);
    expect(state.x).toBeGreaterThan(100);
    expect(state.facing).toBe('e');
  });

  it('assigns monotonically increasing sequence numbers', () => {
    const predictor = makePredictor();
    expect(predictor.applyLocalInput(right).seq).toBe(1);
    expect(predictor.applyLocalInput(right).seq).toBe(2);
    expect(predictor.applyLocalInput(idle).seq).toBe(3);
  });

  it('a mid-connection rebuild continues the connection sequence', () => {
    // Map-transition scene restarts rebuild the predictor while the server
    // keeps its per-connection sequence tracking: restarting at 1 would
    // make the server drop every subsequent input as stale.
    const rebuilt = new LocalPredictor({ x: 120, y: 150, facing: 'n' }, [], bounds, speeds, 188);
    expect(rebuilt.applyLocalInput(right).seq).toBe(188);
    expect(rebuilt.applyLocalInput(right).seq).toBe(189);
  });

  it('reconciliation is exact for an honest client: zero correction', () => {
    const predictor = makePredictor();
    const inputs = [right, right, { ...right, run: true }, { ...idle, down: true }];
    for (const intent of inputs) predictor.applyLocalInput(intent);

    // Server processed the first two inputs; simulate its authority.
    let serverState: PlayerMovementState = { x: 100, y: 100, facing: 's' };
    for (const intent of inputs.slice(0, 2)) {
      const result = stepPlayerMovement(
        serverState,
        intent,
        INPUT_STEP_SECONDS,
        [],
        bounds,
        speeds,
      );
      serverState = { x: result.x, y: result.y, facing: result.facing };
    }

    const outcome = predictor.reconcile(serverState, 2);
    expect(outcome.correctionDistance).toBeCloseTo(0, 10);
    expect(outcome.snapped).toBe(false);
    expect(predictor.pendingCount).toBe(2);
  });

  it('drops acknowledged inputs from the pending buffer', () => {
    const predictor = makePredictor();
    for (let i = 0; i < 5; i += 1) predictor.applyLocalInput(right);
    predictor.reconcile({ x: 100, y: 100, facing: 's' }, 3);
    expect(predictor.pendingCount).toBe(2);
    predictor.reconcile({ x: 100, y: 100, facing: 's' }, 5);
    expect(predictor.pendingCount).toBe(0);
  });

  it('replays unacknowledged inputs on top of the server state', () => {
    const predictor = makePredictor();
    predictor.applyLocalInput(right);
    predictor.applyLocalInput(right);
    // Server says the player is somewhere slightly different after seq 1.
    const serverState: PlayerMovementState = { x: 101, y: 100, facing: 'e' };
    const outcome = predictor.reconcile(serverState, 1);
    // Replay = server state + one right-step.
    const expected = stepPlayerMovement(serverState, right, INPUT_STEP_SECONDS, [], bounds, speeds);
    expect(outcome.state.x).toBeCloseTo(expected.x, 10);
  });

  it('flags large divergence as a snap, small as smooth', () => {
    const predictor = makePredictor();
    predictor.applyLocalInput(right);
    const small = predictor.reconcile({ x: 100.5, y: 100, facing: 's' }, 1);
    expect(small.snapped).toBe(false);

    const predictor2 = makePredictor();
    predictor2.applyLocalInput(right);
    const far = predictor2.reconcile(
      { x: 100 + RECONCILE_SNAP_THRESHOLD_PX + 50, y: 100, facing: 's' },
      1,
    );
    expect(far.snapped).toBe(true);
  });

  it('prediction respects collision exactly like the server', () => {
    const wall: Rect = { x: 110, y: 0, w: 10, h: 640 };
    const predictor = new LocalPredictor({ x: 100, y: 100, facing: 's' }, [wall], bounds, speeds);
    for (let i = 0; i < 60; i += 1) predictor.applyLocalInput({ ...right, run: true });
    expect(predictor.current.x + 5).toBeLessThanOrEqual(110);
  });

  it('reset clears pending inputs and can restart the sequence', () => {
    const predictor = makePredictor();
    predictor.applyLocalInput(right);
    predictor.applyLocalInput(right);
    predictor.reset({ x: 50, y: 60, facing: 'n' });
    expect(predictor.pendingCount).toBe(0);
    expect(predictor.current).toEqual({ x: 50, y: 60, facing: 'n' });
    // Same connection: sequence keeps counting.
    expect(predictor.applyLocalInput(right).seq).toBe(3);

    predictor.reset({ x: 50, y: 60, facing: 'n' }, undefined, true);
    expect(predictor.applyLocalInput(right).seq).toBe(1);
  });
});
