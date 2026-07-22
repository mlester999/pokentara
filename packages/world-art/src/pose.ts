/**
 * Centralized eight-direction human pose definitions. The character-creator
 * preview and the in-game player/NPC renderer both consume the spritesheet
 * painted from these poses, so preview and game can never disagree.
 *
 * Five hand-tuned full-body silhouettes exist — front, back, east side,
 * three-quarter front-east and three-quarter back-east. Every west-facing
 * pose is the exact whole-frame mirror of its east counterpart (W←E,
 * SW←SE, NW←NE). The entire character therefore always turns together —
 * torso, shoulders, outfit, arms, legs, feet and head move as one unit —
 * and each of the eight directions has a distinct body silhouette:
 *
 *  - front (s):          symmetric wide torso, even shoulders, level feet
 *  - back (n):           the front silhouette with back head/outfit details
 *  - side (e/w):         narrow profile torso, stacked side stance
 *  - diagonal-front (se/sw): mid-width torso biased toward the facing side,
 *        far shoulder trimmed, far leg shortened with its foot a pixel
 *        higher (depth), near arm over the torso, far arm a sliver behind
 *  - diagonal-back (ne/nw):  same diagonal family rotated away — near/far
 *        limbs swap sides, the near shoulder line trims on the other
 *        corner, and back outfit details replace front ones
 *
 * All coordinates are frame-local (16×20) and pre-mirror: poses with
 * `mirrorX: true` are painted flipped around the frame's vertical
 * centerline.
 */
import type { Direction8 } from '@pokentara/game-core';

export type BodyFacing = 'front' | 'back' | 'side' | 'diagonal-front' | 'diagonal-back';

/** Paint layers, listed back-to-front in HumanPose.layers. */
export type HumanLayer = 'far-arm' | 'near-arm' | 'far-leg' | 'near-leg' | 'torso' | 'head';

export interface ArmPose {
  /** Left edge of the 1px arm column (hand pixel sits at its base). */
  x: number;
  /** Painted before the torso (its layer slot precedes 'torso'). */
  behindTorso: boolean;
}

export interface LegPose {
  /** Left edge of the 2px leg column. */
  x: number;
  /**
   * Idle leg length from the hip line (y 14); the 2px boot sits directly
   * below at y 14 + len, so a shorter far leg plants its foot one pixel
   * higher — the three-quarter depth cue.
   */
  len: number;
}

export interface HumanPose {
  direction: Direction8;
  bodyFacing: BodyFacing;
  /** Whole-frame horizontal mirror for the west-facing poses (w, sw, nw). */
  mirrorX: boolean;
  /** Back of the head toward the camera: face and eyes are hidden. */
  headBack: boolean;
  faceVisible: boolean;
  /** Left edge of the 6px-wide head. */
  headX: number;
  torsoX: number;
  torsoW: number;
  /**
   * Torso column whose top row is trimmed by one pixel to angle the
   * shoulder line on three-quarter poses (null: level shoulders).
   */
  shoulderCutX: number | null;
  /** Camera-far arm; behind the torso on turned poses. */
  farArm: ArmPose;
  /** Camera-near arm; over the torso on turned poses. */
  nearArm: ArmPose;
  /** Camera-far leg (shorter on diagonals: its foot plants higher). */
  farLeg: LegPose;
  nearLeg: LegPose;
  /**
   * step: front/back leg lift along Y; stride: side scissor along X;
   * diagonal: three-quarter cycle — near and far legs alternate reach and
   * plant depth without ever collapsing into a cardinal side stance.
   */
  legAnimation: 'step' | 'stride' | 'diagonal';
  /** Eye pixels in final frame coordinates (pre-mirror). */
  eyes: ReadonlyArray<readonly [number, number]>;
  /** Width of the hair mass over the back of the skull on turned heads. */
  profileHairDepth: number;
  /** Front outfit details (belt buckle, apron bib, mantle clasp) visible. */
  showFrontDetail: boolean;
  /** Paint order, back to front. */
  layers: readonly HumanLayer[];
}

const FRONT_LAYERS: readonly HumanLayer[] = [
  'far-leg',
  'near-leg',
  'torso',
  'far-arm',
  'near-arm',
  'head',
];
const SIDE_LAYERS: readonly HumanLayer[] = [
  'far-arm',
  'far-leg',
  'near-leg',
  'torso',
  'near-arm',
  'head',
];
/** Diagonals: far limbs behind the torso, near leg and arm in front of it. */
const DIAGONAL_LAYERS: readonly HumanLayer[] = [
  'far-arm',
  'far-leg',
  'torso',
  'near-leg',
  'near-arm',
  'head',
];

