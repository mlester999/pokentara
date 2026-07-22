/**
 * Frame assembly: maps (build, facing, animation, frame) to the ordered
 * list of authored layers that compose it.
 *
 * The z-order is uniform across facings — back hair, far arm, legs, torso,
 * outfit overlay, near arm, neck, head, front hair — and the only runtime
 * motion is the authored per-frame bob (torso group dips one pixel on
 * contact frames) and arm swing. Legs never bob: every foot position is an
 * explicit authored grid, so planted soles cannot leave the ground line.
 */
import { parseGrid, type AuthoredGrid, type ParsedGrid } from './grid';
import { KNOWN_CHARS } from './palette';
import {
  ATLAS_FRAME_COUNTS,
  ATLAS_FRAME_H,
  ATLAS_FRAME_W,
  type AtlasAnimation,
  type BodyBuild,
  type CanonicalFacing,
} from './manifest';
import type { FrameLayer } from './compose';
import { HAIR_STYLES, type HairStyleName } from './frames/hair';
import { OUTFIT_OVERLAYS, type OutfitVariant } from './frames/outfits';
import * as S from './frames/south';
import * as E from './frames/east';
import * as SE from './frames/southeast';
import * as NE from './frames/northeast';
import * as N from './frames/north';

const parse = (grid: AuthoredGrid): ParsedGrid =>
  parseGrid(grid, ATLAS_FRAME_W, ATLAS_FRAME_H, KNOWN_CHARS);

interface FacingArt {
  readonly head: ParsedGrid;
  readonly neck: ParsedGrid;
  readonly torso: Readonly<Record<BodyBuild, ParsedGrid>>;
  readonly farArm: ParsedGrid;
  readonly nearArm: ParsedGrid;
  readonly runFarArm: ParsedGrid;
  readonly runNearArm: ParsedGrid;
  readonly legs: Readonly<Record<AtlasAnimation, readonly ParsedGrid[]>>;
  /** Sturdy shoulders sit wider: authored arm seat shift per side. */
  readonly sturdyArmDx: { readonly far: number; readonly near: number };
}

