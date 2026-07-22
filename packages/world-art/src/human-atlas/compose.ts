/**
 * Pure frame composition for the human atlas.
 *
 * A frame is composed by stamping authored pixel grids in their declared
 * z-order into an indexed buffer (one palette-slot character per pixel).
 * West-facing directions mirror the COMPLETE composed frame — every layer
 * together — so a mirrored pose can never mix orientations.
 *
 * Everything here is plain data: no canvas, no DOM. The canvas painter and
 * the unit tests both consume the same composed buffers.
 */
import { ATLAS_FRAME_H, ATLAS_FRAME_W } from './manifest';
import type { ParsedGrid } from './grid';

/** One layer of a frame: an authored grid stamped at an authored offset. */
export interface FrameLayer {
  readonly grid: ParsedGrid;
  /**
   * Authored vertical offset (torso bob / head follow) for this frame.
   * Offsets shift a whole authored layer; they never re-shape it.
   */
  readonly dy?: number;
  /** Authored horizontal offset (sturdy-build shoulder seats, arm swing). */
  readonly dx?: number;
}

/** An indexed composed frame: one slot character code per pixel. */
export type IndexedFrame = Uint8Array;

export const EMPTY_CODE = '.'.charCodeAt(0);

/** Stamp the layers back-to-front into an indexed 32×40 frame. */
export function composeFrame(layers: readonly FrameLayer[], name: string): IndexedFrame {
  const out = new Uint8Array(ATLAS_FRAME_W * ATLAS_FRAME_H).fill(EMPTY_CODE);
  for (const { grid, dy = 0, dx = 0 } of layers) {
    for (let ry = 0; ry < grid.height; ry++) {
      const y = grid.top + ry + dy;
      if (y < 0 || y >= ATLAS_FRAME_H) {
        throw new Error(`Atlas frame ${name}: layer ${grid.name} leaves the frame at dy=${dy}`);
      }
      const row = grid.rows[ry]!;
      for (let rx = 0; rx < grid.width; rx++) {
        const ch = row.charCodeAt(rx);
        if (ch === EMPTY_CODE) continue;
        const x = grid.left + rx + dx;
        if (x < 0 || x >= ATLAS_FRAME_W) {
          throw new Error(`Atlas frame ${name}: layer ${grid.name} leaves the frame at dx=${dx}`);
        }
        out[y * ATLAS_FRAME_W + x] = ch;
      }
    }
  }
  return out;
}

/** Exact whole-frame horizontal mirror (W←E, SW←SE, NW←NE). */
export function mirrorFrame(frame: IndexedFrame): IndexedFrame {
  const out = new Uint8Array(frame.length);
  for (let y = 0; y < ATLAS_FRAME_H; y++) {
    const rowStart = y * ATLAS_FRAME_W;
    for (let x = 0; x < ATLAS_FRAME_W; x++) {
      out[rowStart + x] = frame[rowStart + (ATLAS_FRAME_W - 1 - x)]!;
    }
  }
  return out;
}

/** Slot character at (x, y) of a composed frame ('.' when empty). */
export function frameChar(frame: IndexedFrame, x: number, y: number): string {
  return String.fromCharCode(frame[y * ATLAS_FRAME_W + x]!);
}
