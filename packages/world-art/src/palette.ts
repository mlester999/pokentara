/**
 * Original Pokentara world palette. All procedural art derives from these
 * named colors so the art direction stays consistent and easy to retune.
 */
export const worldPalette = {
  outline: '#232733',
  grass: {
    base: '#5d9c59',
    dark: '#4f8a4c',
    light: '#6fae68',
    blade: '#417a41',
    flower: '#e9e4ce',
  },
  cobble: { base: '#98a0ad', dark: '#7d8592', light: '#b2bac6', gap: '#69707f' },
  dirt: { base: '#b08a5e', dark: '#97744c', light: '#c39d70' },
  water: {
    deep: '#2e6d8e',
    mid: '#3b82a8',
    light: '#7fb6d2',
    sparkle: '#cfeaf6',
    shore: '#c9b287',
  },
  wood: { dark: '#5d4630', mid: '#7a5c3e', light: '#997950' },
  stone: { dark: '#6f7683', mid: '#8b93a1', light: '#aeb6c4' },
  roof: { dark: '#31485a', mid: '#3e5c6e', light: '#4f7186', ridge: '#5d849b' },
  plaster: { base: '#d8c9a8', shade: '#c2b28f' },
  parchment: '#e4d7b6',
  ink: '#4a4234',
  glow: '#e8c06a',
  iron: '#343a46',
  brass: '#c99b4e',
  leaf: { dark: '#3c6d42', mid: '#4f8a4c', light: '#68a862' },
  /** Interior wood plank flooring. */
  floor: { base: '#8a6a48', dark: '#75573a', light: '#9d7c55', seam: '#5f4630' },
  /** Woven interior rug. */
  rug: { base: '#7a4a4a', border: '#5b3737', light: '#96605c', accent: '#c9a35c' },
  /** Interior wall cap (the dark top-down slab above the wall face). */
  wallCap: { base: '#2c3242', edge: '#232733', light: '#3a4256' },
  /** Bedding fabrics. */
  linen: { base: '#e2d9c4', shade: '#c8bda3' },
  quilt: { base: '#3f7a74', shade: '#33625e', light: '#579790' },
} as const;

export interface CharacterPalette {
  skin: string;
  skinShade: string;
  hair: string;
  hairShade: string;
  tunic: string;
  tunicShade: string;
  pants: string;
  boots: string;
  accent: string;
}

/** The player's original wanderer look — teal traveling tunic. */
export const playerPalette: CharacterPalette = {
  skin: '#e8b98a',
  skinShade: '#d0a172',
  hair: '#6b3a2a',
  hairShade: '#57291d',
  tunic: '#2e6f6a',
  tunicShade: '#265b58',
  pants: '#3a4256',
  boots: '#4a3b2c',
  accent: '#e0a458',
};

/** Warden Sefa — gray-haired crossing warden in a mustard mantle. */
export const wardenPalette: CharacterPalette = {
  skin: '#d9a97c',
  skinShade: '#c29267',
  hair: '#b9bec8',
  hairShade: '#979dab',
  tunic: '#8a6d3b',
  tunicShade: '#73592f',
  pants: '#4a4436',
  boots: '#3c3226',
  accent: '#b98a3c',
};

/** Keeper Maren — auburn-haired lodge keeper in a plum dress and cream apron. */
export const keeperPalette: CharacterPalette = {
  skin: '#e3b083',
  skinShade: '#cb996d',
  hair: '#8f4a2e',
  hairShade: '#763a24',
  tunic: '#6d4a6e',
  tunicShade: '#583c59',
  pants: '#4c3a4e',
  boots: '#3f3227',
  accent: '#e2d9c4',
};

/** 1px-precision fill helper shared by every painter. */
export function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Deterministic PRNG so procedural detail is stable across sessions. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

/** Scanline ellipse fill — no anti-aliasing, keeps the pixel-art discipline. */
export function fillEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
): void {
  ctx.fillStyle = color;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const dy = (y + 0.5 - cy) / ry;
    const span = 1 - dy * dy;
    if (span <= 0) continue;
    const half = rx * Math.sqrt(span);
    ctx.fillRect(Math.round(cx - half), y, Math.max(1, Math.round(half * 2)), 1);
  }
}