/** Every authored grid is validated once at module load — loudly. */
export const FACING_ART: Readonly<Record<CanonicalFacing, FacingArt>> = {
  s: {
    head: parse(S.HEAD_S),
    neck: parse(S.NECK_S),
    torso: { traveler: parse(S.TORSO_S_TRAVELER), sturdy: parse(S.TORSO_S_STURDY) },
    farArm: parse(S.FAR_ARM_S),
    nearArm: parse(S.NEAR_ARM_S),
    runFarArm: parse(S.RUN_FAR_ARM_S),
    runNearArm: parse(S.RUN_NEAR_ARM_S),
    legs: {
      idle: [parse(S.LEGS_S_IDLE), parse(S.LEGS_S_IDLE)],
      walk: [
        parse(S.LEGS_S_WALK_0),
        parse(S.LEGS_S_WALK_1),
        parse(S.LEGS_S_WALK_2),
        parse(S.LEGS_S_WALK_3),
      ],
      run: [
        parse(S.LEGS_S_RUN_0),
        parse(S.LEGS_S_RUN_1),
        parse(S.LEGS_S_RUN_2),
        parse(S.LEGS_S_RUN_3),
      ],
    },
    sturdyArmDx: { far: -2, near: 2 },
  },
  e: {
    head: parse(E.HEAD_E),
    neck: parse(E.NECK_E),
    torso: { traveler: parse(E.TORSO_E_TRAVELER), sturdy: parse(E.TORSO_E_STURDY) },
    farArm: parse(E.FAR_ARM_E),
    nearArm: parse(E.NEAR_ARM_E),
    runFarArm: parse(E.RUN_FAR_ARM_E),
    runNearArm: parse(E.RUN_NEAR_ARM_E),
    legs: {
      idle: [parse(E.LEGS_E_IDLE), parse(E.LEGS_E_IDLE)],
      walk: [
        parse(E.LEGS_E_WALK_0),
        parse(E.LEGS_E_WALK_1),
        parse(E.LEGS_E_WALK_2),
        parse(E.LEGS_E_WALK_3),
      ],
      run: [
        parse(E.LEGS_E_RUN_0),
        parse(E.LEGS_E_RUN_1),
        parse(E.LEGS_E_RUN_2),
        parse(E.LEGS_E_RUN_3),
      ],
    },
    sturdyArmDx: { far: -1, near: 0 },
  },
  se: {
    head: parse(SE.HEAD_SE),
    neck: parse(SE.NECK_SE),
    torso: { traveler: parse(SE.TORSO_SE_TRAVELER), sturdy: parse(SE.TORSO_SE_STURDY) },
    farArm: parse(SE.FAR_ARM_SE),
    nearArm: parse(SE.NEAR_ARM_SE),
    runFarArm: parse(SE.RUN_FAR_ARM_SE),
    runNearArm: parse(SE.RUN_NEAR_ARM_SE),
    legs: {
      idle: [parse(SE.LEGS_SE_IDLE), parse(SE.LEGS_SE_IDLE)],
      walk: [
        parse(SE.LEGS_SE_WALK_0),
        parse(SE.LEGS_SE_WALK_1),
        parse(SE.LEGS_SE_WALK_2),
        parse(SE.LEGS_SE_WALK_3),
      ],
      run: [
        parse(SE.LEGS_SE_RUN_0),
        parse(SE.LEGS_SE_RUN_1),
        parse(SE.LEGS_SE_RUN_2),
        parse(SE.LEGS_SE_RUN_3),
      ],
    },
    sturdyArmDx: { far: -1, near: 1 },
  },
  ne: {
    head: parse(NE.HEAD_NE),
    neck: parse(NE.NECK_NE),
    torso: { traveler: parse(NE.TORSO_NE_TRAVELER), sturdy: parse(NE.TORSO_NE_STURDY) },
    farArm: parse(NE.FAR_ARM_NE),
    nearArm: parse(NE.NEAR_ARM_NE),
    runFarArm: parse(NE.RUN_FAR_ARM_NE),
    runNearArm: parse(NE.RUN_NEAR_ARM_NE),
    legs: {
      idle: [parse(NE.LEGS_NE_IDLE), parse(NE.LEGS_NE_IDLE)],
      walk: [
        parse(NE.LEGS_NE_WALK_0),
        parse(NE.LEGS_NE_WALK_1),
        parse(NE.LEGS_NE_WALK_2),
        parse(NE.LEGS_NE_WALK_3),
      ],
      run: [
        parse(NE.LEGS_NE_RUN_0),
        parse(NE.LEGS_NE_RUN_1),
        parse(NE.LEGS_NE_RUN_2),
        parse(NE.LEGS_NE_RUN_3),
      ],
    },
    sturdyArmDx: { far: -1, near: 1 },
  },
  n: {
    head: parse(N.HEAD_N),
    neck: parse(N.NECK_N),
    torso: { traveler: parse(N.TORSO_N_TRAVELER), sturdy: parse(N.TORSO_N_STURDY) },
    farArm: parse(N.FAR_ARM_N),
    nearArm: parse(N.NEAR_ARM_N),
    runFarArm: parse(N.RUN_FAR_ARM_N),
    runNearArm: parse(N.RUN_NEAR_ARM_N),
    legs: {
      idle: [parse(N.LEGS_N_IDLE), parse(N.LEGS_N_IDLE)],
      walk: [
        parse(N.LEGS_N_WALK_0),
        parse(N.LEGS_N_WALK_1),
        parse(N.LEGS_N_WALK_2),
        parse(N.LEGS_N_WALK_3),
      ],
      run: [
        parse(N.LEGS_N_RUN_0),
        parse(N.LEGS_N_RUN_1),
        parse(N.LEGS_N_RUN_2),
        parse(N.LEGS_N_RUN_3),
      ],
    },
    sturdyArmDx: { far: -2, near: 2 },
  },
};

const PARSED_HAIR: Readonly<
  Record<HairStyleName, Readonly<Record<CanonicalFacing, { front: ParsedGrid; back?: ParsedGrid }>>>
