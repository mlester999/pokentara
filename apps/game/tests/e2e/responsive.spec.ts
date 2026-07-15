import { expect, test } from '@playwright/test';
import { expectNoPageScroll, waitForReady } from './helpers';

/** Representative pointer-device viewports (touch layouts live in touch.spec). */
const VIEWPORTS = [
  { name: 'desktop 1920×1080', width: 1920, height: 1080 },
  { name: 'laptop 1440×900', width: 1440, height: 900 },
  { name: 'tablet 1024×768', width: 1024, height: 768 },
  { name: 'tablet portrait 820×1180', width: 820, height: 1180 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('layout is sound: canvas fills, HUD inside bounds, menu modal fits', async ({ page }) => {
      await waitForReady(page);

      const canvas = await page.locator('.game-host canvas').boundingBox();
      expect(Math.abs(canvas!.width - viewport.width)).toBeLessThanOrEqual(2);
      expect(Math.abs(canvas!.height - viewport.height)).toBeLessThanOrEqual(2);

      const scroll = await expectNoPageScroll(page);
      expect(scroll).toEqual({ x: true, y: true });

      // HUD chrome stays inside the viewport.
      const card = await page.getByTestId('player-card').boundingBox();
      expect(card!.x).toBeGreaterThanOrEqual(0);
      expect(card!.y).toBeGreaterThanOrEqual(0);
      const menuButton = await page.getByTestId('menu-button').boundingBox();
      expect(menuButton!.x + menuButton!.width).toBeLessThanOrEqual(viewport.width);

      // The Game Menu keeps its margins at this size.
      await page.getByTestId('menu-button').click();
      const modal = await page.getByTestId('game-menu').boundingBox();
      const margin = viewport.width <= 640 ? 14 : viewport.width <= 1024 ? 22 : 30;
      expect(modal!.x).toBeGreaterThanOrEqual(margin);
      expect(modal!.y).toBeGreaterThanOrEqual(margin);
      expect(modal!.x + modal!.width).toBeLessThanOrEqual(viewport.width - margin);
      expect(modal!.y + modal!.height).toBeLessThanOrEqual(viewport.height - margin);

      // Settings (with the audio sliders) also fits inside the margins.
      await page.getByTestId('menu-settings').click();
      const settings = await page.getByTestId('settings-panel').boundingBox();
      expect(settings!.x).toBeGreaterThanOrEqual(margin);
      expect(settings!.x + settings!.width).toBeLessThanOrEqual(viewport.width - margin);
      expect(settings!.y + settings!.height).toBeLessThanOrEqual(viewport.height - margin);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    });
  });
}
