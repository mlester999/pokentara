/**
 * EAST — genuine narrow side profile. Hand-authored pixel layers.
 *
 * Side-facing head with nose and ear, narrow stacked torso, the near arm
 * hanging over the body's center, the far arm a sliver behind the trailing
 * edge, and long side-profile feet whose toes point east. West is the exact
 * whole-frame mirror of every one of these layers together.
 */
import type { AuthoredGrid } from '../grid';

/** Profile skull: face and nose at the leading (east) edge, ear centered. */
export const HEAD_E: AuthoredGrid = {
  name: 'head-e',
  top: 3,
  left: 10,
  rows: [
    '..SSSSSSSS...',
    '.SSSSSSSSSS..',
    'SSSSSSSSSSSS.',
    'SSSSSSSSSSSS.',
    'SSSSSSSSSSSS.',
    'SSSSSSSSSSSS.',
    'SSSSssSSSSES.',
    'SSSSssSSSSESS',
    'SSSSSSSSSSSSS',
    'SSSSSSSSSSss.',
    'sSSSSSSSSSs..',
    '.SSSSSSSSs...',
    '..ssssssss...',
  ],
};

export const NECK_E: AuthoredGrid = {
  name: 'neck-e',
  top: 15,
  left: 13,
  rows: ['ssssss', 'ssssss'],
};

/** Narrow profile torso; trailing (west) edge carries the shading column. */
export const TORSO_E_TRAVELER: AuthoredGrid = {
  name: 'torso-e-traveler',
  top: 17,
  left: 12,
  rows: [
    '.TTTTTTTT.',
    'TTTTTTTTTT',
    'tTTTTTTTTT',
    'tTTTTTTTTT',
    'tTTTTTTTTT',
    'tTTTTTTTTT',
    'tTTTTTTTTT',
    'tTTTTTTTTT',
    'ttTTTTTTTt',
    'tttttttttt',
    'BBBBBBBAAB',
    'BBBBBBBAAB',
  ],
};

/** Sturdy profile: deeper chest, same stacked stance. */
export const TORSO_E_STURDY: AuthoredGrid = {
  name: 'torso-e-sturdy',
  top: 17,
  left: 11,
  rows: [
    '.TTTTTTTTTT.',
    'TTTTTTTTTTTT',
    'tTTTTTTTTTTT',
    'tTTTTTTTTTTT',
    'tTTTTTTTTTTT',
    'tTTTTTTTTTTT',
    'tTTTTTTTTTTT',
    'tTTTTTTTTTTT',
    'ttTTTTTTTTTt',
    'tttttttttttt',
    'BBBBBBBBBAAB',
    'BBBBBBBBBAAB',
  ],
};

/** Far arm: a sliver of sleeve and hand behind the trailing edge. */
export const FAR_ARM_E: AuthoredGrid = {
  name: 'far-arm-e',
  top: 19,
  left: 10,
  rows: ['WW', 'WW', 'WW', 'WW', 'WW', 'WW', 'ww', 'ww'],
};

/** Near arm: the camera-side arm hangs over the torso's center. */
export const NEAR_ARM_E: AuthoredGrid = {
  name: 'near-arm-e',
  top: 19,
  left: 15,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'mm.', 'mm.'],
};

/** Run arms: bent, fist pumped toward the facing. */
export const RUN_NEAR_ARM_E: AuthoredGrid = {
  name: 'run-near-arm-e',
  top: 19,
  left: 15,
  rows: ['MMM..', 'MMM..', 'MMM..', 'MMM..', 'MMMm.', '.Mmm.', '..mm.'],
};

export const RUN_FAR_ARM_E: AuthoredGrid = {
  name: 'run-far-arm-e',
  top: 19,
  left: 9,
  rows: ['.WW', '.WW', '.WW', '.WW', '.WW', 'ww.', 'ww.'],
};

/**
 * Side stance: overlapping legs, long profile feet, toes east. The near
 * (camera-side) leg reads in front; the far leg shows as a darker sliver.
 */
export const LEGS_E_IDLE: AuthoredGrid = {
  name: 'legs-e-idle',
  top: 29,
  left: 11,
  rows: [
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.ggpppppp.',
    'ggpppppppp',
    'gppppppppp',
    'gppppppppp',
  ],
};

