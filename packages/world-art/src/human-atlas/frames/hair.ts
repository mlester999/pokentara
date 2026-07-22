/**
 * Hair overlays — hand-authored per style and facing.
 *
 * `front` composites over the head; `back` (long hair) composites behind
 * the torso so falls sit at the correct depth. Every style covers the
 * whole back of the skull on N and NE so back views read as hair, and
 * follows the head bob through the same authored per-frame offset as the
 * head layer.
 */
import type { AuthoredGrid } from '../grid';
import type { CanonicalFacing } from '../manifest';

export interface HairSet {
  readonly front: AuthoredGrid;
  readonly back?: AuthoredGrid;
}

export type HairStyleName = 'crop' | 'fringe' | 'tied' | 'long';

const CROP_S: AuthoredGrid = {
  name: 'hair-crop-s',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHh......hHH',
    'Hh........hH',
    '.h........h.',
  ],
};

const CROP_E: AuthoredGrid = {
  name: 'hair-crop-e',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH...',
    '.HHHHHHHHHH..',
    'HHHHHHHHHHHH.',
    'HHHHHHHHHHHH.',
    'HHHHHHHHHHHh.',
    'HHHHHHhhhh...',
    'HHHHh........',
    'HHHh.........',
    'HHh..........',
    'Hh...........',
  ],
};

const CROP_SE: AuthoredGrid = {
  name: 'hair-crop-se',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHh',
    'HHHHhh...hhH',
    'HHHh........',
    'HHh.........',
    'Hh..........',
  ],
};

const CROP_NE: AuthoredGrid = {
  name: 'hair-crop-ne',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHh',
    'HHHHHHHHHHh.',
    'hHHHHHHHHHh.',
    'hHHHHHHHHh..',
    '.hhHHHHhh...',
  ],
};

const CROP_N: AuthoredGrid = {
  name: 'hair-crop-n',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'hHHHHHHHHHHh',
    '.hHHHHHHHHh.',
    '..hhhhhhhh..',
  ],
};

const FRINGE_S: AuthoredGrid = {
  name: 'hair-fringe-s',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HhhHHhhHHhhH',
    '.h........h.',
  ],
};

const FRINGE_E: AuthoredGrid = {
  name: 'hair-fringe-e',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH...',
    '.HHHHHHHHHH..',
    'HHHHHHHHHHHH.',
    'HHHHHHHHHHHH.',
    'HHHHHHHHHHHH.',
    'HHHHHHhhHHhh.',
    'HHHHh........',
    'HHHh.........',
    'HHh..........',
    'Hh...........',
  ],
};

const FRINGE_SE: AuthoredGrid = {
  name: 'hair-fringe-se',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHhhHHhhHh',
    'HHHh........',
    'HHh.........',
    'Hh..........',
  ],
};

const TIED_KNOT_S: readonly string[] = ['....hHHh....', '....HHHH....'];

const TIED_S: AuthoredGrid = {
  name: 'hair-tied-s',
  top: 1,
  left: 10,
  rows: [
    ...TIED_KNOT_S,
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHh......hHH',
    'Hh........h.',
    '.h..........',
  ],
};

const TIED_E: AuthoredGrid = {
  name: 'hair-tied-e',
  top: 1,
  left: 10,
  rows: [
    '..hHHh.......',
    '..HHHH.......',
    '..HHHHHHHH...',
    '.HHHHHHHHHH..',
    'HHHHHHHHHHHH.',
    'HHHHHHHHHHHH.',
    'HHHHHHHHHHHh.',
    'HHHHHHhhhh...',
    'HHHHh........',
    'HHHh.........',
    'HHh..........',
    'Hh...........',
  ],
};

const TIED_SE: AuthoredGrid = {
  name: 'hair-tied-se',
  top: 1,
  left: 10,
  rows: [
    '...hHHh.....',
    '...HHHH.....',
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHh',
    'HHHHhh...hhH',
    'HHHh........',
    'HHh.........',
    'Hh..........',
  ],
};

const TIED_NE: AuthoredGrid = {
  name: 'hair-tied-ne',
  top: 1,
  left: 10,
  rows: [
    '....hHHh....',
    '....HHHH....',
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHh',
    'HHHHHHHHHHh.',
    'hHHHHHHHHHh.',
    'hHHHHHHHHh..',
    '.hhHHHHhh...',
  ],
};

const TIED_N: AuthoredGrid = {
  name: 'hair-tied-n',
  top: 1,
  left: 10,
  rows: [
    '....hHHh....',
    '....HHHH....',
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'hHHHHHHHHHHh',
    '.hHHHHHHHHh.',
    '..hhhhhhhh..',
  ],
};

