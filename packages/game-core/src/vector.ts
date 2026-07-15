export interface Vec2 {
  x: number;
  y: number;
}

export const ZERO_VEC: Readonly<Vec2> = Object.freeze({ x: 0, y: 0 });

export function vecLength(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

/** Normalize to unit length; returns {0,0} for zero-length input. */
export function normalizeVec(v: Vec2): Vec2 {
  const len = vecLength(v);
  if (len === 0) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

/** Clamp a vector's magnitude to at most `max` while preserving direction. */
export function clampMagnitude(v: Vec2, max: number): Vec2 {
  const len = vecLength(v);
  if (len <= max || len === 0) return { x: v.x, y: v.y };
  const scale = max / len;
  return { x: v.x * scale, y: v.y * scale };
}

export interface DirectionalKeys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

/**
 * Convert pressed movement keys to a movement vector with normalized
 * diagonals, so pressing two keys never moves the player faster than one.
 * Screen coordinates: +y is down.
 */
export function movementVectorFromKeys(keys: DirectionalKeys): Vec2 {
  const x = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const y = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  return normalizeVec({ x, y });
}

/**
 * Merge keyboard and joystick input into one movement vector.
 * Keyboard dominates when both are active; magnitude never exceeds 1.
 */
export function mergeMovementInput(keyboard: Vec2, joystick: Vec2, deadzone: number): Vec2 {
  const kbLen = vecLength(keyboard);
  if (kbLen > 0) return clampMagnitude(keyboard, 1);
  if (vecLength(joystick) < deadzone) return { x: 0, y: 0 };
  return clampMagnitude(joystick, 1);
}
