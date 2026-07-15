import { describe, expect, it } from 'vitest';
import {
  clampMagnitude,
  mergeMovementInput,
  movementVectorFromKeys,
  normalizeVec,
  vecLength,
} from '../vector';

describe('normalizeVec', () => {
  it('returns zero vector for zero input', () => {
    expect(normalizeVec({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('normalizes to unit length', () => {
    const v = normalizeVec({ x: 3, y: 4 });
    expect(vecLength(v)).toBeCloseTo(1);
    expect(v.x).toBeCloseTo(0.6);
    expect(v.y).toBeCloseTo(0.8);
  });
});

describe('movementVectorFromKeys', () => {
  it('maps single keys to cardinal unit vectors', () => {
    expect(movementVectorFromKeys({ up: false, down: false, left: false, right: true })).toEqual({
      x: 1,
      y: 0,
    });
    expect(movementVectorFromKeys({ up: true, down: false, left: false, right: false })).toEqual({
      x: 0,
      y: -1,
    });
  });

  it('normalizes diagonals so they are never faster than cardinals', () => {
    const diagonal = movementVectorFromKeys({ up: true, down: false, left: false, right: true });
    expect(vecLength(diagonal)).toBeCloseTo(1);
    expect(diagonal.x).toBeCloseTo(Math.SQRT1_2);
    expect(diagonal.y).toBeCloseTo(-Math.SQRT1_2);
  });

  it('cancels opposing keys', () => {
    expect(movementVectorFromKeys({ up: true, down: true, left: true, right: true })).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe('clampMagnitude', () => {
  it('leaves short vectors untouched', () => {
    expect(clampMagnitude({ x: 0.3, y: 0 }, 1)).toEqual({ x: 0.3, y: 0 });
  });

  it('clamps long vectors while preserving direction', () => {
    const v = clampMagnitude({ x: 3, y: 4 }, 1);
    expect(vecLength(v)).toBeCloseTo(1);
    expect(v.x / v.y).toBeCloseTo(3 / 4);
  });
});

describe('mergeMovementInput', () => {
  it('prefers keyboard when both inputs are active', () => {
    const merged = mergeMovementInput({ x: 1, y: 0 }, { x: 0, y: 1 }, 0.25);
    expect(merged).toEqual({ x: 1, y: 0 });
  });

  it('ignores joystick input inside the deadzone', () => {
    expect(mergeMovementInput({ x: 0, y: 0 }, { x: 0.1, y: 0.1 }, 0.25)).toEqual({ x: 0, y: 0 });
  });

  it('passes analog joystick magnitude through above the deadzone', () => {
    const merged = mergeMovementInput({ x: 0, y: 0 }, { x: 0.6, y: 0 }, 0.25);
    expect(merged).toEqual({ x: 0.6, y: 0 });
  });
});
