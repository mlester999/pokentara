import type { Vec2 } from './vector';
import { vecLength } from './vector';

/** Locomotion mode for a moving player. Idle is represented by a zero vector. */
export type MovementMode = 'walk' | 'run';

export interface RunStateInput {
  /** Keyboard movement vector (already normalized); non-zero means keys drive. */
  keyboardVector: Vec2;
  /** True while either Shift key is held. */
  runKeyHeld: boolean;
  /** Raw joystick magnitude in [0, 1]. */
  joystickMagnitude: number;
  /** Whether the previous frame was running (for joystick hysteresis). */
  wasRunning: boolean;
  /** Joystick magnitude that engages running. */
  enterThreshold: number;
  /** Running persists until magnitude drops below this. */
  exitThreshold: number;
  /** Joystick magnitudes below this produce no movement at all. */
  deadzone: number;
}

/**
 * Resolve whether the player is running this frame.
 *
 * Keyboard input is authoritative when present: hold-to-run via Shift, never
 * a toggle. Joystick input uses magnitude hysteresis — running engages at
 * `enterThreshold` and only disengages below `exitThreshold`, so analog
 * wobble near the boundary cannot flicker between walk and run. When there
 * is no effective movement input the run state always resets to false.
 */
export function resolveRunState(input: RunStateInput): boolean {
  const keyboardActive = vecLength(input.keyboardVector) > 0;
  if (keyboardActive) return input.runKeyHeld;

  const magnitude = input.joystickMagnitude;
  if (magnitude < input.deadzone) return false;
  if (input.wasRunning) return magnitude >= input.exitThreshold;
  return magnitude >= input.enterThreshold;
}

export interface MovementSpeeds {
  walkSpeed: number;
  runSpeed: number;
}

/** Speed in world pixels per second for the resolved mode. */
export function speedForMode(running: boolean, speeds: MovementSpeeds): number {
  return running ? speeds.runSpeed : speeds.walkSpeed;
}

/**
 * Animation playback multiplier relative to the run-rate base animation.
 * While walking, the shared walk-cycle frames play at the slower walk rate;
 * analog joystick input below full deflection eases the cadence down further
 * (floored so footwork never looks frozen). Changing only the time scale —
 * never the animation key — is what keeps walk↔run transitions seamless.
 */
export function animationTimeScale(
  running: boolean,
  magnitude: number,
  walkAnimationRate: number,
  runAnimationRate: number,
): number {
  if (running) return 1;
  const base = walkAnimationRate / runAnimationRate;
  const analog = Math.max(0.6, Math.min(1, magnitude));
  return base * analog;
}
