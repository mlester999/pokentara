/**
 * Procedural eight-direction character spritesheet painter.
 *
 * Sheet layout: 8 rows (one per facing) × 6 columns
 * (idle frame 0–1, walk frame 0–3). Frame size 16×20.
 * Original silhouette: a small traveler with cap of hair, tunic, distinct
 * boots. Walk frames visibly scissor the legs and bob the torso so movement
 * never reads as a static-frame slide.
 */
import type { Direction8 } from '@pokentara/game-core';
import type { CharacterPalette } from './palette';
import { makeCanvas, px } from './palette';

export const FRAME_W = 16;
export const FRAME_H = 20;
export const SHEET_COLS = 6;
export const DIRECTION_ROWS: readonly Direction8[] = ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'];

export type CharacterVariant = 'traveler' | 'warden' | 'keeper';

/** Player-selectable hair silhouettes (Phase 2 appearance system). */
export type HairStyleId = 'crop' | 'fringe' | 'tied' | 'long';

/**
 * Optional frame styling used by the appearance-driven player painter.
 * The defaults reproduce the Phase 1 look exactly, so every existing NPC
 * sheet stays pixel-identical.
 */
export interface FrameStyle {
  hairStyle: HairStyleId;
  /** True for the broader 'sturdy' body silhouette. */
  broad: boolean;
}

const DEFAULT_STYLE: FrameStyle = { hairStyle: 'crop', broad: false };

interface FacingSpec {
  /** Eye pixel positions relative to the frame, empty for away-facing rows. */
  eyes: ReadonlyArray<[number, number]>;
  /** Horizontal shift of head details to suggest a turned head. */
  headShift: number;
  /** True when the back of the head is toward the camera. */
  back: boolean;
  /** -1: left profile, 1: right profile, 0: frontal/back. */
  profile: -1 | 0 | 1;
}

const FACING: Record<Direction8, FacingSpec> = {
  s: {
    eyes: [
      [6, 5],
      [9, 5],
    ],
    headShift: 0,
    back: false,
    profile: 0,
  },
  se: {
    eyes: [
      [7, 5],
      [10, 5],
    ],
    headShift: 1,
    back: false,
    profile: 0,
  },
  e: { eyes: [[10, 5]], headShift: 1, back: false, profile: 1 },
  ne: { eyes: [], headShift: 1, back: true, profile: 1 },
  n: { eyes: [], headShift: 0, back: true, profile: 0 },
  nw: { eyes: [], headShift: -1, back: true, profile: -1 },
  w: { eyes: [[5, 5]], headShift: -1, back: false, profile: -1 },
  sw: {
    eyes: [
      [5, 5],
      [8, 5],
    ],
    headShift: -1,
    back: false,
    profile: 0,
  },
};

type Pose = 'idle' | 'walk';