> = Object.fromEntries(
  (Object.keys(HAIR_STYLES) as HairStyleName[]).map((style) => [
    style,
    Object.fromEntries(
      (Object.keys(HAIR_STYLES[style]) as CanonicalFacing[]).map((facing) => {
        const set = HAIR_STYLES[style][facing];
        return [
          facing,
          { front: parse(set.front), ...(set.back ? { back: parse(set.back) } : {}) },
        ];
      }),
    ),
  ]),
) as never;

const PARSED_OUTFITS: Readonly<
  Record<OutfitVariant, Readonly<Record<CanonicalFacing, ParsedGrid>>>
> = Object.fromEntries(
  (Object.keys(OUTFIT_OVERLAYS) as OutfitVariant[]).map((variant) => [
    variant,
    Object.fromEntries(
      (Object.keys(OUTFIT_OVERLAYS[variant]) as CanonicalFacing[]).map((facing) => [
        facing,
        parse(OUTFIT_OVERLAYS[variant][facing]),
      ]),
    ),
  ]),
) as never;

/**
 * Torso-group bob per frame (positive = down). The body dips on contact
 * frames and rides level through passing frames; legs are authored
 * absolute, so the ground line never moves.
 */
const BOB: Readonly<Record<AtlasAnimation, readonly number[]>> = {
  idle: [0, 1],
  walk: [1, 0, 1, 0],
  run: [1, 0, 1, 0],
};

/** Arm swing per walk/run frame, added to the bob (near arm leads). */
const SWING_NEAR: Readonly<Record<AtlasAnimation, readonly number[]>> = {
  idle: [0, 0],
  walk: [-1, 0, 1, 0],
  run: [-1, 0, 1, 0],
};
const SWING_FAR: Readonly<Record<AtlasAnimation, readonly number[]>> = {
  idle: [0, 0],
  walk: [1, 0, -1, 0],
  run: [1, 0, -1, 0],
};

export interface FrameOptions {
  readonly build: BodyBuild;
  readonly hairStyle: HairStyleName;
  /** NPC clothing overlay; NPCs use the traveler silhouette. */
  readonly outfit?: OutfitVariant;
}

/** Ordered authored layers for one canonical frame. Throws on bad input. */
export function frameLayers(
  facing: CanonicalFacing,
  animation: AtlasAnimation,
  frame: number,
  options: FrameOptions,
): FrameLayer[] {
  const art = FACING_ART[facing];
  const count = ATLAS_FRAME_COUNTS[animation];
  if (!Number.isInteger(frame) || frame < 0 || frame >= count) {
    throw new Error(`Atlas: ${animation} frame ${frame} out of range (0–${count - 1})`);
  }
  if (options.outfit && options.build !== 'traveler') {
    throw new Error('Atlas: outfit overlays are authored for the traveler silhouette');
  }
  const legs = art.legs[animation][frame];
  if (!legs) {
    throw new Error(`Atlas: missing authored legs for ${facing}/${animation}/${frame}`);
  }
  const hair = PARSED_HAIR[options.hairStyle]?.[facing];
  if (!hair) {
    throw new Error(`Atlas: missing authored hair '${options.hairStyle}' for ${facing}`);
  }
  const bob = BOB[animation][frame]!;
  const armDx = options.build === 'sturdy' ? art.sturdyArmDx : { far: 0, near: 0 };
  const farArm = animation === 'run' ? art.runFarArm : art.farArm;
  const nearArm = animation === 'run' ? art.runNearArm : art.nearArm;

  const layers: FrameLayer[] = [];
  if (hair.back) layers.push({ grid: hair.back, dy: bob });
  layers.push({ grid: farArm, dy: bob + SWING_FAR[animation][frame]!, dx: armDx.far });
  layers.push({ grid: legs });
  layers.push({ grid: art.torso[options.build], dy: bob });
  if (options.outfit) layers.push({ grid: PARSED_OUTFITS[options.outfit][facing], dy: bob });
  layers.push({ grid: nearArm, dy: bob + SWING_NEAR[animation][frame]!, dx: armDx.near });
  layers.push({ grid: art.neck, dy: bob });
  layers.push({ grid: art.head, dy: bob });
  layers.push({ grid: hair.front, dy: bob });
  return layers;
}
