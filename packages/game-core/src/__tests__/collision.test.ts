import { describe, expect, it } from 'vitest';
import { moveWithCollision, rectsOverlap } from '../collision';

const bounds = { x: 0, y: 0, w: 200, h: 200 };

describe('rectsOverlap', () => {
  it('detects overlap and separation', () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
    expect(rectsOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });
});

describe('moveWithCollision', () => {
  it('moves freely with no colliders', () => {
    const next = moveWithCollision({ x: 50, y: 50, w: 10, h: 8 }, { x: 3, y: -2 }, [], bounds);
    expect(next).toEqual({ x: 53, y: 48 });
  });

  it('clamps to world bounds', () => {
    const next = moveWithCollision({ x: 1, y: 1, w: 10, h: 8 }, { x: -5, y: -5 }, [], bounds);
    expect(next).toEqual({ x: 0, y: 0 });
    const far = moveWithCollision({ x: 189, y: 191, w: 10, h: 8 }, { x: 50, y: 50 }, [], bounds);
    expect(far).toEqual({ x: 190, y: 192 });
  });

  it('stops at a wall on the X axis', () => {
    const wall = { x: 60, y: 0, w: 10, h: 200 };
    const next = moveWithCollision({ x: 45, y: 50, w: 10, h: 8 }, { x: 10, y: 0 }, [wall], bounds);
    // Body right edge may reach 60 but not pass into the wall.
    expect(next.x).toBeLessThanOrEqual(50);
    expect(next.y).toBe(50);
    expect(rectsOverlap({ ...next, w: 10, h: 8 }, wall)).toBe(false);
  });

  it('slides along a wall when moving diagonally into it', () => {
    const wall = { x: 60, y: 0, w: 10, h: 200 };
    const next = moveWithCollision({ x: 50, y: 50, w: 10, h: 8 }, { x: 4, y: 4 }, [wall], bounds);
    // X is blocked (already touching), Y still advances → wall slide.
    expect(next.x).toBe(50);
    expect(next.y).toBe(54);
  });

  it('never tunnels through a thin collider', () => {
    const thin = { x: 80, y: 0, w: 2, h: 200 };
    const next = moveWithCollision({ x: 64, y: 50, w: 10, h: 8 }, { x: 12, y: 0 }, [thin], bounds);
    expect(rectsOverlap({ ...next, w: 10, h: 8 }, thin)).toBe(false);
    // Comes to rest flush against the wall (right edge at x=80).
    expect(next.x).toBe(70);
  });

  it('never skips past a thin collider even when the destination is beyond it', () => {
    // Run speed on a slow frame: the whole delta clears the 2px wall, so a
    // destination-only check would tunnel. The swept move must stop at it.
    const thin = { x: 80, y: 0, w: 2, h: 200 };
    const next = moveWithCollision({ x: 64, y: 50, w: 10, h: 8 }, { x: 30, y: 0 }, [thin], bounds);
    expect(next.x).toBe(70);
    const down = moveWithCollision(
      { x: 100, y: 10, w: 10, h: 8 },
      { x: 0, y: 40 },
      [{ x: 90, y: 40, w: 30, h: 3 }],
      bounds,
    );
    expect(down.y).toBe(32);
  });

  it('reaches fractional targets exactly when the path is clear', () => {
    const next = moveWithCollision(
      { x: 50.25, y: 50, w: 10, h: 8 },
      { x: 2.5, y: -1.2 },
      [],
      bounds,
    );
    expect(next.x).toBeCloseTo(52.75, 6);
    expect(next.y).toBeCloseTo(48.8, 6);
  });
});
