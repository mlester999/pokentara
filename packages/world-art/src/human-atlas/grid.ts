/**
 * Authored pixel-grid primitives for the human sprite atlas.
 *
 * Every visible pixel of the playable human comes from a hand-authored
 * character grid in this directory: one character per pixel, one string per
 * row. Grids are the source of truth — the generator may stamp, recolor,
 * mirror and order them, but it never invents anatomy.
 */

/** One authored pixel layer: equal-length rows of palette-slot characters. */
export interface AuthoredGrid {
  /** Stable name for error messages and tests. */
  readonly name: string;
  /** Top row of the grid inside the 32×40 frame. */
  readonly top: number;
  /** Left column of the grid inside the 32×40 frame. */
  readonly left: number;
  readonly rows: readonly string[];
}

export interface ParsedGrid extends AuthoredGrid {
  readonly width: number;
  readonly height: number;
}

/**
 * Validate an authored grid: rectangular, in-bounds for the frame, and made
 * only of known palette-slot characters. Authoring mistakes fail loudly at
 * module load — a missing or malformed layer must never silently degrade to
 * a cardinal pose.
 */
export function parseGrid(
  grid: AuthoredGrid,
  frameW: number,
  frameH: number,
  knownChars: ReadonlySet<string>,
): ParsedGrid {
  const { name, top, left, rows } = grid;
  if (rows.length === 0) throw new Error(`Atlas grid ${name}: no rows`);
  const width = rows[0]!.length;
  for (const [i, row] of rows.entries()) {
    if (row.length !== width) {
      throw new Error(`Atlas grid ${name}: row ${i} is ${row.length} chars, expected ${width}`);
    }
    for (const ch of row) {
      if (!knownChars.has(ch)) {
        throw new Error(`Atlas grid ${name}: unknown palette character '${ch}' in row ${i}`);
      }
    }
  }
  if (top < 0 || left < 0 || left + width > frameW || top + rows.length > frameH) {
    throw new Error(
      `Atlas grid ${name}: ${width}×${rows.length} at (${left},${top}) leaves the ${frameW}×${frameH} frame`,
    );
  }
  return { ...grid, width, height: rows.length };
}

/** Pixel coordinates (frame space) of every non-empty pixel in a grid. */
export function gridPixels(
  grid: ParsedGrid,
  dy = 0,
): Array<{ x: number; y: number; ch: string }> {
  const out: Array<{ x: number; y: number; ch: string }> = [];
  grid.rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx]!;
      if (ch !== '.') out.push({ x: grid.left + rx, y: grid.top + ry + dy, ch });
    }
  });
  return out;
}
