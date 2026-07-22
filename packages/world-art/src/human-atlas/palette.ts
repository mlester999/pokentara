/**
 * Palette-slot characters used by the authored human-atlas grids and their
 * resolution to concrete appearance colors.
 *
 * Slots are semantic (near boot vs far boot, near sleeve vs far sleeve) so
 * recoloring never touches anatomy and tests can extract body-region masks
 * (feet, legs, torso, arms, head) straight from the authored data.
 */
import type { CharacterPalette } from '../palette';

/** All palette-slot characters that may appear in an authored grid. */
export const SLOT_CHARS = {
  empty: '.',
  skin: 'S',
  skinShade: 's',
  eye: 'E',
  tunic: 'T',
  tunicShade: 't',
  belt: 'B',
  accent: 'A',
  nearSleeve: 'M',
  nearHand: 'm',
  farSleeve: 'W',
  farHand: 'w',
  nearPant: 'P',
  farPant: 'G',
  nearBoot: 'p',
  farBoot: 'g',
  bootLight: 'q',
  hair: 'H',
  hairShade: 'h',
} as const;

export type SlotChar = (typeof SLOT_CHARS)[keyof typeof SLOT_CHARS];

export const KNOWN_CHARS: ReadonlySet<string> = new Set(Object.values(SLOT_CHARS));

/** Fixed eye color shared by every appearance (matches the Phase 1 look). */
const EYE_COLOR = '#2b2420';

/** Deterministic scale for derived shades (clamped, no antialiasing). */
function scale(hex: string, factor: number): string {
  const raw = hex.replace('#', '');
  const channel = (i: number) =>
    Math.min(255, Math.max(0, Math.round(parseInt(raw.slice(i, i + 2), 16) * factor)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}

/** Resolve every slot character to a concrete color for one appearance. */
export function slotColors(pal: CharacterPalette): ReadonlyMap<string, string> {
  return new Map<string, string>([
    [SLOT_CHARS.skin, pal.skin],
    [SLOT_CHARS.skinShade, pal.skinShade],
    [SLOT_CHARS.eye, EYE_COLOR],
    [SLOT_CHARS.tunic, pal.tunic],
    [SLOT_CHARS.tunicShade, pal.tunicShade],
    [SLOT_CHARS.belt, pal.boots],
    [SLOT_CHARS.accent, pal.accent],
    [SLOT_CHARS.nearSleeve, pal.tunic],
    [SLOT_CHARS.nearHand, pal.skin],
    [SLOT_CHARS.farSleeve, scale(pal.tunicShade, 0.82)],
    [SLOT_CHARS.farHand, pal.skinShade],
    [SLOT_CHARS.nearPant, pal.pants],
    [SLOT_CHARS.farPant, scale(pal.pants, 0.8)],
    [SLOT_CHARS.nearBoot, pal.boots],
    [SLOT_CHARS.farBoot, scale(pal.boots, 0.8)],
    [SLOT_CHARS.bootLight, scale(pal.boots, 1.45)],
    [SLOT_CHARS.hair, pal.hair],
    [SLOT_CHARS.hairShade, pal.hairShade],
  ]);
}
