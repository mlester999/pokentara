import type { Page } from '@playwright/test';

export interface DebugPlayer {
  x: number;
  y: number;
  direction: string;
  moving: boolean;
  running: boolean;
}

/** Wait for the world scene to finish booting. */
export async function waitForReady(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as unknown as { __pokentara?: { isReady(): boolean } }).__pokentara?.isReady() ===
      true,
    undefined,
    { timeout: 20_000 },
  );
}

export async function getPlayer(page: Page): Promise<DebugPlayer> {
  return page.evaluate(() =>
    (window as unknown as { __pokentara: { getPlayer(): DebugPlayer } }).__pokentara.getPlayer(),
  );
}

export async function teleport(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([tx, ty]) =>
      (
        window as unknown as { __pokentara: { setPlayerPosition(x: number, y: number): void } }
      ).__pokentara.setPlayerPosition(tx!, ty!),
    [x, y],
  );
  // Let the scene run a frame so targeting/prompt state updates.
  await page.waitForTimeout(120);
}

export interface DebugAudioState {
  unlocked: boolean;
  contextState: string;
  intendedTrackId: string | null;
  currentTrackId: string | null;
  activeTrackCount: number;
  masterGain: number | null;
  musicGain: number | null;
  effectsGain: number | null;
}

interface WorldDebugHook {
  getMapId(): string;
  getPreviousMapId(): string | null;
  getAreaName(): string;
  getTransitionPhase(): string;
  getAudioState(): DebugAudioState;
}

function hook(page: Page) {
  return page.evaluate(() => {
    const h = (window as unknown as { __pokentara: WorldDebugHook }).__pokentara;
    return {
      mapId: h.getMapId(),
      previousMapId: h.getPreviousMapId(),
      areaName: h.getAreaName(),
      transitionPhase: h.getTransitionPhase(),
    };
  });
}

export async function getWorldState(page: Page) {
  return hook(page);
}

export async function getAudioState(page: Page): Promise<DebugAudioState> {
  return page.evaluate(() =>
    (window as unknown as { __pokentara: WorldDebugHook }).__pokentara.getAudioState(),
  );
}

/** Wait until the given map is active and its transition has fully settled. */
export async function waitForMap(page: Page, mapId: string): Promise<void> {
  await page.waitForFunction(
    (expected) => {
      const h = (window as unknown as { __pokentara?: WorldDebugHook }).__pokentara;
      return h?.getMapId() === expected && h.getTransitionPhase() === 'idle';
    },
    mapId,
    { timeout: 10_000 },
  );
}

/** Briefly tap a movement key so the player faces that direction. */
export async function face(page: Page, key: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD'): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(90);
  await page.keyboard.up(key);
  await page.waitForTimeout(120);
}

/** Assert there is no page-level scrolling in either axis. */
export async function expectNoPageScroll(page: Page): Promise<{ x: boolean; y: boolean }> {
  return page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return {
      x: el.scrollWidth <= el.clientWidth + 1,
      y: el.scrollHeight <= el.clientHeight + 1,
    };
  });
}
