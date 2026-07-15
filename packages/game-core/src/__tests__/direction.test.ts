import { describe, expect, it } from 'vitest';
import { octantFromVector, resolveDirection } from '../direction';

describe('octantFromVector', () => {
  it('maps cardinal vectors (screen coordinates, +y down)', () => {
    expect(octantFromVector({ x: 1, y: 0 })).toBe('e');
    expect(octantFromVector({ x: -1, y: 0 })).toBe('w');
    expect(octantFromVector({ x: 0, y: 1 })).toBe('s');
    expect(octantFromVector({ x: 0, y: -1 })).toBe('n');
  });

  it('maps diagonal vectors', () => {
    expect(octantFromVector({ x: 1, y: 1 })).toBe('se');
    expect(octantFromVector({ x: -1, y: 1 })).toBe('sw');
    expect(octantFromVector({ x: 1, y: -1 })).toBe('ne');
    expect(octantFromVector({ x: -1, y: -1 })).toBe('nw');
  });
});

describe('resolveDirection', () => {
  it('keeps the previous direction when movement stops', () => {
    expect(resolveDirection({ x: 0, y: 0 }, 'nw', 10)).toBe('nw');
  });

  it('switches cleanly on a decisive direction change', () => {
    expect(resolveDirection({ x: 0, y: 1 }, 'n', 10)).toBe('s');
  });

  it('does not flicker across an octant boundary within hysteresis', () => {
    // 22.5° is exactly the e/se boundary; a wobble a few degrees past it
    // must not flip the facing away from 'e'.
    const wobble = (26 * Math.PI) / 180;
    const v = { x: Math.cos(wobble), y: Math.sin(wobble) };
    expect(resolveDirection(v, 'e', 10)).toBe('e');
  });

  it('switches once the input clearly leaves the hysteresis window', () => {
    const decisive = (40 * Math.PI) / 180;
    const v = { x: Math.cos(decisive), y: Math.sin(decisive) };
    expect(resolveDirection(v, 'e', 10)).toBe('se');
  });
});
