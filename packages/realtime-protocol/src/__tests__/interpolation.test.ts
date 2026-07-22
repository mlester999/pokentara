import { describe, expect, it } from 'vitest';
import { RemoteInterpolationBuffer, TELEPORT_DISTANCE_PX, type RemoteSample } from '../index';

function sample(at: number, x: number, y: number, extra: Partial<RemoteSample> = {}): RemoteSample {
  return { at, x, y, facing: 's', moving: true, running: false, ...extra };
}

describe('RemoteInterpolationBuffer', () => {
  it('interpolates linearly between two samples', () => {
    const buffer = new RemoteInterpolationBuffer();
    buffer.push(sample(1000, 100, 100));
    buffer.push(sample(1100, 110, 100));
    const mid = buffer.sampleAt(1050)!;
    expect(mid.x).toBeCloseTo(105, 10);
    expect(mid.y).toBe(100);
    expect(mid.moving).toBe(true);
    expect(mid.teleported).toBe(false);
  });

  it('holds the first sample before the buffer starts', () => {
    const buffer = new RemoteInterpolationBuffer();
    buffer.push(sample(1000, 100, 100));
    buffer.push(sample(1100, 120, 100));
    expect(buffer.sampleAt(900)!.x).toBe(100);
  });

  it('freezes (never extrapolates) past the newest sample', () => {
    const buffer = new RemoteInterpolationBuffer();
    buffer.push(sample(1000, 100, 100));
    buffer.push(sample(1100, 120, 100, { moving: true }));
    const beyond = buffer.sampleAt(2000)!;
    expect(beyond.x).toBe(120);
    expect(beyond.moving).toBe(false);
  });

  it('detects teleports and jumps instead of gliding', () => {
    const buffer = new RemoteInterpolationBuffer();
    buffer.push(sample(1000, 100, 100));
    buffer.push(sample(1100, 100 + TELEPORT_DISTANCE_PX + 40, 100));
    const mid = buffer.sampleAt(1050)!;
    expect(mid.teleported).toBe(true);
    expect(mid.x).toBe(100 + TELEPORT_DISTANCE_PX + 40);
  });

  it('ignores out-of-order samples', () => {
    const buffer = new RemoteInterpolationBuffer();
    buffer.push(sample(1000, 100, 100));
    buffer.push(sample(1100, 110, 100));
    buffer.push(sample(1050, 999, 999));
    expect(buffer.sampleAt(1050)!.x).toBeCloseTo(105, 10);
  });

  it('reports staleness for silent players', () => {
    const buffer = new RemoteInterpolationBuffer();
    expect(buffer.isStale(5000, 1000)).toBe(true);
    buffer.push(sample(4500, 1, 1));
    expect(buffer.isStale(5000, 1000)).toBe(false);
    expect(buffer.isStale(6000, 1000)).toBe(true);
  });

  it('takes facing and animation state from the newer sample', () => {
    const buffer = new RemoteInterpolationBuffer();
    buffer.push(sample(1000, 100, 100, { facing: 's', running: false }));
    buffer.push(sample(1100, 104, 100, { facing: 'e', running: true }));
    const mid = buffer.sampleAt(1050)!;
    expect(mid.facing).toBe('e');
    expect(mid.running).toBe(true);
  });

  it('bounds its memory', () => {
    const buffer = new RemoteInterpolationBuffer();
    for (let i = 0; i < 500; i += 1) {
      buffer.push(sample(1000 + i * 100, i, 0));
    }
    // Old samples are gone: asking for early times returns the oldest kept.
    const early = buffer.sampleAt(0)!;
    expect(early.x).toBeGreaterThan(400);
  });
});
