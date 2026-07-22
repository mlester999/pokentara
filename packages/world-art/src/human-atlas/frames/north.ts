/**
 * NORTH — true back view. Hand-authored pixel layers.
 *
 * Symmetric back shoulders, shoulder-blade shading, plain belt (no
 * buckle), heels toward the camera, and no face — the hair overlays
 * cover the whole back of the head.
 */
import type { AuthoredGrid } from '../grid';

/** Back of the skull; every hair style covers this fully. */
export const HEAD_N: AuthoredGrid = {
  name: 'head-n',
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
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'sSSSSSSSSSSs',
    '.SSSSSSSSSS.',
    '..ssssssss..',
  ],
};

export const NECK_N: AuthoredGrid = {
  name: 'neck-n',
  top: 15,
  left: 13,
  rows: ['ssssss', 'ssssss'],
};

/** Back torso: even shoulders, shoulder-blade shading, plain belt. */
export const TORSO_N_TRAVELER: AuthoredGrid = {
  name: 'torso-n-traveler',
  top: 17,
  left: 8,
  rows: [
    '..TTTTTTTTTTTT..',
    '.TTTTTTTTTTTTTT.',
    'tTTtTTTTTTTTtTTt',
    'tTTtTTTTTTTTtTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'ttTTTTTTTTTTTTtt',
    'tttttttttttttttt',
    'BBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBB',
  ],
};

export const TORSO_N_STURDY: AuthoredGrid = {
  name: 'torso-n-sturdy',
  top: 17,
  left: 6,
  rows: [
    '...TTTTTTTTTTTT...',
    '.TTTTTTTTTTTTTTTT.',
    'tTTTtTTTTTTTTtTTTt',
    'tTTTtTTTTTTTTtTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'ttTTTTTTTTTTTTTTtt',
    'tttttttttttttttttt',
    '.BBBBBBBBBBBBBBBB.',
    '.BBBBBBBBBBBBBBBB.',
  ],
};

/** From behind, the character's left arm is on the camera's left. */
export const FAR_ARM_N: AuthoredGrid = {
  name: 'far-arm-n',
  top: 19,
  left: 5,
  rows: ['WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'ww.', 'ww.'],
};

export const NEAR_ARM_N: AuthoredGrid = {
  name: 'near-arm-n',
  top: 19,
  left: 24,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', '.mm', '.mm'],
};

export const RUN_FAR_ARM_N: AuthoredGrid = {
  name: 'run-far-arm-n',
  top: 19,
  left: 5,
  rows: ['WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'ww.', 'ww.'],
};

export const RUN_NEAR_ARM_N: AuthoredGrid = {
  name: 'run-near-arm-n',
  top: 19,
  left: 24,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', '.mm', '.mm'],
};

/**
 * Back stance: straight-set legs, boots exactly as wide as the trousers —
 * no front splay, no toe highlight — so the feet read as heels.
 */
export const LEGS_N_IDLE: AuthoredGrid = {
  name: 'legs-n-idle',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
  ],
};

export const LEGS_N_WALK_0: AuthoredGrid = {
  name: 'legs-n-walk-0',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.ggggg..PPPPP.',
    '.ggggg..PPPPP.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '........ppppp.',
    '........ppppp.',
  ],
};

export const LEGS_N_WALK_1: AuthoredGrid = {
  name: 'legs-n-walk-1',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
  ],
};

export const LEGS_N_WALK_2: AuthoredGrid = {
  name: 'legs-n-walk-2',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..ppppp.',
    '.GGGGG..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg..ppppp.',
    '.ggggg........',
    '.ggggg........',
  ],
};

export const LEGS_N_WALK_3 = { ...LEGS_N_WALK_1, name: 'legs-n-walk-3' };

export const LEGS_N_RUN_0: AuthoredGrid = {
  name: 'legs-n-run-0',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.ggggg....PPPPP.',
    '.ggggg....PPPPP.',
    '.ggggg....PPPPP.',
    '..........ppppp.',
    '..........ppppp.',
    '..........ppppp.',
    '..........ppppp.',
  ],
};

export const LEGS_N_RUN_1: AuthoredGrid = {
  name: 'legs-n-run-1',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.ggggg....ppppp.',
    '.ggggg....ppppp.',
    '.ggggg....ppppp.',
    '.ggggg....ppppp.',
    '.ggggg....ppppp.',
  ],
};

export const LEGS_N_RUN_2: AuthoredGrid = {
  name: 'legs-n-run-2',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....ppppp.',
    '.GGGGG....ppppp.',
    '.GGGGG....ppppp.',
    '.ggggg..........',
    '.ggggg..........',
    '.ggggg..........',
    '.ggggg..........',
  ],
};

export const LEGS_N_RUN_3 = { ...LEGS_N_RUN_1, name: 'legs-n-run-3' };
