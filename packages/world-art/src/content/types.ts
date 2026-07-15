import type { Interactable, Rect, SpawnMarker, Vec2 } from '@pokentara/game-core';

/**
 * Ground terrain cell kinds. Outdoor maps use grass/cobble/dirt; interiors
 * use wood floor, rugs and solid wall cells (walls are also colliders).
 */
export type TerrainKind = 'grass' | 'cobble' | 'dirt' | 'wood-floor' | 'rug' | 'wall';

export type PropKind =
  | 'building'
  | 'fountain'
  | 'tree'
  | 'bush'
  | 'lamp'
  | 'barrel'
  | 'crate'
  | 'notice-board'
  | 'bed'
  | 'table'
  | 'shelf'
  | 'plant'
  | 'lantern'
  | 'stool';

/** Prop kinds that render a soft pulsing light glow (world light sources). */
export const GLOWING_PROP_KINDS: ReadonlySet<PropKind> = new Set(['lamp', 'lantern']);

export interface PropPlacement {
  id: string;
  kind: PropKind;
  /** World position of the prop's base center (feet), in pixels. */
  x: number;
  y: number;
  /** Solid footprint, absent for purely decorative props. */
  collider?: Rect;
}

export interface NpcPlacement {
  id: string;
  name: string;
  /** Character sheet prefix, e.g. 'npc-warden' (registered at boot). */
  sprite: string;
  x: number;
  y: number;
  collider: Rect;
}

export type InteractionEffect =
  | { kind: 'npc'; speaker: string; lines: readonly string[] }
  | { kind: 'inspect'; speaker: string; lines: readonly string[] }
  | { kind: 'transition'; transitionId: string };

/** Content-side interactable: geometry/priority plus its effect. */
export interface InteractableContent extends Omit<Interactable, 'metadata'> {
  effect: InteractionEffect;
}

export interface PondDef {
  /** Ellipse center and radii in world pixels (painted into the ground). */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  colliders: readonly Rect[];
  /** Sparkle animation anchor points on the water surface. */
  sparkles: readonly Vec2[];
}

export interface MapContent {
  id: string;
  name: string;
  tileSize: number;
  /** Map size in tiles. */
  widthTiles: number;
  heightTiles: number;
  /** True for enclosed interiors (skips outdoor border/pond painting). */
  indoor?: boolean;
  /** Terrain kind per cell, row-major [y][x]. */
  terrain: TerrainKind[][];
  /** Outdoor water feature; interiors have none. */
  pond?: PondDef;
  props: readonly PropPlacement[];
  npcs: readonly NpcPlacement[];
  interactables: readonly InteractableContent[];
  /** Extra colliders (map border, walls, pond) beyond prop footprints. */
  extraColliders: readonly Rect[];
  /** Default spawn used when no named marker applies. */
  spawn: Vec2;
  /** Named spawn markers referenced by map transitions. */
  spawns: readonly SpawnMarker[];
  /** Background track for this area, null for silence (see audio manager). */
  musicTrackId: string | null;
}

export function worldWidthPx(map: MapContent): number {
  return map.widthTiles * map.tileSize;
}

export function worldHeightPx(map: MapContent): number {
  return map.heightTiles * map.tileSize;
}

/** All solid rectangles for the collision step. */
export function allColliders(map: MapContent): Rect[] {
  const rects: Rect[] = [...map.extraColliders];
  for (const prop of map.props) {
    if (prop.collider) rects.push(prop.collider);
  }
  for (const npc of map.npcs) {
    rects.push(npc.collider);
  }
  return rects;
}