function paintFrame(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dir: Direction8,
  pose: Pose,
  frame: number,
  pal: CharacterPalette,
  variant: CharacterVariant,
  style: FrameStyle = DEFAULT_STYLE,
): void {
  const spec = FACING[dir];
  // Torso bob: walking bounces up on contact frames; idle breathes down.
  const bob = pose === 'walk' ? (frame === 1 || frame === 3 ? -1 : 0) : frame === 1 ? 1 : 0;

  // ---- Legs & boots (drawn first, torso overlaps their top) ----
  const legTopY = oy + 14;
  const leftLegX = ox + 5;
  const rightLegX = ox + 9;

  if (pose === 'walk' && spec.profile !== 0) {
    // Side view: scissor stride along X.
    const phase = frame % 4;
    const forward = phase === 0 ? 2 : phase === 2 ? -2 : 0;
    px(ctx, leftLegX + forward, legTopY, 2, 4, pal.pants);
    px(ctx, leftLegX + forward, legTopY + 4, 2, 2, pal.boots);
    px(ctx, rightLegX - forward, legTopY, 2, 4, pal.pants);
    px(ctx, rightLegX - forward, legTopY + 4, 2, 2, pal.boots);
  } else if (pose === 'walk') {
    // Front/back view: alternate leg extension along Y.
    const phase = frame % 4;
    const leftLift = phase === 0 ? 0 : phase === 2 ? 2 : 1;
    const rightLift = phase === 0 ? 2 : phase === 2 ? 0 : 1;
    px(ctx, leftLegX, legTopY, 2, 4 - leftLift, pal.pants);
    px(ctx, leftLegX, legTopY + 4 - leftLift, 2, 2, pal.boots);
    px(ctx, rightLegX, legTopY, 2, 4 - rightLift, pal.pants);
    px(ctx, rightLegX, legTopY + 4 - rightLift, 2, 2, pal.boots);
  } else {
    px(ctx, leftLegX, legTopY, 2, 4, pal.pants);
    px(ctx, leftLegX, legTopY + 4, 2, 2, pal.boots);
    px(ctx, rightLegX, legTopY, 2, 4, pal.pants);
    px(ctx, rightLegX, legTopY + 4, 2, 2, pal.boots);
  }

  // ---- Torso ----
  const torsoY = oy + 8 + bob;
  // Sturdy silhouette: two pixels broader through the torso and shoulders.
  const torsoX = style.broad ? ox + 3 : ox + 4;
  const torsoW = style.broad ? 10 : 8;
  px(ctx, torsoX, torsoY, torsoW, 7, pal.tunic);
  px(ctx, torsoX, torsoY + 5, torsoW, 2, pal.tunicShade);
  if (variant === 'warden') {
    // Mustard mantle across the shoulders and a clasp.
    px(ctx, ox + 3, torsoY, 10, 3, pal.accent);
    px(ctx, ox + 7, torsoY + 3, 2, 1, pal.boots);
  } else if (variant === 'keeper') {
    // Cream apron bib with waist ties over the dress.
    px(ctx, ox + 6, torsoY + 1, 4, 6, pal.accent);
    px(ctx, ox + 4, torsoY + 4, 8, 1, pal.tunicShade);
  } else {
    // Belt with a brass buckle.
    px(ctx, torsoX, torsoY + 6, torsoW, 1, pal.boots);
    px(ctx, ox + 7, torsoY + 6, 2, 1, pal.accent);
  }

  // ---- Arms (swing opposite to legs while walking) ----
  const armSwing = pose === 'walk' ? (frame % 4 === 0 ? 1 : frame % 4 === 2 ? -1 : 0) : 0;
  const leftArmX = style.broad ? ox + 2 : ox + 3;
  const rightArmX = style.broad ? ox + 13 : ox + 12;
  px(ctx, leftArmX, torsoY + 1 + armSwing, 1, 4, pal.tunicShade);
  px(ctx, leftArmX, torsoY + 5 + armSwing, 1, 1, pal.skin);
  px(ctx, rightArmX, torsoY + 1 - armSwing, 1, 4, pal.tunicShade);
  px(ctx, rightArmX, torsoY + 5 - armSwing, 1, 1, pal.skin);

  // ---- Head ----
  const headX = ox + 5 + spec.headShift;
  const headY = oy + 2 + bob;
  if (spec.back) {
    // Back of the head: hair covers the face region entirely.
    px(ctx, headX, headY, 6, 6, pal.hair);
    px(ctx, headX, headY + 4, 6, 2, pal.hairShade);
    px(ctx, headX + 1, headY + 6, 4, 1, pal.skin); // neck
    if (style.hairStyle === 'long') {
      // Hair falls over the neck and shoulders.
      px(ctx, headX, headY + 6, 6, 2, pal.hair);
      px(ctx, headX, headY + 8, 6, 1, pal.hairShade);
    }
  } else {
    px(ctx, headX, headY + 2, 6, 4, pal.skin);
    px(ctx, headX + 1, headY + 6, 4, 1, pal.skinShade); // chin shade
    // Hair cap.
    px(ctx, headX, headY, 6, 2, pal.hair);
    px(ctx, headX, headY + 2, 1, 1, pal.hair);
    px(ctx, headX + 5, headY + 2, 1, 1, pal.hair);
    if (spec.profile === 1) px(ctx, headX, headY + 2, 2, 3, pal.hair);
    if (spec.profile === -1) px(ctx, headX + 4, headY + 2, 2, 3, pal.hair);
    if (style.hairStyle === 'fringe') {
      // Straight fringe across the brow, eyes stay visible one row below.
      px(ctx, headX, headY + 2, 6, 1, pal.hair);
    }
    if (style.hairStyle === 'long') {
      // Side falls framing the face down to the shoulders.
      px(ctx, headX - 1, headY + 1, 1, 6, pal.hair);
      px(ctx, headX + 6, headY + 1, 1, 6, pal.hair);
    }
    for (const [ex, ey] of spec.eyes) {
      px(ctx, ox + ex + spec.headShift, oy + ey + bob, 1, 1, '#2b2420');
    }
  }
  if (style.hairStyle === 'tied') {
    // Topknot visible from every facing. One row only: headY - 1 is the
    // highest row that stays inside the frame at every bob offset.
    px(ctx, headX + 1, headY - 1, 1, 1, pal.hairShade);
    px(ctx, headX + 2, headY - 1, 2, 1, pal.hair);
    px(ctx, headX + 4, headY - 1, 1, 1, pal.hairShade);
  }
}

export interface PaintedSheet {
  canvas: HTMLCanvasElement;
  frameW: number;
  frameH: number;
  cols: number;
  rows: number;
}

export function paintCharacterSheet(
  pal: CharacterPalette,
  variant: CharacterVariant,
  style: FrameStyle = DEFAULT_STYLE,
): PaintedSheet {
  const [canvas, ctx] = makeCanvas(FRAME_W * SHEET_COLS, FRAME_H * DIRECTION_ROWS.length);
  DIRECTION_ROWS.forEach((dir, row) => {
    const oy = row * FRAME_H;
    paintFrame(ctx, 0, oy, dir, 'idle', 0, pal, variant, style);
    paintFrame(ctx, FRAME_W, oy, dir, 'idle', 1, pal, variant, style);
    for (let f = 0; f < 4; f++) {
      paintFrame(ctx, FRAME_W * (2 + f), oy, dir, 'walk', f, pal, variant, style);
    }
  });
  return {
    canvas,
    frameW: FRAME_W,
    frameH: FRAME_H,
    cols: SHEET_COLS,
    rows: DIRECTION_ROWS.length,
  };
}

/** Small head-and-shoulders portrait used by the HUD identity card. */
export function paintPortraitDataUrl(pal: CharacterPalette, variant: CharacterVariant): string {
  const [canvas, ctx] = makeCanvas(20, 20);
  // Backdrop wash.
  px(ctx, 0, 0, 20, 20, '#18202f');
  px(ctx, 0, 14, 20, 6, '#141b28');
  // Shoulders.
  px(ctx, 4, 14, 12, 6, pal.tunic);
  if (variant === 'warden') px(ctx, 3, 14, 14, 2, pal.accent);
  // Head.
  px(ctx, 6, 4, 8, 6, pal.skin);
  px(ctx, 7, 10, 6, 1, pal.skinShade);
  px(ctx, 6, 2, 8, 3, pal.hair);
  px(ctx, 6, 5, 1, 2, pal.hair);
  px(ctx, 13, 5, 1, 2, pal.hair);
  px(ctx, 8, 7, 1, 1, '#2b2420');
  px(ctx, 11, 7, 1, 1, '#2b2420');
  return canvas.toDataURL();
}
