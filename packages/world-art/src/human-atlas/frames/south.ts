/**
 * SOUTH — true front view. Hand-authored pixel layers.
 *
 * Symmetric shoulders, both feet square to the camera, face and front
 * outfit detail visible. Frame space is 32×40; planted soles rest on
 * row 39 and the midpoint between the feet is the frame centerline.
 */
import type { AuthoredGrid } from '../grid';

/** Face and skull. Hair overlays cover the crown and sides. */
export const HEAD_S: AuthoredGrid = {
  name: 'head-s',
  top: 3,
  left: 10,
  rows: [
    '..SSSSSSSS..',
    '.SSSSSSSSSS.',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'SSSESSSSESSS',
    'SSSESSSSESSS',
    'SSSSSSSSSSSS',
    'SSSSSSSSSSSS',
    'sSSSSSSSSSSs',
    '.SSSSSSSSSS.',
    '..ssssssss..',
  ],
};

/** Neck joins the head to the torso; never detached. */
export const NECK_S: AuthoredGrid = {
  name: 'neck-s',
  top: 15,
  left: 13,
  rows: ['ssssss', 'ssssss'],
};

/** Traveler torso: even shoulders, belt with a front buckle. */
export const TORSO_S_TRAVELER: AuthoredGrid = {
  name: 'torso-s-traveler',
  top: 17,
  left: 8,
  rows: [
    '..TTTTTTTTTTTT..',
    '.TTTTTTTTTTTTTT.',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTt',
    'ttTTTTTTTTTTTTtt',
    'tttttttttttttttt',
    'BBBBBBBAABBBBBBB',
    'BBBBBBBAABBBBBBB',
  ],
};

/** Sturdy torso: intentionally broader shoulders and chest, same head. */
export const TORSO_S_STURDY: AuthoredGrid = {
  name: 'torso-s-sturdy',
  top: 17,
  left: 6,
  rows: [
    '...TTTTTTTTTTTT...',
    '.TTTTTTTTTTTTTTTT.',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'tTTTTTTTTTTTTTTTTt',
    'ttTTTTTTTTTTTTTTtt',
    'tttttttttttttttttt',
    '.BBBBBBBBAABBBBBB.',
    '.BBBBBBBBAABBBBBB.',
  ],
};

/** Camera-left arm (character's right), seated below the shoulder curve. */
export const FAR_ARM_S: AuthoredGrid = {
  name: 'far-arm-s',
  top: 19,
  left: 5,
  rows: ['WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'ww.', 'ww.'],
};

/** Camera-right arm (character's left). */
export const NEAR_ARM_S: AuthoredGrid = {
  name: 'near-arm-s',
  top: 19,
  left: 24,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', 'MMM', '.mm', '.mm'],
};

/** Run arms: bent at the elbow, fists raised. */
export const RUN_FAR_ARM_S: AuthoredGrid = {
  name: 'run-far-arm-s',
  top: 19,
  left: 5,
  rows: ['WWW', 'WWW', 'WWW', 'WWW', 'WWW', 'ww.', 'ww.'],
};

export const RUN_NEAR_ARM_S: AuthoredGrid = {
  name: 'run-near-arm-s',
  top: 19,
  left: 24,
  rows: ['MMM', 'MMM', 'MMM', 'MMM', 'MMM', '.mm', '.mm'],
};

/**
 * Front stance: both feet face the camera, squarely planted, with a slight
 * outward splay at the soles. Far (camera-left) leg wears the darker shade.
 */
export const LEGS_S_IDLE: AuthoredGrid = {
  name: 'legs-s-idle',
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
    'qqqqqq..qqqqqq',
    'gggggg..pppppp',
    'gggggg..pppppp',
    'gggggg..pppppp',
  ],
};

/** Walk contact A: camera-left leg lifted mid-step, right planted. */
export const LEGS_S_WALK_0: AuthoredGrid = {
  name: 'legs-s-walk-0',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    'qqqqqq..PPPPP.',
    'gggggg..PPPPP.',
    'gggggg..qqqqqq',
    'gggggg..pppppp',
    '........pppppp',
    '........pppppp',
  ],
};

/** Walk passing: both legs under the body. */
export const LEGS_S_WALK_1: AuthoredGrid = {
  name: 'legs-s-walk-1',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    'qqqqqq..qqqqqq',
    'gggggg..pppppp',
    'gggggg..pppppp',
    'gggggg..pppppp',
    'gggggg..pppppp',
  ],
};

/** Walk contact B: camera-right leg lifted, left planted. */
export const LEGS_S_WALK_2: AuthoredGrid = {
  name: 'legs-s-walk-2',
  top: 29,
  left: 9,
  rows: [
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..PPPPP.',
    '.GGGGG..qqqqqq',
    '.GGGGG..pppppp',
    'qqqqqq..pppppp',
    'gggggg..pppppp',
    'gggggg........',
    'gggggg........',
  ],
};

export const LEGS_S_WALK_3 = { ...LEGS_S_WALK_1, name: 'legs-s-walk-3' };

/** Run contact A: stronger lift, wider stance. */
export const LEGS_S_RUN_0: AuthoredGrid = {
  name: 'legs-s-run-0',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    'qqqqqq....PPPPP.',
    'gggggg....PPPPP.',
    'gggggg....PPPPP.',
    '..........qqqqqq',
    '..........pppppp',
    '..........pppppp',
    '..........pppppp',
  ],
};

export const LEGS_S_RUN_1: AuthoredGrid = {
  name: 'legs-s-run-1',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    'qqqqqq....qqqqqq',
    'gggggg....pppppp',
    'gggggg....pppppp',
    'gggggg....pppppp',
    'gggggg....pppppp',
  ],
};

export const LEGS_S_RUN_2: AuthoredGrid = {
  name: 'legs-s-run-2',
  top: 29,
  left: 8,
  rows: [
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....PPPPP.',
    '.GGGGG....qqqqqq',
    '.GGGGG....pppppp',
    '.GGGGG....pppppp',
    'qqqqqq..........',
    'gggggg..........',
    'gggggg..........',
    'gggggg..........',
  ],
};

export const LEGS_S_RUN_3 = { ...LEGS_S_RUN_1, name: 'legs-s-run-3' };
