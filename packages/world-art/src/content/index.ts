/**
 * Server-safe world content entry point (`@pokentara/world-art/content`).
 *
 * Exposes ONLY the deterministic map data, collision rectangles, spawns and
 * transitions — no canvas painters, no DOM types — so the authoritative
 * game server validates movement against the exact same world definition
 * the Phaser client renders, without ever importing rendering code.
 */
export {
  worldWidthPx,
  worldHeightPx,
  allColliders,
  GLOWING_PROP_KINDS,
  type MapContent,
  type TerrainKind,
  type PropKind,
  type PropPlacement,
  type NpcPlacement,
  type InteractionEffect,
  type InteractableContent,
  type PondDef,
} from './types';
export { dawnrootCrossing } from './dawnroot';
export { dawnrootLodge } from './lodge';
export { worldMaps, getMapById, mapTransitions, areaMusic } from './registry';
