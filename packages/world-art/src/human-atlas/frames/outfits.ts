/**
 * NPC outfit overlays — hand-authored per variant and facing, composed
 * directly over the torso layer so they rotate with the body.
 *
 * warden: mustard shoulder mantle with a dark clasp (front views only).
 * keeper: cream apron bib with waist ties; from behind, the ties knot at
 * the small of the back.
 */
import type { AuthoredGrid } from '../grid';
import type { CanonicalFacing } from '../manifest';

const WARDEN_S: AuthoredGrid = {
  name: 'outfit-warden-s',
  top: 17,
  left: 7,
  rows: [
    '...AAAAAAAAAAAA...',
    '.AAAAAAAAAAAAAAAA.',
    'AAAAAAAAAAAAAAAAAA',
    'AAAAAAAABBAAAAAAAA',
    '.AAAAAA....AAAAAA.',
  ],
};

const WARDEN_E: AuthoredGrid = {
  name: 'outfit-warden-e',
  top: 17,
  left: 11,
  rows: [
    '..AAAAAAAA..',
    'AAAAAAAAAAAA',
    'AAAAAAAAAAAA',
    'AAAAAAAAABBA',
    '.AAAAAAAAAA.',
  ],
};

const WARDEN_SE: AuthoredGrid = {
  name: 'outfit-warden-se',
  top: 17,
  left: 9,
  rows: [
    '.....AAAAAAAA.',
    '..AAAAAAAAAAAA',
    '.AAAAAAAAAAAAA',
    'AAAAAAAAAABBAA',
    '.AAAAAA...AAA.',
  ],
};

const WARDEN_NE: AuthoredGrid = {
  name: 'outfit-warden-ne',
  top: 17,
  left: 9,
  rows: [
    '.....AAAAAAAA.',
    '..AAAAAAAAAAAA',
    '.AAAAAAAAAAAAA',
    'AAAAAAAAAAAAAA',
    '.AAAAAAAAAAAA.',
  ],
};

const WARDEN_N: AuthoredGrid = {
  name: 'outfit-warden-n',
  top: 17,
  left: 7,
  rows: [
    '...AAAAAAAAAAAA...',
    '.AAAAAAAAAAAAAAAA.',
    'AAAAAAAAAAAAAAAAAA',
    'AAAAAAAAAAAAAAAAAA',
    '.AAAAAAAAAAAAAAAA.',
  ],
};

const KEEPER_S: AuthoredGrid = {
  name: 'outfit-keeper-s',
  top: 19,
  left: 12,
  rows: [
    'A......A',
    'A......A',
    'AAAAAAAA',
    'AAAAAAAA',
    'AAAAAAAA',
    'AAAAAAAA',
    'AAAAAAAA',
    'AAAAAAAA',
  ],
};

const KEEPER_E: AuthoredGrid = {
  name: 'outfit-keeper-e',
  top: 19,
  left: 18,
  rows: ['..A', '..A', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA', 'AAA'],
};

const KEEPER_SE: AuthoredGrid = {
  name: 'outfit-keeper-se',
  top: 19,
  left: 14,
  rows: [
    'A.....A',
    'A.....A',
    'AAAAAAA',
    'AAAAAAA',
    'AAAAAAA',
    'AAAAAAA',
    'AAAAAAA',
    'AAAAAAA',
  ],
};

/** Seen from behind: crossed straps and the waist knot. */
const KEEPER_NE: AuthoredGrid = {
  name: 'outfit-keeper-ne',
  top: 19,
  left: 13,
  rows: [
    'A.....A',
    '.A...A.',
    '..A.A..',
    '...A...',
    '..A.A..',
    '.......',
    '..AAA..',
    '..AAA..',
  ],
};

const KEEPER_N: AuthoredGrid = {
  name: 'outfit-keeper-n',
  top: 19,
  left: 12,
  rows: [
    'A......A',
    '.A....A.',
    '..A..A..',
    '...AA...',
    '..A..A..',
    '........',
    '...AAA..',
    '...AAA..',
  ],
};

export type OutfitVariant = 'warden' | 'keeper';

export const OUTFIT_OVERLAYS: Readonly<
  Record<OutfitVariant, Readonly<Record<CanonicalFacing, AuthoredGrid>>>
> = {
  warden: { s: WARDEN_S, e: WARDEN_E, se: WARDEN_SE, ne: WARDEN_NE, n: WARDEN_N },
  keeper: { s: KEEPER_S, e: KEEPER_E, se: KEEPER_SE, ne: KEEPER_NE, n: KEEPER_N },
};
