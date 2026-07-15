import { describe, expect, it } from 'vitest';
import { computeCameraBounds, computeIntegerZoom } from '../camera';

const WORLD_W = 768;
const WORLD_H = 640;

describe('computeIntegerZoom', () => {
  it('picks a zoom that covers a desktop viewport', () => {
    // 1920/768 = 2.5 → needs 3× so the camera never shows outside the world.
    expect(computeIntegerZoom(1920, 1080, WORLD_W, WORLD_H, 2, 4)).toBe(3);
  });

  it('respects the minimum zoom on small phones', () => {
    expect(computeIntegerZoom(390, 844, WORLD_W, WORLD_H, 2, 4)).toBe(2);
  });

  it('handles tablets', () => {
    expect(computeIntegerZoom(1024, 768, WORLD_W, WORLD_H, 2, 4)).toBe(2);
  });

  it('clamps to the maximum zoom on very large displays', () => {
    expect(computeIntegerZoom(5120, 2880, WORLD_W, WORLD_H, 2, 4)).toBe(4);
  });

  it('always returns an integer', () => {
    for (const [w, h] of [
      [1440, 900],
      [932, 430],
      [820, 1180],
    ] as const) {
      const zoom = computeIntegerZoom(w, h, WORLD_W, WORLD_H, 2, 4);
      expect(Number.isInteger(zoom)).toBe(true);
    }
  });
});

describe('computeCameraBounds', () => {
  it('clamps to the world edges when the world is larger than the view', () => {
    expect(computeCameraBounds(1920, 1080, 3, WORLD_W, WORLD_H)).toEqual({
      x: 0,
      y: 0,
      w: WORLD_W,
      h: WORLD_H,
    });
  });

  it('centers a small interior when the visible area exceeds the map', () => {
    // 1920×1080 at 4× shows 480×270; a 240×176 room centers on both axes.
    const bounds = computeCameraBounds(1920, 1080, 4, 240, 176);
    expect(bounds.x).toBeCloseTo(-(480 - 240) / 2);
    expect(bounds.y).toBeCloseTo(-(270 - 176) / 2);
    expect(bounds.w).toBe(480);
    expect(bounds.h).toBe(270);
  });

  it('centers only the axis that is smaller than the view', () => {
    // Visible 480×270 vs world 600×176: clamp x, center y.
    const bounds = computeCameraBounds(1920, 1080, 4, 600, 176);
    expect(bounds.x).toBe(0);
    expect(bounds.w).toBe(600);
    expect(bounds.y).toBeCloseTo(-(270 - 176) / 2);
    expect(bounds.h).toBe(270);
  });
});
