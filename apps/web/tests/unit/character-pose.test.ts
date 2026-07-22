/**
 * Directional-pose regression tests for the shared human painter. The
 * character-creator preview and the in-game renderer both consume the sheet
 * painted from getHumanPose, so these tests guard both surfaces at once.
 *
 * Two historical bugs are pinned here:
 *  1. Diagonal/side facings reusing the front-facing body with a shifted
 *     head (detached-head bug).
 *  2. Diagonal facings reusing the unchanged cardinal side body — SE/NE
 *     identical to E below the head, SW/NW identical to W. Every diagonal
 *     must have genuine three-quarter torso, shoulder, arm, leg and foot
 *     geometry of its own.
 */
import { describe, expect, it } from 'vitest';
import { HAIR_STYLES } from '@pokentara/account-core';
import {
  FRAME_W,
  getHumanPose,
  paintHumanFrame,
  playerPalette,
  type CharacterVariant,
  type FrameStyle,
  type HumanPose,
} from '@pokentara/world-art';

type Direction8 = HumanPose['direction'];

const DIRECTIONS: readonly Direction8[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const TURNED_DIRECTIONS: readonly Direction8[] = ['e', 'w', 'ne', 'nw', 'se', 'sw'];
const DIAGONALS: readonly Direction8[] = ['ne', 'se', 'sw', 'nw'];
const EYE_COLOR = '#2b2420';

interface Fill {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

/** Minimal recording stand-in for a 2D context (px() only fills rects). */
function recordFrame(
  dir: Direction8,
  options: {
    pose?: 'idle' | 'walk';
    frame?: number;
    style?: FrameStyle;
    variant?: CharacterVariant;
  } = {},
): Fill[] {
  const fills: Fill[] = [];
  const ctx = {
    fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ x, y, w, h, color: String(this.fillStyle) });
    },
  };
  paintHumanFrame(
    ctx as unknown as CanvasRenderingContext2D,
    0,
    0,
    dir,
    options.pose ?? 'idle',
    options.frame ?? 0,
    playerPalette,
    options.variant ?? 'traveler',
    options.style,
  );
  return fills;
}

function ofColor(fills: Fill[], color: string): Fill[] {
  return fills.filter((f) => f.color === color);
}

/**
 * Stable signature of the below-the-head body only: legs (pants), feet
 * (2px boots), torso (tunic incl. the shoulder line) and arm columns.
 * Head, hair, eyes and outfit accents are excluded on purpose — two
 * directions sharing this signature means they share a body silhouette.
 */
function bodySignature(fills: Fill[]): string {
  const body = fills.filter(
    (f) =>
      f.color === playerPalette.pants ||
      (f.color === playerPalette.boots && f.w === 2) || // feet, not the belt
      f.color === playerPalette.tunic ||
      (f.color === playerPalette.tunicShade && f.w === 1), // arm columns
  );
  return JSON.stringify(body);
}

function mirrored(fills: Fill[]): Fill[] {
  return fills.map((f) => ({ ...f, x: FRAME_W - f.x - f.w }));
}

