/**
 * NORTHEAST — genuine three-quarter back-right view. Hand-authored layers.
 *
 * The camera sees the back rotated toward the upper-right: no face, the
 * far (west) shoulder cut away, back shading instead of front detail, and
 * feet stepping along the NE diagonal with toes pointing up-right — the
 * forward (near-facing-direction) foot plants one row HIGHER, the inverse
 * of the SE stance. NW is the exact whole-frame mirror.
 */
import type { AuthoredGrid } from '../grid';

/** Back-right skull: no eyes; a sliver of cheek shows at the lower-right. */
export const HEAD_NE: AuthoredGrid = {
  name: 'head-ne',
  top: 3,
  left: 10,
  rows: [
    '..SSSSSSSS..',
    '.SSSSSSSSSS.',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'sSSSSSSSSSSS',
    'sSSSSSSSSSSS',
    '.sSSSSSSSSSs',
    '..SSSSSSSSS.',
    '...sssssss..',
  ],
};

export const NECK_NE: AuthoredGrid = {
  name: 'neck-ne',
  top: 15,
  left: 13,
  rows: ['ssssss', 'ssssss'],
};

/**
 * Three-quarter back torso: same rotated silhouette family as SE but seen
 * from behind — plain belt (no buckle), shoulder-blade shading high on the
 * back, far shoulder trimmed.
 */
export const TORSO_NE_TRAVELER: AuthoredGrid = {
  name: 'torso-ne-traveler',
  top: 17,
  left: 10,
  rows: [
    '....TTTTTTTT.',
    '..TTTTTTTTTTT',
    '.TTTtTTTTtTTT',
    'tTTTtTTTTtTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'ttTTTTTTTTTTT',
    'ttttttttttttt',
    'BBBBBBBBBBBBB',
    'BBBBBBBBBBBBB',
  ],
};

export const TORSO_NE_STURDY: AuthoredGrid = {
  name: 'torso-ne-sturdy',
  top: 17,
  left: 8,
  rows: [
    '.....TTTTTTTTTT',
    '..TTTTTTTTTTTTT',
    '.TTTTtTTTTtTTTT',
    'tTTTTtTTTTtTTTT',
    'tTTTTTTTTTTTTTT',
    'tTTTTTTTTTTTTTT',
    'tTTTTTTTTTTTTTT',
    'ttTTTTTTTTTTTTT',
    'ttTTTTTTTTTTTTT',
    'ttttttttttttttt',
    '.BBBBBBBBBBBBBB',
    '.BBBBBBBBBBBBBB',
  ],
};

/** Far arm: sliver behind the west edge, hand mostly hidden. */
export const FAR_ARM_NE: AuthoredGrid = {
  name: 'far-arm-ne',
  top: 19,
  left: 8,
  rows: ['WW', 'WW', 'WW', 'WW', 'WW', 'WW', 'ww', 'ww'],
};

/** Near arm: visible along the near (east) edge, seen from behind. */
export const NEAR_ARM_NE: AuthoredGrid = {
  name: 'near-arm-ne',
  top: 18,
  left: 21,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', '.mm', '.mm'],
};

export const RUN_NEAR_ARM_NE: AuthoredGrid = {
  name: 'run-near-arm-ne',
  top: 18,
  left: 21,
  rows: ['MMM.', 'MMM.', 'MMM.', 'MMM.', 'MMMm', '.Mmm', '..mm'],
};

export const RUN_FAR_ARM_NE: AuthoredGrid = {
  name: 'run-far-arm-ne',
  top: 19,
  left: 8,
  rows: ['WW', 'WW', 'WW', 'WW', 'ww', 'ww'],
};

/**
 * NE stance: toes point up-right (away). The east-side foot steps toward
 * the facing and plants one row higher; the west-side foot trails nearer
 * the camera on the ground row. Boot steps run the opposite diagonal to SE.
 */
export const LEGS_NE_IDLE: AuthoredGrid = {
  name: 'legs-ne-idle',
  top: 29,
  left: 10,
  rows: [
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '..PPPPPgggg.',
    '.PPPPPggggg.',
    'ppppp.gggg..',
    'ppppp.ggg...',
    'ppppp.......',
    'pppp........',
  ],
};

/** Walk contact A: east leg reaches up-right, west leg trails low. */
export const LEGS_NE_WALK_0: AuthoredGrid = {
  name: 'legs-ne-walk-0',
  top: 29,
  left: 9,
  rows: [
    '.PPPPP.GGGGG.',
    '.PPPPP.GGGGG.',
    '.PPPPP.GGGGG.',
    'PPPPP...GGGG.',
    'PPPPP...ggggg',
    'PPPPP...gggg.',
    'ppppp...ggg..',
    'ppppp........',
    'ppppp........',
    'pppp.........',
    'pppp.........',
  ],
};

/** Walk passing. */
export const LEGS_NE_WALK_1: AuthoredGrid = {
  name: 'legs-ne-walk-1',
  top: 29,
  left: 10,
  rows: [
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPgggg..',
    '.PPPPPggggg.',
    '.ppppp.gggg.',
    'ppppp..ggg..',
    'ppppp.......',
    'pppp........',
    '............',
  ],
};

/** Walk contact B: west leg reaches, east leg trails. */
export const LEGS_NE_WALK_2: AuthoredGrid = {
  name: 'legs-ne-walk-2',
  top: 29,
  left: 10,
  rows: [
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '..PPPPGGGGG.',
    '..PPPPPGGGG.',
    '..PPPPPgggg.',
    '...PPPPggggg',
    '..ppppp.gggg',
    '..ppppp.ggg.',
    '..ppppp.....',
    '...pppp.....',
    '............',
  ],
};

export const LEGS_NE_WALK_3 = { ...LEGS_NE_WALK_1, name: 'legs-ne-walk-3' };

/** Run contact A: long stride up-right, trailing toe off the ground. */
export const LEGS_NE_RUN_0: AuthoredGrid = {
  name: 'legs-ne-run-0',
  top: 29,
  left: 8,
  rows: [
    '.PPPPP..GGGGG.',
    '.PPPPP..GGGGG.',
    '.PPPPP...GGGG.',
    'PPPPP....ggggg',
    'PPPPP....gggg.',
    'PPPPP....ggg..',
    'ppppp.........',
    'ppppp.........',
    'pppp..........',
    'pppp..........',
    'ppp...........',
  ],
};

export const LEGS_NE_RUN_1: AuthoredGrid = {
  name: 'legs-ne-run-1',
  top: 29,
  left: 10,
  rows: [
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPGGGGG.',
    '.PPPPPgggg..',
    '.PPPPPggggg.',
    '.ppppp.gggg.',
    'ppppp..ggg..',
    'ppppp.......',
    '............',
    '............',
    '............',
  ],
};

/** Run contact B: west leg drives up the diagonal. */
export const LEGS_NE_RUN_2: AuthoredGrid = {
  name: 'legs-ne-run-2',
  top: 29,
  left: 9,
  rows: [
    '.PPPPP.GGGGG.',
    '..PPPPPGGGGG.',
    '..PPPPP.GGGG.',
    '...PPPPPgggg.',
    '...PPPPPggggg',
    '....pppp.gggg',
    '...ppppp.ggg.',
    '...ppppp.....',
    '....pppp.....',
    '.............',
    '.............',
  ],
};

export const LEGS_NE_RUN_3 = { ...LEGS_NE_RUN_1, name: 'legs-ne-run-3' };
