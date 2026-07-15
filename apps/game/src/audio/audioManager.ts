/**
 * The one centralized audio manager. Nothing else in the app may create
 * audio: React components and Phaser objects trigger sound only through
 * `playEffect`, and background music follows the current map automatically.
 *
 * Node graph: [track]* → musicBus ─┐
 *             [effect]* → sfxBus  ─┴→ masterBus → destination
 *
 * Browser-autoplay behavior: the AudioContext is created only on the first
 * valid user gesture (any pointer press or gameplay key). Until then the
 * intended music state is remembered and starts silently correct once audio
 * unlocks. Repeated gestures never start duplicate copies; hiding the tab
 * suspends processing and returning restores it.
 */
import { gameConfig } from '@pokentara/config';
import {
  canPlayEffect,
  effectiveGain,
  resolveMusicChange,
  resolveMusicForMap,
} from '@pokentara/game-core';
import { areaMusic } from '@pokentara/world-art';
import { overlayStore, settingsStore, worldStore } from '../game/bridge';
import { startMusicTrack, type ActiveTrack } from './music';
import { getMusicTrackDef } from './tracks';
import { synthesizeEffect, type SfxId } from './sfx';

interface AudioManagerState {
  ctx: AudioContext | null;
  masterBus: GainNode | null;
  musicBus: GainNode | null;
  sfxBus: GainNode | null;
  unlocked: boolean;
  unlocking: boolean;
  /** Track that should be audible for the current map (even before unlock). */
  intendedTrackId: string | null;
  /** Currently sounding track instances (two briefly during a crossfade). */
  activeTracks: ActiveTrack[];
  lastEffectAt: Partial<Record<SfxId, number>>;
  cleanupFns: Array<() => void>;
}

const state: AudioManagerState = {
  ctx: null,
  masterBus: null,
  musicBus: null,
  sfxBus: null,
  unlocked: false,
  unlocking: false,
  intendedTrackId: null,
  activeTracks: [],
  lastEffectAt: {},
  cleanupFns: [],
};

function applyVolumes(): void {
  if (!state.ctx || !state.masterBus || !state.musicBus || !state.sfxBus) return;
  const settings = settingsStore.get();
  const at = state.ctx.currentTime;
  // Short ramps avoid zipper clicks while a slider drags.
  state.masterBus.gain.setTargetAtTime(
    effectiveGain(settings.masterVolume, settings.masterMuted),
    at,
    0.02,
  );
  state.musicBus.gain.setTargetAtTime(
    effectiveGain(settings.musicVolume, settings.musicMuted),
    at,
    0.02,
  );
  state.sfxBus.gain.setTargetAtTime(
    effectiveGain(settings.effectsVolume, settings.effectsMuted),
    at,
    0.02,
  );
}

/** The track instance currently fading in / playing (last started wins). */
function currentTrackId(): string | null {
  return state.activeTracks.length > 0
    ? state.activeTracks[state.activeTracks.length - 1]!.id
    : null;
}

function applyMusicIntent(crossfadeMs: number): void {
  if (!state.ctx || !state.musicBus || !state.unlocked) return;
  const change = resolveMusicChange(currentTrackId(), state.intendedTrackId);
  if (change.kind === 'keep') return;
  if (change.kind === 'stop') {
    for (const track of state.activeTracks) track.stop(crossfadeMs);
    state.activeTracks = [];
    return;
  }
  const def = getMusicTrackDef(change.trackId);
  if (!def) return;
  if (change.kind === 'crossfade') {
    for (const track of state.activeTracks) track.stop(crossfadeMs);
    state.activeTracks = [];
  }
  state.activeTracks.push(startMusicTrack(state.ctx, state.musicBus, def, crossfadeMs));
}

function unlock(): void {
  if (state.unlocked || state.unlocking) return;
  state.unlocking = true;
  try {
    if (!state.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        // No WebAudio at all: stay silent, never alarm the player.
        state.unlocking = false;
        return;
      }
      state.ctx = new Ctor();
      state.masterBus = state.ctx.createGain();
      state.musicBus = state.ctx.createGain();
      state.sfxBus = state.ctx.createGain();
      state.musicBus.connect(state.masterBus);
      state.sfxBus.connect(state.masterBus);
      state.masterBus.connect(state.ctx.destination);
      // Silent keep-alive source: without any live input Chromium stops
      // processing an idle bus, freezing its gain automation (and the
      // introspection tests read stale values). One zero-offset constant
      // source keeps the whole bus graph active at negligible cost.
      const keepAlive = state.ctx.createConstantSource();
      keepAlive.offset.value = 0;
      keepAlive.connect(state.musicBus);
      keepAlive.connect(state.sfxBus);
      keepAlive.start();
    }
    void state.ctx
      .resume()
      .then(() => {
        state.unlocked = true;
        state.unlocking = false;
        applyVolumes();
        // Start the music that should already have been playing.
        applyMusicIntent(600);
      })
      .catch(() => {
        // Autoplay still blocked: quietly wait for the next gesture.
        state.unlocking = false;
      });
  } catch {
    state.unlocking = false;
  }
}