const FRONT_EYES: ReadonlyArray<readonly [number, number]> = [
  [6, 5],
  [9, 5],
];
/** Single profile eye at the leading edge of the face. */
const SIDE_EYES: ReadonlyArray<readonly [number, number]> = [[11, 5]];
/** Three-quarter front view: both eyes, the near one against the edge. */
const DIAGONAL_FRONT_EYES: ReadonlyArray<readonly [number, number]> = [
  [8, 5],
  [11, 5],
];

/** Frontal silhouette (preserves the accepted Phase 1 south-facing pose). */
function frontBody(broad: boolean) {
  return {
    headX: 5,
    torsoX: broad ? 3 : 4,
    torsoW: broad ? 10 : 8,
    shoulderCutX: null,
    farArm: { x: broad ? 2 : 3, behindTorso: false },
    nearArm: { x: broad ? 13 : 12, behindTorso: false },
    farLeg: { x: 5, len: 4 },
    nearLeg: { x: 9, len: 4 },
    legAnimation: 'step' as const,
    profileHairDepth: 0,
    layers: FRONT_LAYERS,
  };
}

/** East-facing side silhouette: narrow profile, legs and arms stacked. */
function sideBody(broad: boolean) {
  return {
    headX: 6,
    torsoX: broad ? 4 : 5,
    torsoW: broad ? 8 : 6,
    shoulderCutX: null,
    farArm: { x: broad ? 3 : 4, behindTorso: true },
    nearArm: { x: 7, behindTorso: false },
    farLeg: { x: 6, len: 4 },
    nearLeg: { x: 8, len: 4 },
    legAnimation: 'stride' as const,
    profileHairDepth: 2,
    layers: SIDE_LAYERS,
  };
}

/**
 * Canonical SE body: three-quarter front-east. Mid-width torso biased
 * toward the facing side with the far (west) shoulder trimmed; the far
 * leg is shorter so its foot plants a pixel higher and further out, the
 * near arm hangs over the torso and the far arm shows as a sliver behind
 * the far edge.
 */
function diagonalFrontBody(broad: boolean) {
  const torsoX = broad ? 4 : 5;
  return {
    headX: 6,
    torsoX,
    torsoW: broad ? 9 : 7,
    shoulderCutX: torsoX,
    farArm: { x: broad ? 3 : 4, behindTorso: true },
    nearArm: { x: broad ? 11 : 10, behindTorso: false },
    farLeg: { x: 5, len: 3 },
    nearLeg: { x: 8, len: 4 },
    legAnimation: 'diagonal' as const,
    profileHairDepth: 1,
    layers: DIAGONAL_LAYERS,
  };
}

/**
 * Canonical NE body: three-quarter back-east, the same diagonal family as
 * SE rotated away from the camera — near/far limbs swap sides, the
 * shoulder trim moves to the east corner and back details face the camera.
 */
function diagonalBackBody(broad: boolean) {
  const torsoX = broad ? 4 : 5;
  const torsoW = broad ? 9 : 7;
  return {
    headX: 6,
    torsoX,
    torsoW,
    shoulderCutX: torsoX + torsoW - 1,
    farArm: { x: broad ? 13 : 12, behindTorso: true },
    nearArm: { x: broad ? 4 : 5, behindTorso: false },
    farLeg: { x: 8, len: 3 },
    nearLeg: { x: 5, len: 4 },
    legAnimation: 'diagonal' as const,
    profileHairDepth: 0,
    layers: DIAGONAL_LAYERS,
  };
}

/**
 * Resolve the complete full-body pose for a facing direction. Every body
 * part is direction-aware; a direction change moves the whole character.
 */
export function getHumanPose(direction: Direction8, broad = false): HumanPose {
  switch (direction) {
    case 's':
      return {
        direction,
        bodyFacing: 'front',
        mirrorX: false,
        headBack: false,
        faceVisible: true,
        ...frontBody(broad),
        eyes: FRONT_EYES,
        showFrontDetail: true,
      };
    case 'n':
      return {
        direction,
        bodyFacing: 'back',
        mirrorX: false,
        headBack: true,
        faceVisible: false,
        ...frontBody(broad),
        eyes: [],
        showFrontDetail: false,
      };
    case 'e':
    case 'w':
      return {
        direction,
        bodyFacing: 'side',
        mirrorX: direction === 'w',
        headBack: false,
        faceVisible: true,
        ...sideBody(broad),
        eyes: SIDE_EYES,
        showFrontDetail: true,
      };
    case 'se':
    case 'sw':
      return {
        direction,
        bodyFacing: 'diagonal-front',
        mirrorX: direction === 'sw',
        headBack: false,
        faceVisible: true,
        ...diagonalFrontBody(broad),
        eyes: DIAGONAL_FRONT_EYES,
        showFrontDetail: true,
      };
    case 'ne':
    case 'nw':
      return {
        direction,
        bodyFacing: 'diagonal-back',
        mirrorX: direction === 'nw',
        headBack: true,
        faceVisible: false,
        ...diagonalBackBody(broad),
        eyes: [],
        showFrontDetail: false,
      };
  }
}
