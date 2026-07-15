/**
 * Dawnroot Lodge — the interior of the lodge building in Dawnroot Crossing,
 * the first enterable building. An original one-room map: plank flooring, a
 * woven rug, timber-framed walls, a bed, a stocked shelf, a table corner and
 * Keeper Maren. All layout is structured content like the outdoor map.
 */
import { gameConfig } from '@pokentara/config';
import type { MapContent, TerrainKind } from './types';

const WIDTH_TILES = 15;
const HEIGHT_TILES = 11;

/** Doorway tile column (the gap in the south wall, with a mat). */
const DOOR_COL = 7;

function buildTerrain(): TerrainKind[][] {
  const rows: TerrainKind[][] = [];
  for (let y = 0; y < HEIGHT_TILES; y++) {
    const row: TerrainKind[] = [];
    for (let x = 0; x < WIDTH_TILES; x++) {
      const isBackWall = y <= 1;
      const isSideWall = x === 0 || x === WIDTH_TILES - 1;
      const isFrontWall = y === HEIGHT_TILES - 1 && x !== DOOR_COL;
      row.push(isBackWall || isSideWall || isFrontWall ? 'wall' : 'wood-floor');
    }
    rows.push(row);
  }

  // Central woven rug (cols 4–9, rows 5–7).
  for (let y = 5; y <= 7; y++) {
    for (let x = 4; x <= 9; x++) rows[y]![x] = 'rug';
  }
  // Welcome mat on the doorway threshold.
  rows[HEIGHT_TILES - 1]![DOOR_COL] = 'rug';

  return rows;
}

export const dawnrootLodge: MapContent = {
  id: gameConfig.world.lodgeMapId,
  name: gameConfig.world.lodgeMapName,
  tileSize: gameConfig.world.tileSize,
  widthTiles: WIDTH_TILES,
  heightTiles: HEIGHT_TILES,
  indoor: true,
  terrain: buildTerrain(),
  props: [
    {
      id: 'lodge-bed',
      kind: 'bed',
      x: 44,
      y: 66,
      collider: { x: 33, y: 40, w: 22, h: 26 },
    },
    {
      id: 'lodge-lantern',
      kind: 'lantern',
      x: 68,
      y: 62,
      collider: { x: 64, y: 56, w: 8, h: 6 },
    },
    {
      id: 'lodge-shelf',
      kind: 'shelf',
      x: 120,
      y: 58,
      collider: { x: 106, y: 44, w: 28, h: 14 },
    },
    {
      id: 'lodge-plant',
      kind: 'plant',
      x: 212,
      y: 60,
      collider: { x: 206, y: 52, w: 12, h: 8 },
    },
    {
      id: 'lodge-table',
      kind: 'table',
      x: 170,
      y: 118,
      collider: { x: 157, y: 104, w: 26, h: 14 },
    },
    {
      id: 'lodge-stool',
      kind: 'stool',
      x: 144,
      y: 122,
      collider: { x: 139, y: 116, w: 10, h: 6 },
    },
  ],
  npcs: [
    {
      id: 'keeper-maren',
      name: 'Keeper Maren',
      sprite: 'npc-keeper',
      x: 100,
      y: 112,
      collider: { x: 95, y: 104, w: 10, h: 8 },
    },
  ],
  interactables: [
    {
      id: 'keeper-maren',
      type: 'npc',
      position: { x: 100, y: 106 },
      radius: 32,
      promptLabel: 'Talk',
      priority: 2,
      enabled: true,
      effect: {
        kind: 'npc',
        speaker: 'Keeper Maren',
        lines: [
          'Oh — a guest! Welcome to Dawnroot Lodge, wanderer. I am Maren, keeper of these rooms.',
          'The crossing sends few travelers while the south roads are closed, so the lodge is all yours today.',
          'Warm yourself as long as you like. The lantern stays lit for whoever the roads bring next.',
        ],
      },
    },
    {
      id: 'lodge-bed',
      type: 'object',
      position: { x: 44, y: 62 },
      radius: 28,
      promptLabel: 'Inspect',
      priority: 1,
      enabled: true,
      effect: {
        kind: 'inspect',
        speaker: 'Lodge Bed',
        lines: [
          'The sheets are neatly prepared for visiting Pathfinders.',
          'Keeper Maren presses every quilt by hand — the teal one smells faintly of cedar.',
        ],
      },
    },
    {
      id: 'lodge-exit-door',
      type: 'door',
      position: { x: 120, y: 170 },
      radius: 24,
      promptLabel: 'Exit',
      priority: 3,
      enabled: true,
      requiredFacing: ['s', 'se', 'sw'],
      effect: { kind: 'transition', transitionId: 'dawnroot-lodge-exit' },
    },
  ],
  extraColliders: [
    // Back wall (two tile rows), side walls, and the split front wall.
    { x: 0, y: 0, w: 240, h: 32 },
    { x: 0, y: 0, w: 16, h: 176 },
    { x: 224, y: 0, w: 16, h: 176 },
    { x: 0, y: 160, w: 112, h: 16 },
    { x: 128, y: 160, w: 112, h: 16 },
  ],
  spawn: { x: 120, y: 150 },
  spawns: [{ id: 'lodge-entry-spawn', x: 120, y: 150, facing: 'n' }],
  musicTrackId: 'dawnroot-lodge',
};
