/**
 * Bakes the entire Dawnroot Crossing ground (terrain, path edges, pond,
 * border shading) into a single canvas at boot. One texture → one draw call
 * per frame for the whole floor.
 */
import type { MapContent, PondDef, TerrainKind } from './content/types';
import { fillEllipse, makeCanvas, mulberry32, px, worldPalette as P } from './palette';

function cellSeed(x: number, y: number): number {
  return (x * 73856093) ^ (y * 19349663);
}

function paintGrassTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
  allowFlowers: boolean,
): void {
  px(ctx, ox, oy, 16, 16, P.grass.base);
  const rng = mulberry32(cellSeed(x, y));
  // Mottled patches.
  if (rng() < 0.3)
    px(ctx, ox + Math.floor(rng() * 10), oy + Math.floor(rng() * 10), 5, 4, P.grass.dark);
  if (rng() < 0.3)
    px(ctx, ox + Math.floor(rng() * 11), oy + Math.floor(rng() * 11), 4, 3, P.grass.light);
  // Grass blades.
  const blades = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < blades; i++) {
    const bx = ox + 1 + Math.floor(rng() * 14);
    const by = oy + 2 + Math.floor(rng() * 12);
    px(ctx, bx, by, 1, 2, P.grass.blade);
    px(ctx, bx + 1, by + 1, 1, 1, P.grass.blade);
  }
  // Occasional tiny flowers away from the plaza.
  if (allowFlowers && rng() < 0.05) {
    const fx = ox + 3 + Math.floor(rng() * 10);
    const fy = oy + 3 + Math.floor(rng() * 10);
    px(ctx, fx, fy, 1, 1, rng() < 0.5 ? P.grass.flower : '#e0a458');
    px(ctx, fx - 1, fy + 1, 1, 1, P.grass.blade);
  }
}

function paintCobbleTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
): void {
  px(ctx, ox, oy, 16, 16, P.cobble.gap);
  const rng = mulberry32(cellSeed(x, y) + 7);
  // 2×2 stones with beveled light/dark edges.
  for (let sy = 0; sy < 2; sy++) {
    for (let sx = 0; sx < 2; sx++) {
      const jitterX = Math.floor(rng() * 2);
      const jitterY = Math.floor(rng() * 2);
      const stoneX = ox + sx * 8 + jitterX;
      const stoneY = oy + sy * 8 + jitterY;
      const w = 6 + Math.floor(rng() * 2);
      const h = 5 + Math.floor(rng() * 2);
      px(ctx, stoneX, stoneY, w, h, rng() < 0.25 ? P.cobble.dark : P.cobble.base);
      px(ctx, stoneX, stoneY, w, 1, P.cobble.light);
      px(ctx, stoneX, stoneY + h - 1, w, 1, P.cobble.dark);
    }
  }
}

function paintDirtTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
): void {
  px(ctx, ox, oy, 16, 16, P.dirt.base);
  const rng = mulberry32(cellSeed(x, y) + 13);
  if (rng() < 0.5)
    px(ctx, ox + Math.floor(rng() * 9), oy + Math.floor(rng() * 9), 6, 4, P.dirt.dark);
  if (rng() < 0.5)
    px(ctx, ox + Math.floor(rng() * 10), oy + Math.floor(rng() * 11), 5, 3, P.dirt.light);
  const pebbles = Math.floor(rng() * 3);
  for (let i = 0; i < pebbles; i++) {
    px(ctx, ox + 1 + Math.floor(rng() * 14), oy + 1 + Math.floor(rng() * 14), 1, 1, P.stone.mid);
  }
  // Wheel-rut hint on road rows.
  if (rng() < 0.35) px(ctx, ox, oy + 5 + Math.floor(rng() * 5), 16, 1, P.dirt.dark);
}

function paintWoodFloorTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
): void {
  px(ctx, ox, oy, 16, 16, P.floor.base);
  const rng = mulberry32(cellSeed(x, y) + 29);
  // Horizontal planks: two 8px courses per tile, seams offset per row.
  const offset = y % 2 === 0 ? 0 : 8;
  for (const py of [0, 8]) {
    px(ctx, ox, oy + py, 16, 1, P.floor.light);
    px(ctx, ox, oy + py + 7, 16, 1, P.floor.seam);
    const seamX = (offset + (py === 0 ? 4 : 12)) % 16;
    px(ctx, ox + seamX, oy + py, 1, 8, P.floor.seam);
  }
  // Occasional grain flecks and knots.
  if (rng() < 0.35)
    px(ctx, ox + 2 + Math.floor(rng() * 11), oy + 2 + Math.floor(rng() * 11), 3, 1, P.floor.dark);
  if (rng() < 0.12)
    px(ctx, ox + 3 + Math.floor(rng() * 9), oy + 3 + Math.floor(rng() * 9), 2, 2, P.floor.dark);
}

function paintRugTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
): void {
  px(ctx, ox, oy, 16, 16, P.rug.base);
  const rng = mulberry32(cellSeed(x, y) + 41);
  // Woven texture: sparse stitch dashes in two tones.
  for (let i = 0; i < 5; i++) {
    px(
      ctx,
      ox + 1 + Math.floor(rng() * 13),
      oy + 1 + Math.floor(rng() * 13),
      2,
      1,
      rng() < 0.5 ? P.rug.light : P.rug.border,
    );
  }
}

/**
 * Interior wall cell. Cells whose south neighbor is walkable floor render
 * the timber-framed plaster face the player sees; everything else renders
 * the dark top-down wall cap.
 */
function paintWallTile(
  ctx: CanvasRenderingContext2D,
  map: MapContent,
  ox: number,
  oy: number,
  x: number,
  y: number,
): void {
  const south = terrainAt(map, x, y + 1);
  const faces = south === 'wood-floor' || south === 'rug';
  if (!faces) {
    px(ctx, ox, oy, 16, 16, P.wallCap.base);
    // Edge lines where the cap meets anything that is not wall cap.
    if (terrainAt(map, x, y - 1) !== 'wall') px(ctx, ox, oy, 16, 1, P.wallCap.light);
    if (terrainAt(map, x - 1, y) !== 'wall') px(ctx, ox, oy, 1, 16, P.wallCap.edge);
    if (terrainAt(map, x + 1, y) !== 'wall') px(ctx, ox + 15, oy, 1, 16, P.wallCap.edge);
    if (south !== 'wall') px(ctx, ox, oy + 15, 16, 1, P.wallCap.edge);
    return;
  }
  // Plaster face under a cap lip, framed by timber.
  px(ctx, ox, oy, 16, 16, P.plaster.base);
  px(ctx, ox, oy, 16, 2, P.wallCap.base);
  px(ctx, ox, oy + 2, 16, 1, P.plaster.shade);
  // Vertical studs on tile boundaries and a wainscot baseboard.
  px(ctx, ox, oy + 2, 1, 14, P.wood.mid);
  px(ctx, ox + 15, oy + 2, 1, 14, P.wood.mid);
  px(ctx, ox, oy + 12, 16, 3, P.wood.mid);
  px(ctx, ox, oy + 12, 16, 1, P.wood.light);
  px(ctx, ox, oy + 15, 16, 1, P.wood.dark);
}

function terrainAt(map: MapContent, x: number, y: number): TerrainKind {
  if (x < 0 || y < 0 || x >= map.widthTiles || y >= map.heightTiles) {
    return map.indoor ? 'wall' : 'grass';
  }
  return map.terrain[y]![x]!;
}

function paintPond(ctx: CanvasRenderingContext2D, pond: PondDef): void {
  const { cx, cy, rx, ry } = pond;
  // Sandy shore, then a dark waterline ring, then banded water.
  fillEllipse(ctx, cx, cy, rx + 6, ry + 5, P.water.shore);
  fillEllipse(ctx, cx, cy, rx + 2, ry + 2, P.grass.blade);
  fillEllipse(ctx, cx, cy, rx, ry, P.water.mid);
  fillEllipse(ctx, cx + 3, cy + 4, rx - 8, ry - 7, P.water.deep);
  // Static light band near the top edge of the water.
  fillEllipse(ctx, cx - 6, cy - ry * 0.45, rx * 0.45, 3, P.water.light);
  // A few lily-pad style leaf clusters.
  const rng = mulberry32(9042);
  for (let i = 0; i < 4; i++) {
    const lx = cx + (rng() - 0.5) * rx * 1.2;
    const ly = cy + (rng() - 0.3) * ry * 1.1;
    px(ctx, Math.round(lx), Math.round(ly), 3, 2, P.leaf.mid);
    px(ctx, Math.round(lx) + 1, Math.round(ly), 1, 1, P.leaf.light);
  }
}

