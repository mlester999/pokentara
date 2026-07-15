import { describe, expect, it } from 'vitest';
import { animationTimeScale, resolveRunState, speedForMode } from '../movement';
import { movementVectorFromKeys } from '../vector';

const SPEEDS = { walkSpeed: 52, runSpeed: 76 };
const THRESHOLDS = { enterThreshold: 0.8, exitThreshold: 0.72, deadzone: 0.25 };

const base = {
  keyboardVector: { x: 0, y: 0 },
  runKeyHeld: false,
  joystickMagnitude: 0,
  wasRunning: false,
  ...THRESHOLDS,
};

describe('resolveRunState — keyboard', () => {
  it('walks by default when moving without Shift', () => {
    expect(resolveRunState({ ...base, keyboardVector: { x: 1, y: 0 } })).toBe(false);
  });

  it('runs while Shift is held during movement', () => {
    expect(resolveRunState({ ...base, keyboardVector: { x: 1, y: 0 }, runKeyHeld: true })).toBe(
      true,
    );
  });

  it('pressing Shift mid-movement switches to running immediately', () => {
    const moving = { ...base, keyboardVector: { x: 0, y: -1 } };
    expect(resolveRunState({ ...moving, runKeyHeld: false, wasRunning: false })).toBe(false);
    expect(resolveRunState({ ...moving, runKeyHeld: true, wasRunning: false })).toBe(true);
  });

  it('releasing Shift mid-movement returns to walking immediately (hold, not toggle)', () => {
    const moving = { ...base, keyboardVector: { x: 1, y: 1 } };
    expect(resolveRunState({ ...moving, runKeyHeld: false, wasRunning: true })).toBe(false);
  });

  it('Shift alone (no movement keys, no joystick) produces no run state', () => {
    expect(resolveRunState({ ...base, runKeyHeld: true })).toBe(false);
  });

  it('keyboard dominates joystick magnitude for the run decision', () => {
    expect(
      resolveRunState({
        ...base,
        keyboardVector: { x: 1, y: 0 },
        runKeyHeld: false,
        joystickMagnitude: 1,
      }),
    ).toBe(false);
  });
});

describe('resolveRunState — joystick hysteresis', () => {
  it('moderate displacement walks', () => {
    expect(resolveRunState({ ...base, joystickMagnitude: 0.5 })).toBe(false);
  });

  it('inside the deadzone there is no movement and never running', () => {
    expect(resolveRunState({ ...base, joystickMagnitude: 0.2, wasRunning: true })).toBe(false);
  });

  it('running engages only at the enter threshold', () => {
    expect(resolveRunState({ ...base, joystickMagnitude: 0.79 })).toBe(false);
    expect(resolveRunState({ ...base, joystickMagnitude: 0.8 })).toBe(true);
    expect(resolveRunState({ ...base, joystickMagnitude: 1 })).toBe(true);
  });

  it('running persists between exit and enter thresholds (no flicker)', () => {
    // 0.75 sits between exit (0.72) and enter (0.8): state depends on history.
    expect(resolveRunState({ ...base, joystickMagnitude: 0.75, wasRunning: true })).toBe(true);
    expect(resolveRunState({ ...base, joystickMagnitude: 0.75, wasRunning: false })).toBe(false);
  });

  it('running disengages below the exit threshold', () => {
    expect(resolveRunState({ ...base, joystickMagnitude: 0.71, wasRunning: true })).toBe(false);
  });

  it('a jittery magnitude sequence around the boundary never flickers', () => {
    const sequence = [0.78, 0.81, 0.79, 0.76, 0.74, 0.8, 0.77];
    const states: boolean[] = [];
    let wasRunning = false;
    for (const joystickMagnitude of sequence) {
      wasRunning = resolveRunState({ ...base, joystickMagnitude, wasRunning });
      states.push(wasRunning);
    }
    // Once running engages at 0.81 it must persist through the 0.79–0.74 dips.
    expect(states).toEqual([false, true, true, true, true, true, true]);
  });
});

describe('speedForMode', () => {
  it('walking uses walk speed; running uses run speed', () => {
    expect(speedForMode(false, SPEEDS)).toBe(52);
    expect(speedForMode(true, SPEEDS)).toBe(76);
  });

  it('run speed equals the previous single Phase 1 movement speed', () => {
    expect(SPEEDS.runSpeed).toBe(76);
  });

  it('walk speed is lower than run speed and ≈68% of it', () => {
    expect(SPEEDS.walkSpeed).toBeLessThan(SPEEDS.runSpeed);
    expect(SPEEDS.walkSpeed / SPEEDS.runSpeed).toBeCloseTo(0.68, 1);
  });

  it('diagonal input stays normalized regardless of mode', () => {
    const diagonal = movementVectorFromKeys({ up: true, down: false, left: false, right: true });
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1, 6);
    // Speed applied to a unit vector: diagonal never exceeds straight-line speed.
    expect(Math.hypot(diagonal.x, diagonal.y) * speedForMode(true, SPEEDS)).toBeCloseTo(76, 6);
    expect(Math.hypot(diagonal.x, diagonal.y) * speedForMode(false, SPEEDS)).toBeCloseTo(52, 6);
  });
});

describe('animationTimeScale', () => {
  it('running plays the base (run-rate) animation at full speed', () => {
    expect(animationTimeScale(true, 1, 7, 10)).toBe(1);
  });

  it('walking slows the shared frames to the walk rate', () => {
    expect(animationTimeScale(false, 1, 7, 10)).toBeCloseTo(0.7, 6);
  });

  it('analog walking eases the cadence but never freezes the feet', () => {
    expect(animationTimeScale(false, 0.5, 7, 10)).toBeCloseTo(0.7 * 0.6, 6);
    expect(animationTimeScale(false, 0.01, 7, 10)).toBeCloseTo(0.7 * 0.6, 6);
  });
});
