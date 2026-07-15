import { expect, test } from '@playwright/test';
import { waitForReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

test('Game Menu opens from the HUD button and closes with Escape', async ({ page }) => {
  await waitForReady(page);
  await page.getByTestId('menu-button').click();
  await expect(page.getByTestId('game-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
});

test('Escape opens the Game Menu; settings stack returns to it on Escape', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();

  await page.getByTestId('menu-settings').click();
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  await expect(page.getByTestId('game-menu')).toHaveCount(0); // only one primary modal

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
});

test('Return to Game closes the menu', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-return').click();
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
});

test('How to Play opens from the menu and returns to it', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-how-to-play').click();
  await expect(page.getByTestId('how-to-play')).toBeVisible();
  await expect(page.getByTestId('how-to-play')).toContainText('Hold to run');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('no Pause wording or pause icon remains in the interface', async ({ page }) => {
  await waitForReady(page);
  await expect(page.getByTestId('menu-button')).toHaveAttribute('aria-label', 'Game menu');
  await expect(page.getByText('Paused', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  const menuText = await page.getByTestId('game-menu').textContent();
  expect(menuText?.toLowerCase()).not.toContain('pause');
  expect(menuText?.toLowerCase()).not.toContain('resume');
  await page.keyboard.press('Escape');
});

test('opening the Game Menu never pauses the world: scene runs, animations continue', async ({
  page,
}) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();

  type Hook = { isScenePaused(): boolean; getWorldTime(): number };
  const probe = () =>
    page.evaluate(() => {
      const hook = (window as unknown as { __pokentara: Hook }).__pokentara;
      return { paused: hook.isScenePaused(), time: hook.getWorldTime() };
    });

  const first = await probe();
  expect(first.paused).toBe(false);
  await page.waitForTimeout(400);
  const second = await probe();
  expect(second.paused).toBe(false);
  // The scene clock keeps advancing behind the menu — the world is live.
  expect(second.time).toBeGreaterThan(first.time + 200);
  await page.keyboard.press('Escape');
});

test('settings change immediately and persist across reload', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-settings').click();

  await page.getByTestId('setting-reduced-motion').click();
  await expect(page.getByTestId('setting-reduced-motion')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('setting-scale-110').click();
  await expect(page.getByTestId('setting-scale-110')).toHaveAttribute('aria-pressed', 'true');

  // Applied immediately.
  const applied = await page.evaluate(() => ({
    scale: getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim(),
    reduced: document.documentElement.classList.contains('reduced-motion'),
  }));
  expect(applied).toEqual({ scale: '1.1', reduced: true });

  // Persisted after a full reload.
  await waitForReady(page);
  const persisted = await page.evaluate(() => ({
    scale: getComputedStyle(document.documentElement).getPropertyValue('--ui-scale').trim(),
    reduced: document.documentElement.classList.contains('reduced-motion'),
    raw: window.localStorage.getItem('pokentara.settings.v1'),
  }));
  expect(persisted.scale).toBe('1.1');
  expect(persisted.reduced).toBe(true);
  expect(JSON.parse(persisted.raw ?? '{}')).toMatchObject({
    reducedMotion: true,
    interfaceScale: 110,
  });

  // Reset for other tests.
  await page.evaluate(() => window.localStorage.removeItem('pokentara.settings.v1'));
});

test('modal respects viewport margins and internal scrolling', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  const box = await page.getByTestId('game-menu').boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(30);
  expect(box!.y).toBeGreaterThanOrEqual(30);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width - 30);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height - 30);
});

test('backdrop click closes the modal', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  await page.mouse.click(30, 400); // outside the centered panel
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
});
