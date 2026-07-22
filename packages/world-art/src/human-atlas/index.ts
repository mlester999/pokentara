/**
 * Human sprite atlas — public API.
 *
 * Composition is pure data (indexed slot buffers) so the game, the creator
 * preview and the unit tests all consume identical frames; canvas painting
 * is a thin recoloring pass over the composed buffer.
 */
import type { Direction8 } from '@pokentara/game-core';
import type { CharacterPalette } from '../palette';
import { composeFrame, mirrorFrame, EMPTY_CODE, type IndexedFrame } from './compose';
import { slotColors } from './palette';
import { frameLayers, type FrameOptions } from './specs';
import {
  ATLAS_FRAME_H,
  ATLAS_FRAME_W,
  DIRECTION_SOURCES,
  sheetColumn,
  type AtlasAnimation,
} from './manifest';

export {
  ATLAS_FRAME_W,
  ATLAS_FRAME_H,
  ATLAS_SHEET_COLS,
  ATLAS_DISPLAY_SCALE,
  ATLAS_ANCHOR_X,
  ATLAS_GROUND_Y,
  ATLAS_FRAME_COUNTS,
  CANONICAL_FACINGS,
  DIRECTION_SOURCES,
  sheetColumn,
} from './manifest';
export type { AtlasAnimation, BodyBuild, CanonicalFacing } from './manifest';
export type { HairStyleName } from './frames/hair';
export type { OutfitVariant } from './frames/outfits';
export type { FrameOptions } from './specs';
export type { IndexedFrame } from './compose';
export { frameChar } from './compose';

/**
 * Compose one direction's frame as an indexed buffer. Diagonal and west
 * directions resolve through DIRECTION_SOURCES: the three west-facing
 * poses are exact whole-frame mirrors of their east counterparts.
 */
export function composeDirectionFrame(
  direction: Direction8,
  animation: AtlasAnimation,
  frame: number,
  options: FrameOptions,
): IndexedFrame {
  const source = DIRECTION_SOURCES[direction];
  const composed = composeFrame(
    frameLayers(source.canonical, animation, frame, options),
    `${direction}/${animation}/${frame}`,
  );
  return source.mirrored ? mirrorFrame(composed) : composed;
}

/**
 * Paint a composed frame onto a 2D context at (ox, oy) with the given
 * palette, using row runs so fake test contexts observe plain fillRects.
 */
export function paintIndexedFrame(
  ctx: CanvasRenderingContext2D,
  frame: IndexedFrame,
  ox: number,
  oy: number,
  pal: CharacterPalette,
): void {
  const colors = slotColors(pal);
  for (let y = 0; y < ATLAS_FRAME_H; y++) {
    let runStart = -1;
    let runCode = EMPTY_CODE;
    const flush = (endX: number): void => {
      if (runStart < 0 || runCode === EMPTY_CODE) return;
      const color = colors.get(String.fromCharCode(runCode));
      if (!color) throw new Error(`Atlas: no color for slot '${String.fromCharCode(runCode)}'`);
      ctx.fillStyle = color;
      ctx.fillRect(ox + runStart, oy + y, endX - runStart, 1);
    };
    for (let x = 0; x < ATLAS_FRAME_W; x++) {
      const code = frame[y * ATLAS_FRAME_W + x]!;
      if (code !== runCode) {
        flush(x);
        runStart = x;
        runCode = code;
      }
    }
    flush(ATLAS_FRAME_W);
  }
}
