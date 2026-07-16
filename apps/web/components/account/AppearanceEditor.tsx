'use client';

/**
 * Appearance controls: every option is real, closed-set and visibly changes
 * the live preview (the same painter renders in-game). Color options render
 * as swatches from the actual palette; silhouette options as labelled
 * segmented buttons.
 */
import type { CharacterAppearance } from '@pokentara/account-core';
import {
  ACCENT_COLORS,
  BODY_VARIANTS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_PALETTES,
  SKIN_TONES,
} from '@pokentara/account-core';
import {
  APPEARANCE_ACCENTS,
  APPEARANCE_HAIR_COLORS,
  APPEARANCE_OUTFITS,
  APPEARANCE_SKIN_TONES,
} from '@pokentara/world-art';

const LABELS: Record<string, string> = {
  traveler: 'Traveler',
  sturdy: 'Sturdy',
  crop: 'Crop',
  fringe: 'Fringe',
  tied: 'Tied',
  long: 'Long',
  'tone-porcelain': 'Porcelain',
  'tone-sand': 'Sand',
  'tone-honey': 'Honey',
  'tone-amber': 'Amber',
  'tone-umber': 'Umber',
  'tone-ebony': 'Ebony',
  'hair-black': 'Black',
  'hair-brown': 'Brown',
  'hair-chestnut': 'Chestnut',
  'hair-blond': 'Blond',
  'hair-copper': 'Copper',
  'hair-slate': 'Slate',
  'outfit-teal': 'Teal',
  'outfit-rust': 'Rust',
  'outfit-moss': 'Moss',
  'outfit-plum': 'Plum',
  'outfit-sand': 'Sand',
  'outfit-slate': 'Slate',
  'accent-gold': 'Gold',
  'accent-coral': 'Coral',
  'accent-sky': 'Sky',
  'accent-lilac': 'Lilac',
  'accent-mint': 'Mint',
  'accent-ash': 'Ash',
};

function label(id: string): string {
  return LABELS[id] ?? id;
}

function SegmentedGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <fieldset className="appearance-group">
      <legend className="appearance-group__legend">{legend}</legend>
      <div className="appearance-group__options" role="group">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={
              option === value
                ? 'appearance-option appearance-option--selected'
                : 'appearance-option'
            }
            aria-pressed={option === value}
            data-testid={`appearance-${option}`}
            onClick={() => onChange(option)}
          >
            {label(option)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SwatchGroup<T extends string>({
  legend,
  options,
  colorOf,
  value,
  onChange,
}: {
  legend: string;
  options: readonly T[];
  colorOf: (id: T) => string;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <fieldset className="appearance-group">
      <legend className="appearance-group__legend">{legend}</legend>
      <div className="appearance-group__options" role="group">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={
              option === value
                ? 'appearance-swatch appearance-swatch--selected'
                : 'appearance-swatch'
            }
            aria-pressed={option === value}
            aria-label={`${legend}: ${label(option)}`}
            title={label(option)}
            data-testid={`appearance-${option}`}
            onClick={() => onChange(option)}
          >
            <span className="appearance-swatch__chip" style={{ background: colorOf(option) }} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function AppearanceEditor({
  value,
  onChange,
}: {
  value: CharacterAppearance;
  onChange: (next: CharacterAppearance) => void;
}) {
  return (
    <div className="appearance-editor" data-testid="appearance-editor">
      <SegmentedGroup
        legend="Build"
        options={BODY_VARIANTS}
        value={value.bodyVariant}
        onChange={(bodyVariant) => onChange({ ...value, bodyVariant })}
      />
      <SwatchGroup
        legend="Skin tone"
        options={SKIN_TONES}
        colorOf={(id) => APPEARANCE_SKIN_TONES[id]?.skin ?? '#e8b98a'}
        value={value.skinTone}
        onChange={(skinTone) => onChange({ ...value, skinTone })}
      />
      <SegmentedGroup
        legend="Hair style"
        options={HAIR_STYLES}
        value={value.hairStyle}
        onChange={(hairStyle) => onChange({ ...value, hairStyle })}
      />
      <SwatchGroup
        legend="Hair color"
        options={HAIR_COLORS}
        colorOf={(id) => APPEARANCE_HAIR_COLORS[id]?.hair ?? '#6b3a2a'}
        value={value.hairColor}
        onChange={(hairColor) => onChange({ ...value, hairColor })}
      />
      <SwatchGroup
        legend="Outfit"
        options={OUTFIT_PALETTES}
        colorOf={(id) => APPEARANCE_OUTFITS[id]?.tunic ?? '#2e6f6a'}
        value={value.outfitPalette}
        onChange={(outfitPalette) => onChange({ ...value, outfitPalette })}
      />
      <SwatchGroup
        legend="Accent"
        options={ACCENT_COLORS}
        colorOf={(id) => APPEARANCE_ACCENTS[id] ?? '#e0a458'}
        value={value.accentColor}
        onChange={(accentColor) => onChange({ ...value, accentColor })}
      />
    </div>
  );
}
