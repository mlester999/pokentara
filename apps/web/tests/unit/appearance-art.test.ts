/**
 * Every appearance identifier the schema accepts must map to real art, and
 * every option must produce a visibly different palette — the Phase 2 rule
 * is that no displayed option may be cosmetic-only or unfinished.
 */
import { describe, expect, it } from 'vitest';
import {
  ACCENT_COLORS,
  BODY_VARIANTS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_PALETTES,
  SKIN_TONES,
  defaultAppearance,
} from '@pokentara/account-core';
import {
  APPEARANCE_ACCENTS,
  APPEARANCE_BODY_VARIANTS,
  APPEARANCE_HAIR_COLORS,
  APPEARANCE_HAIR_STYLES,
  APPEARANCE_OUTFITS,
  APPEARANCE_SKIN_TONES,
  appearancePalette,
  playerPalette,
} from '@pokentara/world-art';

describe('appearance art coverage', () => {
  it('maps every skin tone to distinct colors', () => {
    const values = SKIN_TONES.map((id) => {
      const entry = APPEARANCE_SKIN_TONES[id];
      expect(entry, id).toBeDefined();
      return entry!.skin;
    });
    expect(new Set(values).size).toBe(SKIN_TONES.length);
  });

  it('maps every hair color to distinct colors', () => {
    const values = HAIR_COLORS.map((id) => {
      const entry = APPEARANCE_HAIR_COLORS[id];
      expect(entry, id).toBeDefined();
      return entry!.hair;
    });
    expect(new Set(values).size).toBe(HAIR_COLORS.length);
  });

  it('maps every outfit palette to distinct colors', () => {
    const values = OUTFIT_PALETTES.map((id) => {
      const entry = APPEARANCE_OUTFITS[id];
      expect(entry, id).toBeDefined();
      return entry!.tunic;
    });
    expect(new Set(values).size).toBe(OUTFIT_PALETTES.length);
  });

  it('maps every accent color to distinct colors', () => {
    const values = ACCENT_COLORS.map((id) => {
      const entry = APPEARANCE_ACCENTS[id];
      expect(entry, id).toBeDefined();
      return entry!;
    });
    expect(new Set(values).size).toBe(ACCENT_COLORS.length);
  });

  it('covers every hair style and body variant silhouette', () => {
    for (const style of HAIR_STYLES) expect(APPEARANCE_HAIR_STYLES).toContain(style);
    for (const variant of BODY_VARIANTS) expect(APPEARANCE_BODY_VARIANTS).toContain(variant);
  });

  it('renders the default appearance as the original Wanderer palette', () => {
    // Local mode must stay pixel-identical to the accepted Phase 1 look.
    expect(appearancePalette(defaultAppearance)).toEqual(playerPalette);
  });

  it('falls back safely for unknown identifiers instead of crashing', () => {
    const palette = appearancePalette({
      bodyVariant: 'unknown',
      skinTone: 'unknown',
      hairStyle: 'unknown',
      hairColor: 'unknown',
      outfitPalette: 'unknown',
      accentColor: 'unknown',
    });
    expect(palette).toEqual(playerPalette);
  });
});