export function paintGround(map: MapContent): HTMLCanvasElement {
  const w = map.widthTiles * map.tileSize;
  const h = map.heightTiles * map.tileSize;
  const [canvas, ctx] = makeCanvas(w, h);

  for (let y = 0; y < map.heightTiles; y++) {
    for (let x = 0; x < map.widthTiles; x++) {
      const ox = x * map.tileSize;
      const oy = y * map.tileSize;
      const kind = terrainAt(map, x, y);
      if (kind === 'grass') paintGrassTile(ctx, ox, oy, x, y, true);
      else if (kind === 'cobble') paintCobbleTile(ctx, ox, oy, x, y);
      else if (kind === 'dirt') paintDirtTile(ctx, ox, oy, x, y);
      else if (kind === 'wood-floor') paintWoodFloorTile(ctx, ox, oy, x, y);
      else if (kind === 'rug') paintRugTile(ctx, ox, oy, x, y);
      else paintWallTile(ctx, map, ox, oy, x, y);
    }
  }

  // Terrain transitions: shade material edges so they read as set into the
  // ground rather than pasted on top.
  for (let y = 0; y < map.heightTiles; y++) {
    for (let x = 0; x < map.widthTiles; x++) {
      const kind = terrainAt(map, x, y);
      const ox = x * map.tileSize;
      const oy = y * map.tileSize;
      if (kind === 'cobble' || kind === 'dirt') {
        const edge = kind === 'cobble' ? P.cobble.dark : P.dirt.dark;
        if (terrainAt(map, x, y - 1) === 'grass') {
          px(ctx, ox, oy, 16, 1, edge);
          px(ctx, ox, oy - 1, 16, 1, P.grass.blade);
        }
        if (terrainAt(map, x, y + 1) === 'grass') px(ctx, ox, oy + 15, 16, 1, edge);
        if (terrainAt(map, x - 1, y) === 'grass') px(ctx, ox, oy, 1, 16, edge);
        if (terrainAt(map, x + 1, y) === 'grass') px(ctx, ox + 15, oy, 1, 16, edge);
      } else if (kind === 'rug') {
        // Rug binding where the rug meets the floor.
        if (terrainAt(map, x, y - 1) !== 'rug') px(ctx, ox, oy, 16, 2, P.rug.border);
        if (terrainAt(map, x, y + 1) !== 'rug') px(ctx, ox, oy + 14, 16, 2, P.rug.border);
        if (terrainAt(map, x - 1, y) !== 'rug') px(ctx, ox, oy, 2, 16, P.rug.border);
        if (terrainAt(map, x + 1, y) !== 'rug') px(ctx, ox + 14, oy, 2, 16, P.rug.border);
      }
      // Contact shadow cast by walls onto the floor below them.
      if ((kind === 'wood-floor' || kind === 'rug') && terrainAt(map, x, y - 1) === 'wall') {
        ctx.fillStyle = 'rgba(20, 24, 32, 0.3)';
        ctx.fillRect(ox, oy, 16, 3);
      }
    }
  }

  if (map.pond) paintPond(ctx, map.pond);

  if (!map.indoor) {
    // Darkened tree-line border so the world reads as enclosed.
    ctx.fillStyle = 'rgba(24, 40, 26, 0.4)';
    ctx.fillRect(0, 0, w, 20);
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillRect(0, 0, 18, h);
    ctx.fillRect(w - 18, 0, 18, h);
    ctx.fillStyle = 'rgba(24, 40, 26, 0.25)';
    ctx.fillRect(0, 20, w, 8);
    ctx.fillRect(0, h - 26, w, 8);
    ctx.fillRect(18, 0, 8, h);
    ctx.fillRect(w - 26, 0, 8, h);
  }

  return canvas;
}