describe('getHumanPose', () => {
  it('resolves a complete, valid full-body pose for all eight directions', () => {
    for (const dir of DIRECTIONS) {
      const pose = getHumanPose(dir);
      expect(pose.direction).toBe(dir);
      expect(pose.torsoW).toBeGreaterThan(0);
      expect(pose.torsoX).toBeGreaterThanOrEqual(0);
      expect(pose.torsoX + pose.torsoW).toBeLessThanOrEqual(FRAME_W);
      expect(pose.headX).toBeGreaterThanOrEqual(0);
      expect(pose.headX + 6).toBeLessThanOrEqual(FRAME_W);
      for (const arm of [pose.farArm, pose.nearArm]) {
        expect(arm.x).toBeGreaterThanOrEqual(0);
        expect(arm.x + 1).toBeLessThanOrEqual(FRAME_W);
      }
      for (const leg of [pose.farLeg, pose.nearLeg]) {
        expect(leg.x).toBeGreaterThanOrEqual(0);
        expect(leg.x + 2).toBeLessThanOrEqual(FRAME_W);
        // Leg plus its 2px boot stays inside the 20px frame.
        expect(14 + leg.len + 2).toBeLessThanOrEqual(20);
      }
      // Every layer present exactly once, head painted last.
      expect([...pose.layers].sort()).toEqual(
        ['far-arm', 'far-leg', 'head', 'near-arm', 'near-leg', 'torso'].sort(),
      );
      expect(pose.layers[pose.layers.length - 1]).toBe('head');
    }
  });

  it('returns a unique required body geometry for every direction', () => {
    const signatures = DIRECTIONS.map((dir) => {
      const p = getHumanPose(dir);
      return JSON.stringify({
        bodyFacing: p.bodyFacing,
        mirrorX: p.mirrorX,
        headBack: p.headBack,
        torso: [p.torsoX, p.torsoW, p.shoulderCutX],
        arms: [p.farArm, p.nearArm],
        legs: [p.farLeg, p.nearLeg],
        detail: p.showFrontDetail,
      });
    });
    expect(new Set(signatures).size).toBe(DIRECTIONS.length);
  });

  it('gives every turned pose direction-aware values (never the front body)', () => {
    const south = getHumanPose('s');
    for (const dir of TURNED_DIRECTIONS) {
      const pose = getHumanPose(dir);
      expect([pose.torsoX, pose.torsoW]).not.toEqual([south.torsoX, south.torsoW]);
      expect([pose.farLeg, pose.nearLeg]).not.toEqual([south.farLeg, south.nearLeg]);
      expect([pose.farArm.x, pose.nearArm.x]).not.toEqual([south.farArm.x, south.nearArm.x]);
      expect(pose.legAnimation).not.toBe('step');
      // Turned layering: the far arm renders behind the torso, the near arm
      // in front of it.
      expect(pose.farArm.behindTorso).toBe(true);
      expect(pose.layers.indexOf('far-arm')).toBeLessThan(pose.layers.indexOf('torso'));
      expect(pose.layers.indexOf('near-arm')).toBeGreaterThan(pose.layers.indexOf('torso'));
    }
  });

  it('gives diagonals genuine three-quarter geometry, distinct from the cardinal side body', () => {
    const east = getHumanPose('e');
    for (const dir of ['se', 'ne'] as const) {
      const pose = getHumanPose(dir);
      // Torso: wider than the side profile, narrower than the front pose,
      // with an angled shoulder line the side pose does not have.
      expect(pose.torsoW).toBeGreaterThan(east.torsoW);
      expect(pose.torsoW).toBeLessThan(getHumanPose('s').torsoW);
      expect(pose.shoulderCutX).not.toBeNull();
      expect(east.shoulderCutX).toBeNull();
      // Legs and feet: different columns AND different plant depth.
      expect([pose.farLeg.x, pose.nearLeg.x]).not.toEqual([east.farLeg.x, east.nearLeg.x]);
      expect(pose.farLeg.len).not.toBe(east.farLeg.len);
      // Arms: near/far columns differ from the side stack.
      expect([pose.farArm.x, pose.nearArm.x]).not.toEqual([east.farArm.x, east.nearArm.x]);
      // Walk cycle is the dedicated diagonal stride, not the side scissor.
      expect(pose.legAnimation).toBe('diagonal');
      expect(east.legAnimation).toBe('stride');
      // Near leg renders in front of the torso on the three-quarter poses.
      expect(pose.layers.indexOf('near-leg')).toBeGreaterThan(pose.layers.indexOf('torso'));
      expect(east.layers.indexOf('near-leg')).toBeLessThan(east.layers.indexOf('torso'));
    }
  });

  it('separates diagonal feet in both X and plant depth', () => {
    for (const dir of DIAGONALS) {
      const pose = getHumanPose(dir);
      // Different columns — feet never stack into one vertical line.
      expect(Math.abs(pose.farLeg.x - pose.nearLeg.x)).toBeGreaterThanOrEqual(2);
      // The far foot plants one pixel higher than the near foot (depth).
      expect(pose.nearLeg.len - pose.farLeg.len).toBe(1);
    }
  });

  it('rotates NE away from the camera as the same diagonal family as SE', () => {
    const se = getHumanPose('se');
    const ne = getHumanPose('ne');
    // Same family: identical torso block and diagonal animation...
    expect([ne.torsoX, ne.torsoW]).toEqual([se.torsoX, se.torsoW]);
    expect(ne.legAnimation).toBe(se.legAnimation);
    // ...rotated away: shoulder trim on the opposite corner, near/far limbs
    // swap sides, and back details replace front details.
    expect(ne.shoulderCutX).toBe(se.torsoX + se.torsoW - 1);
    expect(se.shoulderCutX).toBe(se.torsoX);
    expect(ne.farLeg.x).toBe(se.nearLeg.x);
    expect(ne.nearLeg.x).toBe(se.farLeg.x);
    expect(ne.farArm.x).toBeGreaterThan(se.torsoX + se.torsoW - 2);
    expect(se.farArm.x).toBeLessThan(se.torsoX);
    expect(se.showFrontDetail).toBe(true);
    expect(ne.showFrontDetail).toBe(false);
    expect(se.faceVisible).toBe(true);
    expect(ne.headBack).toBe(true);
  });

  it('mirrors the complete pose for E/W, NE/NW and SE/SW pairs', () => {
    const pairs: ReadonlyArray<[Direction8, Direction8]> = [
      ['e', 'w'],
      ['ne', 'nw'],
      ['se', 'sw'],
    ];
    for (const [east, west] of pairs) {
      const a = getHumanPose(east);
      const b = getHumanPose(west);
      expect(a.mirrorX).toBe(false);
      expect(b.mirrorX).toBe(true);
      // Identical pre-mirror geometry: the mirror applies to the whole body.
      expect({ ...a, direction: '', mirrorX: false }).toEqual({
        ...b,
        direction: '',
        mirrorX: false,
      });
    }
  });

  it('hides the face for north-facing poses and shows it otherwise', () => {
    for (const dir of DIRECTIONS) {
      const pose = getHumanPose(dir);
      const northFacing = dir === 'n' || dir === 'ne' || dir === 'nw';
      expect(pose.headBack).toBe(northFacing);
      expect(pose.faceVisible).toBe(!northFacing);
      expect(pose.eyes.length === 0).toBe(northFacing);
    }
  });

  it('applies the broad build in every direction without breaking bounds', () => {
    for (const dir of DIRECTIONS) {
      const slim = getHumanPose(dir, false);
      const broad = getHumanPose(dir, true);
      expect(broad.torsoW).toBe(slim.torsoW + 2);
      expect(broad.torsoX + broad.torsoW).toBeLessThanOrEqual(FRAME_W);
      for (const arm of [broad.farArm, broad.nearArm]) {
        expect(arm.x).toBeGreaterThanOrEqual(0);
        expect(arm.x + 1).toBeLessThanOrEqual(FRAME_W);
      }
    }
  });
});

