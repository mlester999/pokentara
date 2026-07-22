/**
 * SOUTHEAST — genuine three-quarter front-right view. Hand-authored layers.
 *
 * The torso rotates toward the lower-right: the near (east) shoulder is
 * full and round, the far (west) shoulder is trimmed away, the far arm is
 * a sliver behind the body, hips angle with the torso, and both feet step
 * along the SE diagonal with the far foot planted one row higher (depth).
 * SW is the exact whole-frame mirror of these layers composed together.
 */
import type { AuthoredGrid } from '../grid';

/** Turned head: face plane on the right, both eyes, jaw tapers left. */
export const HEAD_SE: AuthoredGrid = {
  name: 'head-se',
  top: 3,
  left: 10,
  rows: [
    '..SSSSSSSS..',
    '.SSSSSSSSSS.',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSESSSSESS',
    'SSSSESSSSESS',
    'sSSSSSSSSSSS',
    'sSSSSSSSSSSS',
    '.sSSSSSSSSSs',
    '..SSSSSSSSS.',
    '...sssssss..',
  ],
};

export const NECK_SE: AuthoredGrid = {
  name: 'neck-se',
  top: 15,
  left: 13,
  rows: ['ssssss', 'ssssss'],
};

/**
 * Three-quarter torso: near shoulder full at the top-right, far shoulder
 * cut back, the far third in shade, buckle right of center with the turn.
 */
export const TORSO_SE_TRAVELER: AuthoredGrid = {
  name: 'torso-se-traveler',
  top: 17,
  left: 10,
  rows: [
    '....TTTTTTTT.',
    '..TTTTTTTTTTT',
    '.TTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'tTTTTTTTTTTTT',
    'ttTTTTTTTTTTT',
    'ttttttttttttt',
    'BBBBBBBBBAABB',
    'BBBBBBBBBAABB',
  ],
};

/** Sturdy three-quarter torso: broader chest, same rotation. */
export const TORSO_SE_STURDY: AuthoredGrid = {
  name: 'torso-se-sturdy',
  top: 17,
  left: 8,
  rows: [
    '.....TTTTTTTTTT',
    '..TTTTTTTTTTTTT',
    '.TTTTTTTTTTTTTT',
    'tTTTTTTTTTTTTTT',
    'tTTTTTTTTTTTTTT',
    'tTTTTTTTTTTTTTT',
    'tTTTTTTTTTTTTTT',
    'ttTTTTTTTTTTTTT',
    'ttTTTTTTTTTTTTT',
    'ttttttttttttttt',
    '.BBBBBBBBBBAABB',
    '.BBBBBBBBBBAABB',
  ],
};

/** Far arm: a sliver of sleeve and hand behind the body's west edge. */
export const FAR_ARM_SE: AuthoredGrid = {
  name: 'far-arm-se',
  top: 19,
  left: 8,
  rows: ['WW', 'WW', 'WW', 'WW', 'WW', 'WW', 'ww', 'ww'],
};

/** Near arm: fully visible, hanging over the near torso edge. */
export const NEAR_ARM_SE: AuthoredGrid = {
  name: 'near-arm-se',
  top: 18,
  left: 21,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', '.mm', '.mm'],
};

export const RUN_NEAR_ARM_SE: AuthoredGrid = {
  name: 'run-near-arm-se',
  top: 18,
  left: 21,
  rows: ['MMM.', 'MMM.', 'MMM.', 'MMM.', 'MMMm', '.Mmm', '..mm'],
};

export const RUN_FAR_ARM_SE: AuthoredGrid = {
  name: 'run-far-arm-se',
  top: 19,
  left: 8,
  rows: ['WW', 'WW', 'WW', 'WW', 'ww', 'ww'],
};

/**
 * SE stance: legs on separate hips, both feet stepping along the diagonal.
 * The far (west) foot plants one row higher and further back; each boot is
 * a diagonal step whose toe points to the lower-right.
 */
export const LEGS_SE_IDLE: AuthoredGrid = {
  name: 'legs-se-idle',
  top: 29,
  left: 10,
  rows: [
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.ggggPPPPP..',
    '.gggggPPPPP.',
    '..gggg.ppppp',
    '...ggg.ppppp',
    '.......ppppp',
    '........pppp',
  ],
};

/** Walk contact A: near leg reaches down-right, far leg trails up-left. */
export const LEGS_SE_WALK_0: AuthoredGrid = {
  name: 'legs-se-walk-0',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG.PPPPP.',
    '.GGGGG.PPPPP.',
    '.GGGGG.PPPPP.',
    '.GGGGG..PPPPP',
    '.gggg...PPPPP',
    '.ggggg..PPPPP',
    '..gggg..ppppp',
    '...ggg..ppppp',
    '.........pppp',
    '.........pppp',
    '..........ppp',
  ],
};

/** Walk passing: legs gather on their depth tracks. */
export const LEGS_SE_WALK_1: AuthoredGrid = {
  name: 'legs-se-walk-1',
  top: 29,
  left: 10,
  rows: [
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.ggggPPPPP..',
    '.gggggppppp.',
    '..gggg.ppppp',
    '...ggg.ppppp',
    '........pppp',
    '............',
  ],
};

/** Walk contact B: far leg reaches, near leg trails. */
export const LEGS_SE_WALK_2: AuthoredGrid = {
  name: 'legs-se-walk-2',
  top: 29,
  left: 10,
  rows: [
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGG.PPPPP',
    '.GGGGG.PPPPP',
    '..GGGGGPPPPP',
    '..gggggPPPP.',
    '..gggggPPPP.',
    '...ggggppppp',
    '....gggppppp',
    '.......pppp.',
    '............',
  ],
};

export const LEGS_SE_WALK_3 = { ...LEGS_SE_WALK_1, name: 'legs-se-walk-3' };

/** Run contact A: long diagonal stride, rear toe off the ground. */
export const LEGS_SE_RUN_0: AuthoredGrid = {
  name: 'legs-se-run-0',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGG...PPPPP.',
    '.gggg....PPPPP',
    '.ggggg...PPPPP',
    '..gggg...PPPPP',
    '...ggg...ppppp',
    '.........ppppp',
    '..........pppp',
    '..........pppp',
    '...........ppp',
  ],
};

/** Run gather: knees high, feet on their diagonal tracks. */
export const LEGS_SE_RUN_1: AuthoredGrid = {
  name: 'legs-se-run-1',
  top: 29,
  left: 10,
  rows: [
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.GGGGGPPPPP.',
    '.ggggPPPPP..',
    '.gggggppppp.',
    '..gggg.ppppp',
    '...ggg.pppp.',
    '............',
    '............',
    '............',
  ],
};

/** Run contact B: far leg drives forward along the diagonal. */
export const LEGS_SE_RUN_2: AuthoredGrid = {
  name: 'legs-se-run-2',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG.PPPPP.',
    '.GGGGG.PPPPP.',
    '..GGGGGPPPPP.',
    '..GGGGG.PPPP.',
    '...GGGGGpppp.',
    '...gggggpppp.',
    '....ggggpppp.',
    '.....gggppppp',
    '......ggppppp',
    '........pppp.',
    '.............',
  ],
};

export const LEGS_SE_RUN_3 = { ...LEGS_SE_RUN_1, name: 'legs-se-run-3' };
