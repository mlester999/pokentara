/**
 * Appearance-driven player painting (Phase 2). Maps the validated
 * appearance identifiers (see @pokentara/account-core) to original
 * Pokentara palettes and paints the player spritesheet and HUD portrait.
 *
 * Identifiers are looked up defensively: rendering an unknown id falls back
 * to the default look instead of crashing the client — authoritative
 * rejection of unknown ids happens on the server and in the database, never
 * here. Coverage of every valid id is unit-tested against account-core.
 */
import type { CharacterPalette } from './palette';
import { makeCanvas, px } from './palette';
import { paintCharacterSheet, type HairStyleId, type PaintedSheet } from './character';

export interface AppearanceInput {
  bodyVariant: string;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  outfitPalette: string;
  accentColor: string;
}

export const APPEARANCE_SKIN_TONES: Record<string, { skin: string; skinShade: string }> = {
  'tone-porcelain': { skin: '#f0d8c0', skinShade: '#d8bda1' },
  'tone-sand': { skin: '#eccaa2', skinShade: '#d3af85' },
  'tone-honey': { skin: '#e8b98a', skinShade: '#d0a172' },
  'tone-amber': { skin: '#c9905e', skinShade: '#b17a4b' },
  'tone-umber': { skin: '#a06c46', skinShade: '#895937' },
  'tone-ebony': { skin: '#74503a', skinShade: '#5f402d' },
};

export const APPEARANCE_HAIR_COLORS: Record<string, { hair: string; hairShade: string }> = {
  'hair-black': { hair: '#322c30', hairShade: '#262125' },
  'hair-brown': { hair: '#6b3a2a', hairShade: '#57291d' },
  'hair-chestnut': { hair: '#8f4a2e', hairShade: '#763a24' },
  'hair-blond': { hair: '#c9a35c', hairShade: '#ad8746' },
  'hair-copper': { hair: '#b45a2e', hairShade: '#96461f' },
  'hair-slate': { hair: '#7d8592', hairShade: '#656d7a' },
};

export const APPEARANCE_OUTFITS: Record<
  string,
  { tunic: string; tunicShade: string; pants: string; boots: string }
> = {
  'outfit-teal': { tunic: '#2e6f6a', tunicShade: '#265b58', pants: '#3a4256', boots: '#4a3b2c' },
  'outfit-rust': { tunic: '#9c4a2c', tunicShade: '#813a20', pants: '#45392f', boots: '#382c22' },
  'outfit-moss': { tunic: '#5b7a3e', tunicShade: '#4a6531', pants: '#3c4736', boots: '#40342a' },
  'outfit-plum': { tunic: '#6d4a6e', tunicShade: '#583c59', pants: '#4c3a4e', boots: '#3a2f3c' },
  'outfit-sand': { tunic: '#ab8756', tunicShade: '#927145', pants: '#55483a', boots: '#453a2b' },
  'outfit-slate': { tunic: '#4c5668', tunicShade: '#3e4757', pants: '#333b4a', boots: '#2f3542' },
};

export const APPEARANCE_ACCENTS: Record<string, string> = {
  'accent-gold': '#e0a458',
  'accent-coral': '#e0796a',
  'accent-sky': '#74b4d8',
  'accent-lilac': '#a98cc9',
  'accent-mint': '#7cc9a4',
  'accent-ash': '#aab2be',
};

export const APPEARANCE_HAIR_STYLES: readonly HairStyleId[] = ['crop', 'fringe', 'tied', 'long'];
export const APPEARANCE_BODY_VARIANTS: readonly string[] = ['traveler', 'sturdy'];

const FALLBACK: AppearanceInput = {
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
};

/** Resolve an appearance to a concrete character palette (safe fallbacks). */
export function appearancePalette(appearance: AppearanceInput): CharacterPalette {
  const skin =
    APPEARANCE_SKIN_TONES[appearance.skinTone] ?? APPEARANCE_SKIN_TONES[FALLBACK.skinTone]!;
  const hair =
    APPEARANCE_HAIR_COLORS[appearance.hairColor] ?? APPEARANCE_HAIR_COLORS[FALLBACK.hairColor]!;
  const outfit =
    APPEARANCE_OUTFITS[appearance.outfitPalette] ?? APPEARANCE_OUTFITS[FALLBACK.outfitPalette]!;
  const accent =
    APPEARANCE_ACCENTS[appearance.accentColor] ?? APPEARANCE_ACCENTS[FALLBACK.accentColor]!;
  return { ...skin, ...hair, ...outfit, accent };
}

function resolveHairStyle(raw: string): HairStyleId {
  return (APPEARANCE_HAIR_STYLES as readonly string[]).includes(raw)
    ? (raw as HairStyleId)
    : 'crop';
}

/** Paint the player's eight-direction spritesheet for an appearance. */
export function paintAppearanceSheet(appearance: AppearanceInput): PaintedSheet {
  return paintCharacterSheet(appearancePalette(appearance), 'traveler', {
    hairStyle: resolveHairStyle(appearance.hairStyle),
    broad: appearance.bodyVariant === 'sturdy',
  });
}

/**
 * Head-and-shoulders portrait for the HUD identity card and the onboarding
 * preview card. Mirrors paintPortraitDataUrl but renders the appearance's
 * hair style, body breadth and colors.
 */
export function paintAppearancePortraitDataUrl(appearance: AppearanceInput): string {
  const pal = appearancePalette(appearance);
  const hairStyle = resolveHairStyle(appearance.hairStyle);
  const broad = appearance.bodyVariant === 'sturdy';
  const [canvas, ctx] = makeCanvas(20, 20);
  // Backdrop wash.
  px(ctx, 0, 0, 20, 20, '#18202f');
  px(ctx, 0, 14, 20, 6, '#141b28');
  // Shoulders.
  if (broad) {
    px(ctx, 3, 14, 14, 6, pal.tunic);
  } else {
    px(ctx, 4, 14, 12, 6, pal.tunic);
  }
  // Head.
  px(ctx, 6, 4, 8, 6, pal.skin);
  px(ctx, 7, 10, 6, 1, pal.skinShade);
  // Hair cap.
  px(ctx, 6, 2, 8, 3, pal.hair);
  px(ctx, 6, 5, 1, 2, pal.hair);
  px(ctx, 13, 5, 1, 2, pal.hair);
  if (hairStyle === 'fringe') {
    px(ctx, 6, 5, 8, 1, pal.hair);
  }
  if (hairStyle === 'long') {
    px(ctx, 5, 4, 1, 12, pal.hair);
    px(ctx, 14, 4, 1, 12, pal.hair);
  }
  if (hairStyle === 'tied') {
    px(ctx, 8, 1, 1, 1, pal.hairShade);
    px(ctx, 9, 0, 2, 2, pal.hair);
    px(ctx, 11, 1, 1, 1, pal.hairShade);
  }
  // Eyes.
  px(ctx, 8, 7, 1, 1, '#2b2420');
  px(ctx, 11, 7, 1, 1, '#2b2420');
  return canvas.toDataURL();
}
