/**
 * Central registry of every playable map and the named transitions between
 * them. The runtime resolves maps, spawn markers and area music from here —
 * scene code never hardcodes a specific map.
 */
import type { AreaMusicEntry, TransitionDef } from '@pokentara/game-core';
import { dawnrootCrossing } from './dawnroot';
import { dawnrootLodge } from './lodge';
import type { MapContent } from './types';

export const worldMaps: readonly MapContent[] = [dawnrootCrossing, dawnrootLodge];

export function getMapById(mapId: string): MapContent | null {
  return worldMaps.find((map) => map.id === mapId) ?? null;
}

/** Named travel edges. Doors reference these by transition id. */
export const mapTransitions: readonly TransitionDef[] = [
  {
    id: 'dawnroot-lodge-entry',
    fromMapId: dawnrootCrossing.id,
    toMapId: dawnrootLodge.id,
    destinationSpawnId: 'lodge-entry-spawn',
  },
  {
    id: 'dawnroot-lodge-exit',
    fromMapId: dawnrootLodge.id,
    toMapId: dawnrootCrossing.id,
    destinationSpawnId: 'lodge-outside',
  },
];

/** Area → background-music mapping consumed by the audio manager. */
export const areaMusic: readonly AreaMusicEntry[] = worldMaps.map((map) => ({
  mapId: map.id,
  musicTrackId: map.musicTrackId,
}));
