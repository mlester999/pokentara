/**
 * Remote-player interpolation: snapshots arrive at 10 Hz, rendering runs
 * at 60 — remote avatars render a short, fixed delay in the past and move
 * along the line between buffered authoritative samples instead of
 * teleporting snapshot-to-snapshot.
 *
 * Pure data structure, no timers, no rendering — the scene asks it
 * "where was this player at render time T" every frame.
 */
import type { Direction8 } from '@pokentara/game-core';

export interface RemoteSample {
  /** Server receipt time on the CLIENT clock (ms). */
  at: number;
  x: number;
  y: number;
  facing: Direction8;
  moving: boolean;
  running: boolean;
}

export interface InterpolatedState {
  x: number;
  y: number;
  facing: Direction8;
  moving: boolean;
  running: boolean;
  /** True when the underlying segment was a teleport (no lerp applied). */
  teleported: boolean;
}

/** Segment jumps beyond this are treated as teleports, not glides. */
export const TELEPORT_DISTANCE_PX = 64;

const MAX_SAMPLES = 30;

export class RemoteInterpolationBuffer {
  private samples: RemoteSample[] = [];

  push(sample: RemoteSample): void {
    const last = this.samples[this.samples.length - 1];
    // Ignore out-of-order or duplicate-time samples.
    if (last && sample.at <= last.at) return;
    this.samples.push(sample);
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
  }

  get latest(): RemoteSample | null {
    return this.samples[this.samples.length - 1] ?? null;
  }

  /** True when no fresh sample has arrived for `timeoutMs`. */
  isStale(nowMs: number, timeoutMs: number): boolean {
    const last = this.latest;
    return last === null || nowMs - last.at > timeoutMs;
  }

  /**
   * State at `renderTimeMs` (typically now - INTERPOLATION_DELAY_MS).
   * Before the first sample: the first sample. Past the last sample: the
   * last sample held in place with moving forced off (no extrapolation —
   * a stalled feed freezes rather than drifts).
   */
  sampleAt(renderTimeMs: number): InterpolatedState | null {
    if (this.samples.length === 0) return null;
    const first = this.samples[0]!;
    if (renderTimeMs <= first.at) {
      return { ...stateOf(first), teleported: false };
    }
    const last = this.samples[this.samples.length - 1]!;
    if (renderTimeMs >= last.at) {
      return { ...stateOf(last), moving: false, teleported: false };
    }
    let before = first;
    let after = last;
    for (let i = 1; i < this.samples.length; i += 1) {
      if (this.samples[i]!.at >= renderTimeMs) {
        before = this.samples[i - 1]!;
        after = this.samples[i]!;
        break;
      }
    }
    const segment = Math.hypot(after.x - before.x, after.y - before.y);
    if (segment > TELEPORT_DISTANCE_PX) {
      // Teleport (map spawn, correction): jump to the newer side.
      return { ...stateOf(after), teleported: true };
    }
    const span = after.at - before.at;
    const t = span > 0 ? (renderTimeMs - before.at) / span : 1;
    return {
      x: before.x + (after.x - before.x) * t,
      y: before.y + (after.y - before.y) * t,
      // Facing and animation state come from the newer authoritative side.
      facing: after.facing,
      moving: after.moving || segment > 0.01,
      running: after.running,
      teleported: false,
    };
  }

  clear(): void {
    this.samples = [];
  }
}

function stateOf(sample: RemoteSample): Omit<InterpolatedState, 'teleported'> {
  return {
    x: sample.x,
    y: sample.y,
    facing: sample.facing,
    moving: sample.moving,
    running: sample.running,
  };
}
