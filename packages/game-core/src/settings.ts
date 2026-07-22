import { z } from 'zod';
import { clampVolume } from './audio';

/** Touch-control visibility preference. */
export const touchControlModes = ['auto', 'visible', 'hidden'] as const;
export type TouchControlMode = (typeof touchControlModes)[number];

export const interfaceScales = [90, 100, 110] as const;
export type InterfaceScale = (typeof interfaceScales)[number];

export interface GameSettings {
  reducedMotion: boolean;
  touchControls: TouchControlMode;
  interfaceScale: InterfaceScale;
  /** Render other players' usernames above their avatars (Phase 3). */
  showPlayerNames: boolean;
  /**
   * Audio preferences. Volumes are whole numbers in [0, 100]; each mute is
   * independent and never erases its saved volume (unmuting restores it).
   * Interface sounds share the sound-effect category by design.
   */
  masterVolume: number;
  masterMuted: boolean;
  musicVolume: number;
  musicMuted: boolean;
  effectsVolume: number;
  effectsMuted: boolean;
}

export const defaultSettings: GameSettings = {
  reducedMotion: false,
  touchControls: 'auto',
  interfaceScale: 100,
  showPlayerNames: true,
  masterVolume: 80,
  masterMuted: false,
  musicVolume: 55,
  musicMuted: false,
  effectsVolume: 70,
  effectsMuted: false,
};

/** Volume field: out-of-range numbers clamp, anything else degrades to the default. */
function volumeField(fallback: number) {
  return z
    .number()
    .catch(fallback)
    .transform((value) => clampVolume(value, fallback));
}

const settingsSchema = z.object({
  reducedMotion: z.boolean().catch(defaultSettings.reducedMotion),
  touchControls: z.enum(touchControlModes).catch(defaultSettings.touchControls),
  interfaceScale: z
    .union([z.literal(90), z.literal(100), z.literal(110)])
    .catch(defaultSettings.interfaceScale),
  showPlayerNames: z.boolean().catch(defaultSettings.showPlayerNames),
  masterVolume: volumeField(defaultSettings.masterVolume),
  masterMuted: z.boolean().catch(defaultSettings.masterMuted),
  musicVolume: volumeField(defaultSettings.musicVolume),
  musicMuted: z.boolean().catch(defaultSettings.musicMuted),
  effectsVolume: volumeField(defaultSettings.effectsVolume),
  effectsMuted: z.boolean().catch(defaultSettings.effectsMuted),
});

/**
 * Parse persisted settings JSON. Corrupted or partial data degrades
 * field-by-field to defaults instead of throwing, so a bad localStorage
 * entry can never break the game. Legacy Phase 1 entries that predate the
 * audio settings migrate implicitly: their missing audio fields fill in
 * with the defaults while every stored preference is kept.
 */
export function parseSettings(raw: string | null | undefined): GameSettings {
  if (!raw) return { ...defaultSettings };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...defaultSettings };
  }
  if (typeof data !== 'object' || data === null) return { ...defaultSettings };
  return settingsSchema.parse({ ...defaultSettings, ...data });
}

export function serializeSettings(settings: GameSettings): string {
  return JSON.stringify(settings);
}

/**
 * Whether touch controls should render given the preference and the
 * device's touch capability.
 */
export function shouldShowTouchControls(mode: TouchControlMode, deviceHasTouch: boolean): boolean {
  switch (mode) {
    case 'auto':
      return deviceHasTouch;
    case 'visible':
      return true;
    case 'hidden':
      return false;
  }
}
