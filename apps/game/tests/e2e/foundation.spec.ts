import { expect, test } from '@playwright/test';
import { expectNoPageScroll, waitForReady } from './helpers';

test.describe('game foundation (desktop 1920×1080)', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('canvas mounts, HUD renders real state, no console errors, no page scroll', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(error.message));

    await waitForReady(page);

    // Canvas exists and fills the viewport.
    const canvas = page.locator('.game-host canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box!.width).toBeGreaterThan(1800);
    expect(box!.height).toBeGreaterThan(1000);

    // HUD shows real Phase 1 state.
    await expect(page.getByTestId('player-card')).toBeVisible();
    await expect(page.getByTestId('player-card')).toContainText('Wanderer');
    await expect(page.getByTestId('area-badge')).toHaveText('Dawnroot Crossing');
    // The disabled auth mode is clearly identified as local development.
    await expect(page.getByTestId('session-indicator')).toContainText('Local dev session');
    await expect(page.getByTestId('menu-button')).toBeVisible();
    await expect(page.getByTestId('menu-button')).toHaveAttribute('aria-label', 'Game menu');

    // Desktop layout: no touch controls, no interaction prompt at spawn.
    await expect(page.getByTestId('virtual-joystick')).toHaveCount(0);
    await expect(page.getByTestId('action-button')).toHaveCount(0);
    await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);

    const scroll = await expectNoPageScroll(page);
    expect(scroll).toEqual({ x: true, y: true });

    expect(consoleErrors).toEqual([]);
  });
});

test.describe('canvas resize', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('canvas follows window resizes without overflow', async ({ page }) => {
    await waitForReady(page);
    await page.setViewportSize({ width: 900, height: 700 });
    await page.waitForTimeout(250);
    const box = await page.locator('.game-host canvas').boundingBox();
    expect(Math.abs(box!.width - 900)).toBeLessThanOrEqual(2);
    expect(Math.abs(box!.height - 700)).toBeLessThanOrEqual(2);
    const scroll = await expectNoPageScroll(page);
    expect(scroll).toEqual({ x: true, y: true });
  });
});
