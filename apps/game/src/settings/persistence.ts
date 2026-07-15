/**
 * Settings persistence and side effects. Load happens once at startup;
 * every change is applied immediately (CSS scale, reduced-motion class,
 * uiStore flag for the scene) and persisted to localStorage.
 */
import { gameConfig } from '@pokentara/config';
import type { GameSettings } from '@pokentara/game-core';
import { defaultSettings, parseSettings, serializeSettings } from '@pokentara/game-core';
import { settingsStore, uiStore } from '../game/bridge';

const KEY = gameConfig.settings.storageKey;

export function loadSettings(): GameSettings {
  try {
    return parseSettings(window.localStorage.getItem(KEY));
  } catch {
    // Storage can be unavailable (private mode, embedded contexts).
    return { ...defaultSettings };
  }
}

function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(KEY, serializeSettings(settings));
  } catch {
    // Non-fatal: settings simply won't persist this session.
  }
}

function applySideEffects(settings: GameSettings): void {
  const root = document.documentElement;
  root.style.setProperty('--ui-scale', String(settings.interfaceScale / 100));
  root.classList.toggle('reduced-motion', settings.reducedMotion);
  uiStore.set({ reducedMotion: settings.reducedMotion });
}

/** Initialize settings and keep side effects + storage in sync. Returns an
 * unsubscribe function for teardown. */
export function initSettings(): () => void {
  const loaded = loadSettings();
  settingsStore.set(loaded);
  applySideEffects(loaded);
  return settingsStore.subscribe((state) => {
    // The store state is the full GameSettings shape (including the audio
    // categories); persist it as one unit through the same v1 key.
    applySideEffects(state);
    saveSettings(state);
  });
}