const LONG_S_FRONT: AuthoredGrid = {
  name: 'hair-long-s-front',
  top: 3,
  left: 9,
  rows: [
    '...HHHHHHHH...',
    '..HHHHHHHHHH..',
    '.HHHHHHHHHHHH.',
    '.HHHHHHHHHHHH.',
    '.HHHHHHHHHHHH.',
    '.HHh......hHH.',
    'HHh........hHH',
    'HHh........hHH',
    'HH..........HH',
    'HH..........HH',
    'Hh..........hH',
    'Hh..........hH',
    'hh..........hh',
  ],
};

/** Falls behind the shoulders, visible beside the torso. */
const LONG_S_BACK: AuthoredGrid = {
  name: 'hair-long-s-back',
  top: 16,
  left: 8,
  rows: [
    'HH............HH',
    'HH............HH',
    'Hh............hH',
    'hh............hh',
  ],
};

const LONG_E_FRONT: AuthoredGrid = {
  name: 'hair-long-e-front',
  top: 3,
  left: 9,
  rows: [
    '...HHHHHHHH...',
    '..HHHHHHHHHH..',
    '.HHHHHHHHHHHH.',
    '.HHHHHHHHHHHH.',
    '.HHHHHHHHHHHh.',
    '.HHHHHHhhhh...',
    'HHHHHh........',
    'HHHHh.........',
    'HHHH..........',
    'HHHH..........',
    'HHHh..........',
    'HHh...........',
    'hh............',
  ],
};

/** Swept mass falling down the trailing (west) side of the back. */
const LONG_E_BACK: AuthoredGrid = {
  name: 'hair-long-e-back',
  top: 16,
  left: 9,
  rows: ['HHh', 'HHh', 'HHh', 'Hhh', 'Hh.', 'hh.'],
};

const LONG_SE_FRONT: AuthoredGrid = {
  name: 'hair-long-se-front',
  top: 3,
  left: 9,
  rows: [
    '...HHHHHHHH...',
    '..HHHHHHHHHH..',
    '.HHHHHHHHHHHH.',
    '.HHHHHHHHHHHH.',
    '.HHHHHHHHHHHh.',
    '.HHHHhh...hhH.',
    'HHHHh.........',
    'HHHh..........',
    'HHHH..........',
    'HHHh..........',
    'HHh...........',
    'Hh............',
    'hh............',
  ],
};

const LONG_SE_BACK: AuthoredGrid = {
  name: 'hair-long-se-back',
  top: 16,
  left: 8,
  rows: ['HHh', 'HHh', 'HHh', 'Hhh', 'Hh.', 'hh.'],
};

const LONG_NE_FRONT: AuthoredGrid = {
  name: 'hair-long-ne-front',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHh',
    'HHHHHHHHHHHh',
    'HHHHHHHHHHh.',
    'HHHHHHHHHHh.',
    'HHHHHHHHHh..',
    'hHHHHHHHh...',
    'hHHHHHHHh...',
    '.hHHHHHh....',
    '.hHHHHh.....',
    '..hhhh......',
  ],
};

const LONG_N_FRONT: AuthoredGrid = {
  name: 'hair-long-n-front',
  top: 3,
  left: 10,
  rows: [
    '..HHHHHHHH..',
    '.HHHHHHHHHH.',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'HHHHHHHHHHHH',
    'hHHHHHHHHHHh',
    'hHHHHHHHHHHh',
    '.hHHHHHHHHh.',
    '.hHHHHHHHHh.',
    '..hhhhhhhh..',
  ],
};

export const HAIR_STYLES: Readonly<
  Record<HairStyleName, Readonly<Record<CanonicalFacing, HairSet>>>
> = {
  crop: {
    s: { front: CROP_S },
    e: { front: CROP_E },
    se: { front: CROP_SE },
    ne: { front: CROP_NE },
    n: { front: CROP_N },
  },
  fringe: {
    s: { front: FRINGE_S },
    e: { front: FRINGE_E },
    se: { front: FRINGE_SE },
    // The fringe is invisible from behind; the back silhouette matches crop.
    ne: { front: CROP_NE },
    n: { front: CROP_N },
  },
  tied: {
    s: { front: TIED_S },
    e: { front: TIED_E },
    se: { front: TIED_SE },
    ne: { front: TIED_NE },
    n: { front: TIED_N },
  },
  long: {
    s: { front: LONG_S_FRONT, back: LONG_S_BACK },
    e: { front: LONG_E_FRONT, back: LONG_E_BACK },
    se: { front: LONG_SE_FRONT, back: LONG_SE_BACK },
    ne: { front: LONG_NE_FRONT },
    n: { front: LONG_N_FRONT },
  },
};
