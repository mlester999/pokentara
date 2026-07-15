/**
 * Pure audio math and music-transition decisions. The runtime audio manager
 * (WebAudio, in the game app) is a thin shell over these functions so every
 * behavioral rule stays unit-testable.
 */

export const VOLUME_MIN = 0;
export const VOLUME_MAX = 100;

/**
 * Clamp a stored/user volume to a whole number in [0, 100]. Non-finite or
 * non-numeric input degrades to the provided fallback rather than throwing.
 */
export function clampVolume(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(num)));
}

/** Gain in [0, 1] for one volume/mute pair. Muting never alters the volume. */
export function effectiveGain(volume: number, muted: boolean): number {
  if (muted) return 0;
  return clampVolume(volume, VOLUME_MIN) / VOLUME_MAX;
}

export interface VolumeChannel {
  volume: number;
  muted: boolean;
}

/** Combined gain for a category routed through the master channel. */
export function categoryGain(master: VolumeChannel, category: VolumeChannel): number {
  return (
    effectiveGain(master.volume, master.muted) * effectiveGain(category.volume, category.muted)
  );
}

/** What the music layer should do when the active area's track changes. */
export type MusicChange =
  | { kind: 'keep' }
  | { kind: 'start'; trackId: string }
  | { kind: 'crossfade'; trackId: string }
  | { kind: 'stop' };

/**
 * Decide the music action for a map change. The same track keeps playing
 * (never restarted — this is the duplicate-playback guard), a different
 * track crossfades, silence starts cleanly, and a music-less map stops.
 */
export function resolveMusicChange(
  currentTrackId: string | null,
  nextTrackId: string | null,
): MusicChange {
  if (nextTrackId === currentTrackId) return { kind: 'keep' };
  if (nextTrackId === null) return { kind: 'stop' };
  if (currentTrackId === null) return { kind: 'start', trackId: nextTrackId };
  return { kind: 'crossfade', trackId: nextTrackId };
}

export interface AreaMusicEntry {
  mapId: string;
  musicTrackId: string | null;
}

/** Track configured for a map, null when the map has no (or unknown) music. */
export function resolveMusicForMap(
  mapId: string,
  mapping: readonly AreaMusicEntry[],
): string | null {
  return mapping.find((entry) => entry.mapId === mapId)?.musicTrackId ?? null;
}

/**
 * Gate for repeated one-shot sound effects (held inputs, rapid taps): the
 * same effect id may fire again only after `minIntervalMs`.
 */
export function canPlayEffect(
  lastPlayedMs: number | null,
  nowMs: number,
  minIntervalMs: number,
): boolean {
  if (lastPlayedMs === null) return true;
  return nowMs - lastPlayedMs >= minIntervalMs;
}
