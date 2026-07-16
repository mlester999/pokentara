/**
 * Versioned human-character appearance schema. Every field is a closed set
 * of asset identifiers — clients can never submit sprite paths, URLs or
 * arbitrary colors. The identifiers map to procedural palettes/painters in
 * @pokentara/world-art; adding a cosmetic later means adding an id here, a
 * painter mapping there and a database CHECK entry in a migration.
 */
import { z } from 'zod';

export const APPEARANCE_VERSION = 1;

export const BODY_VARIANTS = ['traveler', 'sturdy'] as const;
export const SKIN_TONES = [
  'tone-porcelain',
  'tone-sand',
  'tone-honey',
  'tone-amber',
  'tone-umber',
  'tone-ebony',
] as const;
export const HAIR_STYLES = ['crop', 'fringe', 'tied', 'long'] as const;
export const HAIR_COLORS = [
  'hair-black',
  'hair-brown',
  'hair-chestnut',
  'hair-blond',
  'hair-copper',
  'hair-slate',
] as const;
export const OUTFIT_PALETTES = [
  'outfit-teal',
  'outfit-rust',
  'outfit-moss',
  'outfit-plum',
  'outfit-sand',
  'outfit-slate',
] as const;
export const ACCENT_COLORS = [
  'accent-gold',
  'accent-coral',
  'accent-sky',
  'accent-lilac',
  'accent-mint',
  'accent-ash',
] as const;

export type BodyVariant = (typeof BODY_VARIANTS)[number];
export type SkinTone = (typeof SKIN_TONES)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type HairColor = (typeof HAIR_COLORS)[number];
export type OutfitPalette = (typeof OUTFIT_PALETTES)[number];
export type AccentColor = (typeof ACCENT_COLORS)[number];

export const appearanceSchemaV1 = z.object({
  version: z.literal(APPEARANCE_VERSION),
  bodyVariant: z.enum(BODY_VARIANTS),
  skinTone: z.enum(SKIN_TONES),
  hairStyle: z.enum(HAIR_STYLES),
  hairColor: z.enum(HAIR_COLORS),
  outfitPalette: z.enum(OUTFIT_PALETTES),
  accentColor: z.enum(ACCENT_COLORS),
});

export type CharacterAppearance = z.infer<typeof appearanceSchemaV1>;

export const defaultAppearance: CharacterAppearance = {
  version: APPEARANCE_VERSION,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
};

export interface AppearanceParseResult {
  ok: boolean;
  appearance: CharacterAppearance | null;
}

/**
 * Strictly parse an untrusted appearance payload. Unknown asset ids,
 * missing fields, wrong versions and malformed shapes are all rejected —
 * there is no partial acceptance and no silent defaulting on the server.
 */
export function parseAppearance(raw: unknown): AppearanceParseResult {
  const parsed = appearanceSchemaV1.safeParse(raw);
  if (!parsed.success) return { ok: false, appearance: null };
  return { ok: true, appearance: parsed.data };
}
