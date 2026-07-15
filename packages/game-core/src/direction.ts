import type { Vec2 } from './vector';
import { vecLength } from './vector';

/** Eight-direction facing, matching the character sprite architecture. */
export type Direction8 = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export const ALL_DIRECTIONS: readonly Direction8[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

/** Octant centers in screen-space degrees (0° = east, +y down = clockwise). */
const OCTANT_CENTERS: Record<Direction8, number> = {
  e: 0,
  se: 45,
  s: 90,
  sw: 135,
  w: 180,
  nw: 225,
  n: 270,
  ne: 315,
};

function angleDegrees(v: Vec2): number {
  const deg = (Math.atan2(v.y, v.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function angularDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Nearest octant for a non-zero vector (no hysteresis). */
export function octantFromVector(v: Vec2): Direction8 {
  const angle = angleDegrees(v);
  const index = Math.round(angle / 45) % 8;
  const byIndex: Direction8[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
  return byIndex[index]!;
}

/**
 * Resolve the facing direction for a movement vector with hysteresis:
 * the previous direction is kept unless the input has clearly rotated past
 * the octant boundary by `hysteresisDeg`. Prevents rapid direction flicker
 * on near-diagonal analog input. Returns `previous` (unchanged) for
 * zero-length vectors, so the character keeps facing its last direction
 * when movement stops.
 */
export function resolveDirection(v: Vec2, previous: Direction8, hysteresisDeg: number): Direction8 {
  if (vecLength(v) === 0) return previous;
  const candidate = octantFromVector(v);
  if (candidate === previous) return previous;
  const angle = angleDegrees(v);
  const distToPrevious = angularDistance(angle, OCTANT_CENTERS[previous]);
  // Inside previous octant's expanded window → keep previous direction.
  if (distToPrevious <= 22.5 + hysteresisDeg) return previous;
  return candidate;
}
