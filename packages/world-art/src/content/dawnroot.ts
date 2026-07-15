/**
 * Dawnroot Crossing — the original Phase 1 development town.
 *
 * All layout data is structured content (named props, colliders and
 * interactables), never gameplay logic hidden in tile numbers. The map name
 * is centralized in @pokentara/config.
 */
import { gameConfig } from '@pokentara/config';
import type { MapContent, PropPlacement, TerrainKind } from './types';

const WIDTH_TILES = 48;
const HEIGHT_TILES = 40;

function buildTerrain(): TerrainKind[][] {
  const rows: TerrainKind[][] = [];
  for (let y = 0; y < HEIGHT_TILES; y++) {
    rows.push(new Array<TerrainKind>(WIDTH_TILES).fill('grass'));
  }

  // East–west dirt road through the crossing.
  for (const y of [20, 21]) {
    for (let x = 1; x < WIDTH_TILES - 1; x++) rows[y]![x] = 'dirt';
  }

  // Central cobblestone plaza (the fountain square).
  for (let y = 0; y < HEIGHT_TILES; y++) {
    for (let x = 0; x < WIDTH_TILES; x++) {
      const dx = x - 24;
      const dy = y - 21;
      if (dx * dx + dy * dy <= 6.2 * 6.2) rows[y]![x] = 'cobble';
    }
  }

  // Cobblestone path north from the plaza to the lodge door.
  for (let y = 11; y <= 15; y++) {
    for (let x = 23; x <= 25; x++) rows[y]![x] = 'cobble';
  }

  return rows;
}

const trees: ReadonlyArray<[number, number]> = [
  [86, 130],
  [150, 92],
  [210, 118],
  [300, 86],
  [470, 92],
  [610, 104],
  [668, 150],
  [716, 250],
  [56, 240],
  [64, 300],
  [230, 280],
  [560, 260],
  [660, 380],
  [700, 420],
  [688, 560],
  [140, 600],
  [320, 610],
  [520, 600],
  [620, 570],
];

const bushes: ReadonlyArray<[number, number]> = [
  [300, 262],
  [482, 264],
  [252, 424],
  [522, 432],
  [180, 250],
  [590, 460],
  [420, 560],
];

function treeProps(): PropPlacement[] {
  return trees.map(([x, y], i) => ({
    id: `tree-${i}`,
    kind: 'tree' as const,
    x,
    y,
    collider: { x: x - 7, y: y - 10, w: 14, h: 10 },
  }));
}

function bushProps(): PropPlacement[] {
  return bushes.map(([x, y], i) => ({
    id: `bush-${i}`,
    kind: 'bush' as const,
    x,
    y,
    collider: { x: x - 8, y: y - 7, w: 16, h: 7 },
  }));
}

const lampPositions: ReadonlyArray<[number, number]> = [
  [328, 300],
  [456, 300],
  [328, 390],
  [456, 390],
];

export const dawnrootCrossing: MapContent = {
  id: gameConfig.world.starterMapId,
  name: gameConfig.world.starterMapName,
  tileSize: gameConfig.world.tileSize,
  widthTiles: WIDTH_TILES,
  heightTiles: HEIGHT_TILES,
  terrain: buildTerrain(),
  pond: {
    cx: 140,
    cy: 484,
    rx: 58,
    ry: 38,
    colliders: [
      { x: 94, y: 456, w: 92, h: 56 },
      { x: 82, y: 470, w: 116, h: 30 },
    ],
    sparkles: [
      { x: 120, y: 476 },
      { x: 158, y: 492 },
      { x: 136, y: 500 },
    ],
  },
  props: [
    {
      id: 'dawnroot-lodge-building',
      kind: 'building',
      x: 384,
      y: 178,
      collider: { x: 340, y: 134, w: 88, h: 44 },
    },
    {
      id: 'plaza-fountain',
      kind: 'fountain',
      x: 392,
      y: 348,
      collider: { x: 372, y: 322, w: 40, h: 24 },
    },
    ...lampPositions.map(([x, y], i) => ({
      id: `lamp-${i}`,
      kind: 'lamp' as const,
      x,
      y,
      collider: { x: x - 3, y: y - 6, w: 6, h: 6 },
    })),
    { id: 'barrel-0', kind: 'barrel', x: 426, y: 192, collider: { x: 420, y: 184, w: 12, h: 8 } },
    { id: 'barrel-1', kind: 'barrel', x: 442, y: 198, collider: { x: 436, y: 190, w: 12, h: 8 } },
    { id: 'crate-0', kind: 'crate', x: 338, y: 194, collider: { x: 331, y: 186, w: 14, h: 8 } },
    {
      id: 'crossing-notice-board',
      kind: 'notice-board',
      x: 452,
      y: 352,
      collider: { x: 440, y: 342, w: 24, h: 10 },
    },
    ...treeProps(),
    ...bushProps(),
  ],
  npcs: [
    {
      id: 'warden-sefa',
      name: 'Warden Sefa',
      sprite: 'npc-warden',
      x: 348,
      y: 372,
      collider: { x: 343, y: 364, w: 10, h: 8 },
    },
  ],
  interactables: [
    {
      id: 'lodge-door',
      type: 'door',
      position: { x: 384, y: 182 },
      radius: 26,
      promptLabel: 'Enter',
      priority: 3,
      enabled: true,
      // Only offered while actually facing the doorway, so leaving the lodge
      // (spawned facing away) never shows an instant re-entry prompt.
      requiredFacing: ['n', 'ne', 'nw'],
      effect: { kind: 'transition', transitionId: 'dawnroot-lodge-entry' },
    },
    {
      id: 'warden-sefa',
      type: 'npc',
      position: { x: 348, y: 366 },
      radius: 34,
      promptLabel: 'Talk',
      priority: 2,
      enabled: true,
      effect: {
        kind: 'npc',
        speaker: 'Warden Sefa',
        lines: [
          'Welcome to Dawnroot Crossing, wanderer. Not much moves through here yet — just the fountain, the wind, and me.',
          'The old lodge behind me is being readied for travelers. When the roads south open again, this square will be loud with boots and bargains.',
          'Rest as long as you like. The crossing keeps its own quiet promises.',
        ],
      },
    },
    {
      id: 'crossing-notice-board',
      type: 'sign',
      position: { x: 452, y: 348 },
      radius: 32,
      promptLabel: 'Inspect',
      priority: 1,
      enabled: true,
      effect: {
        kind: 'inspect',
        speaker: 'Dawnroot Notice Board',
        lines: [
          'CROSSING NOTICE — The south and east roads are closed while the wardens rebuild the old waymarkers.',
          'Travelers may rest at the fountain square. Dawnroot Lodge opens its doors soon.',
        ],
      },
    },
  ],
  extraColliders: [
    // World border ring.
    { x: 0, y: 0, w: 768, h: 32 },
    { x: 0, y: 616, w: 768, h: 24 },
    { x: 0, y: 0, w: 24, h: 640 },
    { x: 744, y: 0, w: 24, h: 640 },
    // Pond water.
    { x: 94, y: 456, w: 92, h: 56 },
    { x: 82, y: 470, w: 116, h: 30 },
  ],
  spawn: { x: 392, y: 420 },
  spawns: [
    // Return point outside the lodge entrance, facing away from the door.
    { id: 'lodge-outside', x: 384, y: 196, facing: 's' },
  ],
  musicTrackId: 'dawnroot-day',
};
