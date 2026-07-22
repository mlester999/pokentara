/**
 * Centralized gameplay tuning and world configuration for Phase 1.
 * Gameplay code must read these values rather than embedding magic numbers.
 */
export const gameConfig = {
  build: {
    phase: 3,
    label: 'Multiplayer',
    version: '0.3.0',
    /** Public development-stage label shown on the website and HUD. */
    stage: 'Pre-Alpha',
  },
  world: {
    /** Size of one square tile in world pixels. */
    tileSize: 16,
    /** Working name of the Phase 1 development town. */
    starterMapId: 'dawnroot-crossing',
    starterMapName: 'Dawnroot Crossing',
    /** Working name of the Phase 1 enterable house interior. */
    lodgeMapId: 'dawnroot-lodge',
    lodgeMapName: 'Dawnroot Lodge',
  },
  transition: {
    /** Screen fade to dark when leaving a map, in milliseconds. */
    fadeOutMs: 300,
    /** Screen fade back in on the destination map, in milliseconds. */
    fadeInMs: 300,
    /** Fade duration under a reduced-motion preference. */
    reducedMotionFadeMs: 80,
    /**
     * The loading mark appears only when map activation genuinely takes
     * longer than this; instant activations never flash a loading screen.
     */
    loadingIndicatorDelayMs: 250,
    /** Milliseconds after a transition completes before another may start
     * (prevents accidental instant re-entry at the destination door). */
    reentryCooldownMs: 400,
  },
  movement: {
    /**
     * Walking speed in world pixels per second. The pre-walk/run build moved
     * at a single 76 px/s; the owner kept that as the run speed and walking
     * became 76 × 0.68 = 51.68, rounded to 52 for whole-pixel tuning.
     */
    walkSpeed: 52,
    /** Running speed — exactly the original Phase 1 movement speed. */
    runSpeed: 76,
    /** Joystick inputs below this magnitude are ignored. */
    joystickDeadzone: 0.25,
    /** Joystick magnitude that engages running (hysteresis upper bound). */
    mobileRunEnterThreshold: 0.8,
    /** Running persists until magnitude drops below this (lower bound). */
    mobileRunExitThreshold: 0.72,
    /** Degrees of hysteresis before the facing octant switches. */
    directionHysteresisDeg: 10,
    /** Walk-cycle playback in frames per second while walking. */
    walkAnimationRate: 7,
    /** Walk-cycle playback while running — the original Phase 1 rate. */
    runAnimationRate: 10,
  },
  camera: {
    /** Minimum integer zoom so pixel art stays crisp on small screens. */
    minZoom: 2,
    /** Maximum integer zoom on very large displays. */
    maxZoom: 4,
    lerp: 0.12,
    deadzone: { width: 48, height: 36 },
  },
  interaction: {
    /** Default interaction radius in world pixels when content omits one. */
    defaultRadius: 28,
    /** Minimum milliseconds between accepted interaction activations. */
    activationCooldownMs: 350,
  },
  ui: {
    /** Interface scale options offered in settings (percent). */
    interfaceScales: [90, 100, 110],
    modalMargins: {
      desktopPx: 32,
      tabletPx: 24,
      mobilePx: 16,
    },
  },
  settings: {
    storageKey: 'pokentara.settings.v1',
  },
  audio: {
    /** Default category volumes (0–100); persisted per player in settings. */
    defaultMasterVolume: 80,
    defaultMusicVolume: 55,
    defaultEffectsVolume: 70,
    /** Crossfade length when the background track changes between maps. */
    musicCrossfadeMs: 900,
    /** Minimum milliseconds between plays of the same one-shot effect. */
    effectMinIntervalMs: 70,
  },
  multiplayer: {
    /**
     * Approved future requirement (Phase 3): world channels default to a
     * maximum of 40 active players. Capacity is enforced by the
     * authoritative multiplayer server — the client can never bypass it —
     * and full channels must reject additional joins cleanly. No channel
     * system, selector, population display or API exists in Phase 1; this
     * value is recorded here so later phases build against one source of
     * truth instead of scattering the number.
     */
    defaultChannelCapacity: 40,
  },
} as const;

export type GameConfig = typeof gameConfig;
