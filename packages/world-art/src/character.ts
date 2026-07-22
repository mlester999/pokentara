/**
 * Procedural eight-direction character spritesheet painter.
 *
 * Sheet layout: 8 rows (one per facing) × 6 columns
 * (idle frame 0–1, walk frame 0–3). Frame size 16×20.
 * Original silhouette: a small traveler with cap of hair, tunic, distinct
 * boots. Walk frames visibly scissor the legs and bob the torso so movement
 * never reads as a static-frame slide.
 *
 * Every frame is painted from the full-body pose returned by getHumanPose
 * (see pose.ts): torso, outfit, arms, legs and head all follow the facing
 * direction together, never a front-facing body with a shifted head.
 */
import type { Direction8 } from '@pokentara/game-core';
import type { CharacterPalette } from './palette';
import { makeCanvas, px } from './palette';
import { getHumanPose, type ArmPose, type LegPose } from './pose';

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

const EYE_COLOR = '#2b2420';

type Pose = 'idle' | 'walk';

/**
 * Paint one frame from its full-body pose. Exported for the pose unit tests,
 * which record fills through a fake 2D context; runtime callers go through
 * paintCharacterSheet.
 */
export function paintHumanFrame(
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
  const body = getHumanPose(dir, style.broad);
  // Every fill goes through `put`, which resolves the whole-frame mirror for
  // west-facing poses — so W/SW/NW are exact full-body mirrors of E/SE/NE.
  const put = (x: number, y: number, w: number, h: number, color: string): void => {
    px(ctx, ox + (body.mirrorX ? FRAME_W - x - w : x), oy + y, w, h, color);
  };
  // Torso bob: walking bounces up on contact frames; idle breathes down.
  const bob = pose === 'walk' ? (frame === 1 || frame === 3 ? -1 : 0) : frame === 1 ? 1 : 0;
  const torsoY = 8 + bob;
  // Arms swing opposite to legs while walking.
  const armSwing = pose === 'walk' ? (frame % 4 === 0 ? 1 : frame % 4 === 2 ? -1 : 0) : 0;

  const paintLeg = (leg: LegPose, role: 'far' | 'near'): void => {
    const hipY = 14;
    let x = leg.x;
    let len = leg.len;
    if (pose === 'walk') {
      const phase = frame % 4;
      if (body.legAnimation === 'stride') {
        // Side view: scissor stride along X.
        const forward = phase === 0 ? 2 : phase === 2 ? -2 : 0;
        x += role === 'far' ? forward : -forward;
      } else if (body.legAnimation === 'step') {
        // Front/back view: alternate leg extension along Y.
        const lift =
          role === 'far'
            ? phase === 0
              ? 0
              : phase === 2
                ? 2
                : 1
            : phase === 0
              ? 2
              : phase === 2
                ? 0
                : 1;
        len -= lift;
      } else if (phase === 0 || phase === 2) {
        // Three-quarter stride: near and far legs alternate reach and
        // plant depth while the body keeps its diagonal stance — the
        // cycle never collapses into a cardinal side pose.
        const nearForward = phase === 0;
        if (role === 'near') {
          x += nearForward ? 1 : -1;
          len = nearForward ? 4 : 3;
        } else {
          x += nearForward ? -1 : 1;
          len = nearForward ? 3 : 4;
        }
      }
    }
    put(x, hipY, 2, len, pal.pants);
    // The boot sits directly below its leg — feet can never float.
    put(x, hipY + len, 2, 2, pal.boots);
  };

  const paintTorso = (): void => {
    // Three-quarter poses trim one top corner so the shoulder line reads
    // angled; the trimmed side is part of the pose data.
    if (body.shoulderCutX === null) {
      put(body.torsoX, torsoY, body.torsoW, 7, pal.tunic);
    } else {
      const topX = body.shoulderCutX === body.torsoX ? body.torsoX + 1 : body.torsoX;
      put(topX, torsoY, body.torsoW - 1, 1, pal.tunic);
      put(body.torsoX, torsoY + 1, body.torsoW, 6, pal.tunic);
    }
    put(body.torsoX, torsoY + 5, body.torsoW, 2, pal.tunicShade);
    if (variant === 'warden') {
      // Mustard mantle draped over the shoulders, following the torso angle.
      const mantleX = body.torsoX - 1;
      const mantleW = body.torsoW + 2;
      if (body.shoulderCutX === null) {
        put(mantleX, torsoY, mantleW, 3, pal.accent);
      } else {
        const topX = body.shoulderCutX === body.torsoX ? mantleX + 1 : mantleX;
        put(topX, torsoY, mantleW - 1, 1, pal.accent);
        put(mantleX, torsoY + 1, mantleW, 2, pal.accent);
      }
      if (body.showFrontDetail) {
        if (body.bodyFacing === 'side')
          put(body.torsoX + body.torsoW - 2, torsoY + 3, 1, 1, pal.boots);
        else if (body.bodyFacing === 'diagonal-front')
          put(body.torsoX + 3, torsoY + 3, 2, 1, pal.boots);
        else put(7, torsoY + 3, 2, 1, pal.boots);
      }
    } else if (variant === 'keeper') {
      if (body.showFrontDetail) {
        // Cream apron bib with waist ties over the dress; the bib narrows
        // and shifts toward the near hip on the three-quarter pose.
        if (body.bodyFacing === 'side')
          put(body.torsoX + body.torsoW - 3, torsoY + 1, 2, 6, pal.accent);
        else if (body.bodyFacing === 'diagonal-front')
          put(body.torsoX + 2, torsoY + 1, 3, 6, pal.accent);
        else put(6, torsoY + 1, 4, 6, pal.accent);
        put(body.torsoX, torsoY + 4, body.torsoW, 1, pal.tunicShade);
      } else {
        // Seen from behind: waist ties knotted at the small of the back,
        // biased toward the near hip on the back diagonals.
        put(body.torsoX, torsoY + 4, body.torsoW, 1, pal.tunicShade);
        if (body.bodyFacing === 'diagonal-back') put(body.torsoX + 3, torsoY + 3, 2, 2, pal.accent);
        else put(7, torsoY + 3, 2, 2, pal.accent);
      }
    } else {
      // Belt; the brass buckle only shows on camera-facing poses.
      put(body.torsoX, torsoY + 6, body.torsoW, 1, pal.boots);
      if (body.showFrontDetail) {
        if (body.bodyFacing === 'side')
          put(body.torsoX + body.torsoW - 2, torsoY + 6, 1, 1, pal.accent);
        else if (body.bodyFacing === 'diagonal-front')
          put(body.torsoX + 3, torsoY + 6, 2, 1, pal.accent);
        else put(7, torsoY + 6, 2, 1, pal.accent);
      }
    }
  };

  const paintArm = (arm: ArmPose, swing: number): void => {
    put(arm.x, torsoY + 1 + swing, 1, 4, pal.tunicShade);
    put(arm.x, torsoY + 5 + swing, 1, 1, pal.skin); // hand
  };

  const paintHead = (): void => {
    const headX = body.headX;
    const headY = 2 + bob;
    if (body.headBack) {
      // Back of the head: hair covers the face region entirely.
      put(headX, headY, 6, 6, pal.hair);
      put(headX, headY + 4, 6, 2, pal.hairShade);
      put(headX + 1, headY + 6, 4, 1, pal.skin); // neck
      if (style.hairStyle === 'long') {
        // Hair falls over the neck and shoulders.
        put(headX, headY + 6, 6, 2, pal.hair);
        put(headX, headY + 8, 6, 1, pal.hairShade);
      }
    } else {
      put(headX, headY + 2, 6, 4, pal.skin);
      put(headX + 1, headY + 6, 4, 1, pal.skinShade); // chin shade
      // Hair cap.
      put(headX, headY, 6, 2, pal.hair);
      put(headX, headY + 2, 1, 1, pal.hair);
      put(headX + 5, headY + 2, 1, 1, pal.hair);
      // Turned heads show the hair mass over the back of the skull; the
      // three-quarter head keeps a narrower band than the full profile.
      if (body.profileHairDepth > 0) put(headX, headY + 2, body.profileHairDepth, 3, pal.hair);
      if (style.hairStyle === 'fringe') {
        // Straight fringe across the brow, eyes stay visible one row below.
        put(headX, headY + 2, 6, 1, pal.hair);
      }
      if (style.hairStyle === 'long') {
        if (body.bodyFacing === 'side' || body.bodyFacing === 'diagonal-front') {
          // Swept behind the head, falling to the shoulder.
          put(headX - 1, headY + 1, 2, 7, pal.hair);
        } else {
          // Side falls framing the face down to the shoulders.
          put(headX - 1, headY + 1, 1, 6, pal.hair);
          put(headX + 6, headY + 1, 1, 6, pal.hair);
        }
      }
      for (const [ex, ey] of body.eyes) {
        put(ex, ey + bob, 1, 1, EYE_COLOR);
      }
    }
    if (style.hairStyle === 'tied') {
      // Topknot visible from every facing. One row only: headY - 1 is the
      // highest row that stays inside the frame at every bob offset.
      put(headX + 1, headY - 1, 1, 1, pal.hairShade);
      put(headX + 2, headY - 1, 2, 1, pal.hair);
      put(headX + 4, headY - 1, 1, 1, pal.hairShade);
    }
  };

  for (const layer of body.layers) {
    if (layer === 'far-arm') paintArm(body.farArm, armSwing);
    else if (layer === 'near-arm') paintArm(body.nearArm, -armSwing);
    else if (layer === 'far-leg') paintLeg(body.farLeg, 'far');
    else if (layer === 'near-leg') paintLeg(body.nearLeg, 'near');
    else if (layer === 'torso') paintTorso();
    else paintHead();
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
    paintHumanFrame(ctx, 0, oy, dir, 'idle', 0, pal, variant, style);
    paintHumanFrame(ctx, FRAME_W, oy, dir, 'idle', 1, pal, variant, style);
    for (let f = 0; f < 4; f++) {
      paintHumanFrame(ctx, FRAME_W * (2 + f), oy, dir, 'walk', f, pal, variant, style);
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