/** Walk contact A: near leg strides east, far leg pushes back west. */
export const LEGS_E_WALK_0: AuthoredGrid = {
  name: 'legs-e-walk-0',
  top: 29,
  left: 9,
  rows: [
    '..GGGGPPPPP..',
    '..GGGGPPPPP..',
    '..GGGG.PPPPP.',
    '.GGGGG.PPPPP.',
    '.GGGGG..PPPPP',
    '.GGGGG..PPPPP',
    '.GGGGG..PPPPP',
    '.ggggg..ppppp',
    'gggggg..ppppp',
    'gggggg.pppppp',
    'gggggg.pppppp',
  ],
};

/** Walk passing: legs gather, near knee lifts. */
export const LEGS_E_WALK_1: AuthoredGrid = {
  name: 'legs-e-walk-1',
  top: 29,
  left: 11,
  rows: [
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGppppp..',
    '.GGpppppp.',
    '.ggpppppp.',
    'ggg.......',
    'gggg......',
    'gggg......',
  ],
};

/** Walk contact B: far leg strides east, near leg pushes back. */
export const LEGS_E_WALK_2: AuthoredGrid = {
  name: 'legs-e-walk-2',
  top: 29,
  left: 9,
  rows: [
    '..PPPPPGGGG..',
    '..PPPPPGGGG..',
    '.PPPPP.GGGG..',
    '.PPPPP.GGGGG.',
    'PPPPP..GGGGG.',
    'PPPPP..GGGGG.',
    'PPPPP..GGGGG.',
    'ppppp..ggggg.',
    'ppppp..gggggg',
    'pppppp.gggggg',
    'pppppp.gggggg',
  ],
};

/** Walk passing: far knee lifts. */
export const LEGS_E_WALK_3: AuthoredGrid = {
  name: 'legs-e-walk-3',
  top: 29,
  left: 11,
  rows: [
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.ggPPPPP..',
    '.gg.PPPPP.',
    '.gg.ppppp.',
    '....pppppp',
    '....pppppp',
    '....pppppp',
  ],
};

/** Run contact A: full stride east, rear heel off the ground. */
export const LEGS_E_RUN_0: AuthoredGrid = {
  name: 'legs-e-run-0',
  top: 29,
  left: 7,
  rows: [
    '...GGGGPPPPP....',
    '...GGGG.PPPPP...',
    '..GGGGG.PPPPP...',
    '..GGGG...PPPPP..',
    '.GGGGG...PPPPP..',
    '.GGGG.....PPPPP.',
    'GGGGG.....PPPPP.',
    'ggggg.....ppppp.',
    'ggggg.....ppppp.',
    'gggg......pppppp',
    'ggg.......pppppp',
  ],
};

/** Run gather: both knees high under the body. */
export const LEGS_E_RUN_1: AuthoredGrid = {
  name: 'legs-e-run-1',
  top: 29,
  left: 11,
  rows: [
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGppppp..',
    '.GGpppppp.',
    '.ggpppppp.',
    'ggg.......',
    'gggg......',
    '..........',
    '..........',
  ],
};

/** Run contact B: far leg strides east. */
export const LEGS_E_RUN_2: AuthoredGrid = {
  name: 'legs-e-run-2',
  top: 29,
  left: 7,
  rows: [
    '...PPPPPGGGG....',
    '..PPPPP.GGGG....',
    '..PPPPP.GGGGG...',
    '.PPPPP...GGGG...',
    '.PPPPP...GGGGG..',
    'PPPPP.....GGGG..',
    'PPPPP.....GGGGG.',
    'ppppp.....ggggg.',
    'ppppp.....ggggg.',
    'pppp......gggggg',
    'ppp.......gggggg',
  ],
};

/** Run gather with the far knee high. */
export const LEGS_E_RUN_3: AuthoredGrid = {
  name: 'legs-e-run-3',
  top: 29,
  left: 11,
  rows: [
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.GGPPPPP..',
    '.ggPPPPP..',
    '.gg.PPPPP.',
    '.gg.PPPPP.',
    '.gg.ppppp.',
    '....pppppp',
    '....pppppp',
    '..........',
    '..........',
  ],
};
