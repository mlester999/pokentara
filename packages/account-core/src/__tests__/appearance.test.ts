import { describe, expect, it } from 'vitest';
import {
  ACCENT_COLORS,
  APPEARANCE_VERSION,
  BODY_VARIANTS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_PALETTES,
  SKIN_TONES,
  defaultAppearance,
  parseAppearance,
} from '../appearance';

describe('appearance schema v1', () => {
  it('accepts the default appearance', () => {
    const result = parseAppearance(defaultAppearance);
    expect(result.ok).toBe(true);
    expect(result.appearance).toEqual(defaultAppearance);
  });

  it('accepts every displayed option id in every field', () => {
    for (const bodyVariant of BODY_VARIANTS)
      for (const skinTone of SKIN_TONES)
        for (const hairStyle of HAIR_STYLES) {
          const result = parseAppearance({
            ...defaultAppearance,
            bodyVariant,
            skinTone,
            hairStyle,
          });
          expect(result.ok).toBe(true);
        }
    for (const hairColor of HAIR_COLORS)
      for (const outfitPalette of OUTFIT_PALETTES)
        for (const accentColor of ACCENT_COLORS) {
          const result = parseAppearance({
            ...defaultAppearance,
            hairColor,
            outfitPalette,
            accentColor,
          });
          expect(result.ok).toBe(true);
        }
  });

  it('rejects unknown asset identifiers', () => {
    expect(parseAppearance({ ...defaultAppearance, hairStyle: 'mohawk' }).ok).toBe(false);
    expect(parseAppearance({ ...defaultAppearance, skinTone: '#ff0000' }).ok).toBe(false);
    expect(parseAppearance({ ...defaultAppearance, outfitPalette: 'http://x/sprite.png' }).ok).toBe(
      false,
    );
  });

  it('rejects wrong or missing versions (future-compatible gate)', () => {
    expect(parseAppearance({ ...defaultAppearance, version: 2 }).ok).toBe(false);
    const { version: _dropped, ...withoutVersion } = defaultAppearance;
    expect(parseAppearance(withoutVersion).ok).toBe(false);
    expect(APPEARANCE_VERSION).toBe(1);
  });

  it('rejects malformed shapes and missing fields', () => {
    expect(parseAppearance(null).ok).toBe(false);
    expect(parseAppearance('traveler').ok).toBe(false);
    const { hairColor: _omitted, ...missingField } = defaultAppearance;
    expect(parseAppearance(missingField).ok).toBe(false);
  });
});