/** Play a one-shot effect. Rate-limited per effect id; silent until unlock. */
export function playEffect(id: SfxId): void {
  if (!state.unlocked || !state.ctx || !state.sfxBus) return;
  const now = performance.now();
  if (!canPlayEffect(state.lastEffectAt[id] ?? null, now, gameConfig.audio.effectMinIntervalMs)) {
    return;
  }
  state.lastEffectAt[id] = now;
  synthesizeEffect(state.ctx, state.sfxBus, id);
}

/** Introspection for tests and the dev debug hook — real state, no guesses. */
export function getAudioDebugState() {
  return {
    unlocked: state.unlocked,
    contextState: state.ctx?.state ?? 'none',
    intendedTrackId: state.intendedTrackId,
    currentTrackId: currentTrackId(),
    activeTrackCount: state.activeTracks.length,
    masterGain: state.masterBus?.gain.value ?? null,
    musicGain: state.musicBus?.gain.value ?? null,
    effectsGain: state.sfxBus?.gain.value ?? null,
  };
}

/** Watch the overlay store and voice menu/dialogue open and close. */
function watchOverlays(): () => void {
  let previousModal = overlayStore.get().overlay.modal?.id ?? null;
  return overlayStore.subscribe(({ overlay }) => {
    const modal = overlay.modal?.id ?? null;
    if (modal === previousModal) return;
    const wasDialogue = previousModal === 'dialogue';
    const isDialogue = modal === 'dialogue';
    if (modal !== null && previousModal === null) {
      playEffect(isDialogue ? 'dialogue-open' : 'menu-open');
    } else if (modal === null && previousModal !== null) {
      playEffect(wasDialogue ? 'dialogue-close' : 'menu-close');
    }
    previousModal = modal;
  });
}

/**
 * Initialize the audio manager: gesture unlock, settings volumes, per-map
 * music, overlay sounds and tab-visibility handling. Returns a teardown
 * that removes every listener and releases the context.
 */
export function initAudio(): () => void {
  const onGesture = () => unlock();
  window.addEventListener('pointerdown', onGesture);
  window.addEventListener('keydown', onGesture);
  state.cleanupFns.push(() => {
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
  });

  state.cleanupFns.push(settingsStore.subscribe(() => applyVolumes()));

  // Map changes drive area music (crossfade once audio is unlocked).
  const syncMusicToMap = (mapId: string) => {
    state.intendedTrackId = mapId ? resolveMusicForMap(mapId, areaMusic) : null;
    applyMusicIntent(gameConfig.audio.musicCrossfadeMs);
  };
  syncMusicToMap(worldStore.get().mapId);
  let lastMapId = worldStore.get().mapId;
  state.cleanupFns.push(
    worldStore.subscribe((world) => {
      if (world.mapId === lastMapId) return;
      lastMapId = world.mapId;
      syncMusicToMap(world.mapId);
    }),
  );

  state.cleanupFns.push(watchOverlays());

  const onVisibility = () => {
    if (!state.ctx || !state.unlocked) return;
    if (document.visibilityState === 'hidden') void state.ctx.suspend();
    else void state.ctx.resume();
  };
  document.addEventListener('visibilitychange', onVisibility);
  state.cleanupFns.push(() => document.removeEventListener('visibilitychange', onVisibility));

  return () => {
    for (const fn of state.cleanupFns) fn();
    state.cleanupFns = [];
    for (const track of state.activeTracks) track.stop(0);
    state.activeTracks = [];
    if (state.ctx) void state.ctx.close().catch(() => undefined);
    state.ctx = null;
    state.masterBus = null;
    state.musicBus = null;
    state.sfxBus = null;
    state.unlocked = false;
    state.unlocking = false;
    state.intendedTrackId = null;
    state.lastEffectAt = {};
  };
}
