/**
 * Human-atlas manifest: frame geometry, animation frame counts, sheet
 * layout and the canonical-facing/mirror map. One source of truth for the
 * generator, the game, the creator preview and the tests.
 */
import type { Direction8 } from '@pokentara/game-core';

/** Authored source frame size. Twice the Phase 1 frame in each axis. */
export const ATLAS_FRAME_W = 32;
export const ATLAS_FRAME_H = 40;

/**
 * World display scale. Sprites render at 32×40 × 0.5 = 16×20 world pixels —
 * exactly the Phase 1 footprint, so apparent character scale, camera framing
 * and the collision relationship are unchanged while the authored art has
 * four times the pixels. At the even integer camera zooms (2 and 4) each
 * authored pixel maps to exactly 1 or 2 device pixels.
 */
export const ATLAS_DISPLAY_SCALE = 0.5;

/**
 * Ground anchor shared by every frame: the midpoint between the feet sits on
 * the frame's vertical centerline, and planted feet rest on the last row.
 * With a sprite origin of (0.5, 1) the frame bottom is the world position.
 */
export const ATLAS_ANCHOR_X = ATLAS_FRAME_W / 2;
export const ATLAS_GROUND_Y = ATLAS_FRAME_H;

export type AtlasAnimation = 'idle' | 'walk' | 'run';

export const ATLAS_FRAME_COUNTS: Readonly<Record<AtlasAnimation, number>> = {
  idle: 2,
  walk: 4,
  run: 4,
};

/** Sheet column of an animation frame (idle 0–1, walk 2–5, run 6–9). */
export function sheetColumn(animation: AtlasAnimation, frame: number): number {
  const count = ATLAS_FRAME_COUNTS[animation];
  if (!Number.isInteger(frame) || frame < 0 || frame >= count) {
    throw new Error(`Atlas: ${animation} has ${count} frames, requested frame ${frame}`);
  }
  return animation === 'idle' ? frame : animation === 'walk' ? 2 + frame : 6 + frame;
}

export const ATLAS_SHEET_COLS =
  ATLAS_FRAME_COUNTS.idle + ATLAS_FRAME_COUNTS.walk + ATLAS_FRAME_COUNTS.run;

/**
 * The five hand-authored body orientations. Every other direction is an
 * exact whole-frame mirror of its canonical partner — never a reused
 * cardinal body.
 */
export type CanonicalFacing = 's' | 'se' | 'e' | 'ne' | 'n';

export const CANONICAL_FACINGS: readonly CanonicalFacing[] = ['s', 'se', 'e', 'ne', 'n'];

/** direction → its authored source and whether the whole frame mirrors. */
export const DIRECTION_SOURCES: Readonly<
  Record<Direction8, { canonical: CanonicalFacing; mirrored: boolean }>
> = {
  s: { canonical: 's', mirrored: false },
  se: { canonical: 'se', mirrored: false },
  e: { canonical: 'e', mirrored: false },
  ne: { canonical: 'ne', mirrored: false },
  n: { canonical: 'n', mirrored: false },
  nw: { canonical: 'ne', mirrored: true },
  w: { canonical: 'e', mirrored: true },
  sw: { canonical: 'se', mirrored: true },
};

export type BodyBuild = 'traveler' | 'sturdy';
export const ATLAS_BUILDS: readonly BodyBuild[] = ['traveler', 'sturdy'];
