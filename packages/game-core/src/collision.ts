import type { Vec2 } from './vector';

/** Axis-aligned rectangle in world pixels; x/y is the top-left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function collidesAny(body: Rect, colliders: readonly Rect[]): boolean {
  for (const c of colliders) {
    if (rectsOverlap(body, c)) return true;
  }
  return false;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Sweep one axis from `start` toward `target` in 1px increments, stopping
 * just before the first colliding position. The fractional remainder is
 * taken only when it is also collision-free. Sweeping every move (instead of
 * testing only the destination) means a large per-frame delta — run speed on
 * a slow frame — can never tunnel through a collider thinner than the step.
 */
function sweepAxis(
  start: number,
  target: number,
  bodyAt: (value: number) => Rect,
  colliders: readonly Rect[],
): number {
  if (target === start) return start;
  const step = Math.sign(target - start);
  let resolved = start;
  for (let value = start + step; (target - value) * step >= 0; value += step) {
    if (collidesAny(bodyAt(value), colliders)) return resolved;
    resolved = value;
  }
  if (resolved !== target && !collidesAny(bodyAt(target), colliders)) {
    return target;
  }
  return resolved;
}

/**
 * Move an AABB body by `delta`, resolving collisions one axis at a time so
 * the body slides along walls instead of sticking, and clamping to `bounds`.
 * Deterministic and side-effect free so it can be unit tested exactly.
 *
 * Returns the new top-left position of the body.
 */
export function moveWithCollision(
  body: Rect,
  delta: Vec2,
  colliders: readonly Rect[],
  bounds: Rect,
): Vec2 {
  const maxX = bounds.x + bounds.w - body.w;
  const maxY = bounds.y + bounds.h - body.h;

  // X axis first.
  const targetX = clamp(body.x + delta.x, bounds.x, maxX);
  const x = sweepAxis(
    body.x,
    targetX,
    (value) => ({ x: value, y: body.y, w: body.w, h: body.h }),
    colliders,
  );

  // Then Y axis, using the resolved X.
  const targetY = clamp(body.y + delta.y, bounds.y, maxY);
  const y = sweepAxis(
    body.y,
    targetY,
    (value) => ({ x, y: value, w: body.w, h: body.h }),
    colliders,
  );

  return { x, y };
}