describe('paintHumanFrame', () => {
  it('paints a complete body (legs, feet, torso, arms, head) for all eight directions', () => {
    for (const dir of DIRECTIONS) {
      const fills = recordFrame(dir);
      expect(ofColor(fills, playerPalette.pants).length, dir).toBe(2);
      const feet = fills.filter((f) => f.color === playerPalette.boots && f.w === 2);
      expect(feet.length, dir).toBe(2);
      expect(ofColor(fills, playerPalette.tunic).length, dir).toBeGreaterThan(0);
      expect(ofColor(fills, playerPalette.hair).length, dir).toBeGreaterThan(0);
      // Two arm columns (1px-wide tunicShade) in every facing.
      const arms = fills.filter((f) => f.color === playerPalette.tunicShade && f.w === 1);
      expect(arms.length, dir).toBe(2);
    }
  });

  it('paints a distinct below-the-head body for every turned direction', () => {
    const sig = new Map(DIRECTIONS.map((dir) => [dir, bodySignature(recordFrame(dir))]));
    // Diagonals never reuse the cardinal side bodies or the front body.
    for (const dir of DIAGONALS) {
      expect(sig.get(dir), dir).not.toBe(sig.get('e'));
      expect(sig.get(dir), dir).not.toBe(sig.get('w'));
      expect(sig.get(dir), dir).not.toBe(sig.get('s'));
      expect(sig.get(dir), dir).not.toBe(sig.get('n'));
    }
    // The four turned canonical/mirror silhouettes are mutually distinct.
    expect(new Set([sig.get('e'), sig.get('se'), sig.get('ne'), sig.get('s')]).size).toBe(4);
    expect(new Set([sig.get('w'), sig.get('sw'), sig.get('nw'), sig.get('s')]).size).toBe(4);
    expect(sig.get('se')).not.toBe(sig.get('sw'));
    expect(sig.get('ne')).not.toBe(sig.get('nw'));
  });

  it('plants diagonal feet on separate columns with one pixel of depth', () => {
    const feet = recordFrame('se').filter((f) => f.color === playerPalette.boots && f.w === 2);
    expect(feet).toEqual([
      { x: 5, y: 17, w: 2, h: 2, color: playerPalette.boots }, // far foot, higher
      { x: 8, y: 18, w: 2, h: 2, color: playerPalette.boots }, // near foot
    ]);
    // Feet connect to their legs: each boot starts where its leg ends.
    const legs = ofColor(recordFrame('se'), playerPalette.pants);
    for (const foot of feet) {
      expect(legs.some((leg) => leg.x === foot.x && leg.y + leg.h === foot.y)).toBe(true);
    }
  });

  it('renders W/SW/NW as exact whole-frame mirrors of E/SE/NE', () => {
    const pairs: ReadonlyArray<[Direction8, Direction8]> = [
      ['e', 'w'],
      ['se', 'sw'],
      ['ne', 'nw'],
    ];
    for (const [east, west] of pairs) {
      for (const frame of [0, 1]) {
        expect(recordFrame(west, { frame })).toEqual(mirrored(recordFrame(east, { frame })));
      }
      for (const frame of [0, 1, 2, 3]) {
        expect(recordFrame(west, { pose: 'walk', frame })).toEqual(
          mirrored(recordFrame(east, { pose: 'walk', frame })),
        );
      }
    }
  });

  it('walks diagonals with their own alternating stride, never the side scissor', () => {
    for (const dir of ['se', 'ne'] as const) {
      const frames = [0, 1, 2, 3].map((frame) => recordFrame(dir, { pose: 'walk', frame }));
      const eastFrames = [0, 1, 2, 3].map((frame) => recordFrame('e', { pose: 'walk', frame }));
      for (let f = 0; f < 4; f++) {
        const legs = ofColor(frames[f]!, playerPalette.pants);
        const eastLegs = ofColor(eastFrames[f]!, playerPalette.pants);
        // Never collapses into the cardinal side body mid-stride.
        expect(legs, `${dir} frame ${f}`).not.toEqual(eastLegs);
        // Torso width stays stable across the cycle (no width flicker).
        const torsoWidths = ofColor(frames[f]!, playerPalette.tunic).map((r) => r.w);
        expect(Math.max(...torsoWidths), `${dir} frame ${f}`).toBe(
          Math.max(...ofColor(frames[0]!, playerPalette.tunic).map((r) => r.w)),
        );
      }
      // The near and far legs alternate between the contact frames.
      expect(ofColor(frames[0]!, playerPalette.pants)).not.toEqual(
        ofColor(frames[2]!, playerPalette.pants),
      );
    }
  });

  it('applies opposite front/back detail rules to SE and NE', () => {
    // SE (three-quarter front): brass belt buckle visible.
    expect(ofColor(recordFrame('se'), playerPalette.accent).length).toBeGreaterThan(0);
    // NE (three-quarter back): no front details.
    expect(ofColor(recordFrame('ne'), playerPalette.accent)).toHaveLength(0);
    // Eyes follow the same rule.
    expect(ofColor(recordFrame('se'), EYE_COLOR)).toHaveLength(2);
    expect(ofColor(recordFrame('ne'), EYE_COLOR)).toHaveLength(0);
    expect(ofColor(recordFrame('e'), EYE_COLOR)).toHaveLength(1);
  });

  it('hides eyes on north-facing poses and covers the face with hair', () => {
    for (const dir of ['n', 'ne', 'nw'] as const) {
      const fills = recordFrame(dir);
      expect(ofColor(fills, EYE_COLOR), dir).toHaveLength(0);
      // The 6×6 back-of-head hair block covers the face region.
      expect(
        ofColor(fills, playerPalette.hair).some((f) => f.w === 6 && f.h === 6),
        dir,
      ).toBe(true);
    }
    expect(ofColor(recordFrame('s'), EYE_COLOR)).toHaveLength(2);
  });

  it('keeps hair attached to the head in every direction and hair style', () => {
    for (const dir of DIRECTIONS) {
      for (const hairStyle of HAIR_STYLES) {
        const fills = recordFrame(dir, { style: { hairStyle, broad: false } });
        const hair = fills.filter(
          (f) => f.color === playerPalette.hair || f.color === playerPalette.hairShade,
        );
        expect(hair.length, `${dir}/${hairStyle}`).toBeGreaterThan(0);
        for (const f of hair) {
          // Hair stays in the head/shoulder band — nothing floats off the body.
          expect(f.y, `${dir}/${hairStyle}`).toBeGreaterThanOrEqual(1);
          expect(f.y + f.h, `${dir}/${hairStyle}`).toBeLessThanOrEqual(11);
          expect(f.x, `${dir}/${hairStyle}`).toBeGreaterThanOrEqual(3);
          expect(f.x + f.w, `${dir}/${hairStyle}`).toBeLessThanOrEqual(13);
        }
      }
    }
  });

  it('paints every build, hair style and variant in every direction and frame in bounds', () => {
    for (const dir of DIRECTIONS) {
      for (const broad of [false, true]) {
        for (const hairStyle of HAIR_STYLES) {
          for (const variant of ['traveler', 'warden', 'keeper'] as const) {
            const frames: Fill[][] = [
              recordFrame(dir, { style: { hairStyle, broad }, variant }),
              recordFrame(dir, { style: { hairStyle, broad }, variant, frame: 1 }),
              ...[0, 1, 2, 3].map((frame) =>
                recordFrame(dir, { style: { hairStyle, broad }, variant, pose: 'walk', frame }),
              ),
            ];
            for (const fills of frames) {
              expect(fills.length, `${dir}/${hairStyle}/${variant}`).toBeGreaterThan(10);
              for (const f of fills) {
                expect(f.x, `${dir}/${hairStyle}/${variant}`).toBeGreaterThanOrEqual(0);
                expect(f.y, `${dir}/${hairStyle}/${variant}`).toBeGreaterThanOrEqual(0);
                expect(f.x + f.w, `${dir}/${hairStyle}/${variant}`).toBeLessThanOrEqual(16);
                expect(f.y + f.h, `${dir}/${hairStyle}/${variant}`).toBeLessThanOrEqual(20);
              }
            }
          }
        }
      }
    }
  });

  it('widens the torso for the broad build in every direction', () => {
    for (const dir of DIRECTIONS) {
      const widest = (fills: Fill[]) =>
        Math.max(...ofColor(fills, playerPalette.tunic).map((f) => f.w));
      const slim = widest(recordFrame(dir));
      const broad = widest(recordFrame(dir, { style: { hairStyle: 'crop', broad: true } }));
      expect(broad, dir).toBe(slim + 2);
    }
  });

  it('paints deterministically: repeated renders are identical', () => {
    for (const dir of DIRECTIONS) {
      expect(recordFrame(dir)).toEqual(recordFrame(dir));
      for (const frame of [0, 1, 2, 3]) {
        expect(recordFrame(dir, { pose: 'walk', frame })).toEqual(
          recordFrame(dir, { pose: 'walk', frame }),
        );
      }
    }
  });

  it('preserves the accepted Phase 1 south-facing idle frame pixel-for-pixel', () => {
    // The exact fills the pre-fix painter produced for the S idle frame.
    expect(recordFrame('s')).toEqual([
      { x: 5, y: 14, w: 2, h: 4, color: playerPalette.pants },
      { x: 5, y: 18, w: 2, h: 2, color: playerPalette.boots },
      { x: 9, y: 14, w: 2, h: 4, color: playerPalette.pants },
      { x: 9, y: 18, w: 2, h: 2, color: playerPalette.boots },
      { x: 4, y: 8, w: 8, h: 7, color: playerPalette.tunic },
      { x: 4, y: 13, w: 8, h: 2, color: playerPalette.tunicShade },
      { x: 4, y: 14, w: 8, h: 1, color: playerPalette.boots },
      { x: 7, y: 14, w: 2, h: 1, color: playerPalette.accent },
      { x: 3, y: 9, w: 1, h: 4, color: playerPalette.tunicShade },
      { x: 3, y: 13, w: 1, h: 1, color: playerPalette.skin },
      { x: 12, y: 9, w: 1, h: 4, color: playerPalette.tunicShade },
      { x: 12, y: 13, w: 1, h: 1, color: playerPalette.skin },
      { x: 5, y: 4, w: 6, h: 4, color: playerPalette.skin },
      { x: 6, y: 8, w: 4, h: 1, color: playerPalette.skinShade },
      { x: 5, y: 2, w: 6, h: 2, color: playerPalette.hair },
      { x: 5, y: 4, w: 1, h: 1, color: playerPalette.hair },
      { x: 10, y: 4, w: 1, h: 1, color: playerPalette.hair },
      { x: 6, y: 5, w: 1, h: 1, color: EYE_COLOR },
      { x: 9, y: 5, w: 1, h: 1, color: EYE_COLOR },
    ]);
  });
});
