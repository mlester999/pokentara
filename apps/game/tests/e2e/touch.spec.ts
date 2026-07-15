import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { face, getPlayer, getWorldState, teleport, waitForMap, waitForReady } from './helpers';

/** Drive the joystick with synthetic pointer events (touch pointerType). */
async function dragJoystick(page: Page, dx: number, dy: number) {
  await page.evaluate(
    ([mx, my]) => {
      const stick = document.querySelector('[data-testid="virtual-joystick"]');
      if (!stick) throw new Error('joystick missing');
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const opts = { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true };
      stick.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientX: cx, clientY: cy }));
      stick.dispatchEvent(
        new PointerEvent('pointermove', { ...opts, clientX: cx + mx!, clientY: cy + my! }),
      );
    },
    [dx, dy],
  );
}

async function releaseJoystick(page: Page) {
  await page.evaluate(() => {
    const stick = document.querySelector('[data-testid="virtual-joystick"]');
    stick?.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 7,
        pointerType: 'touch',
        isPrimary: true,
      }),
    );
  });
}

test.describe('mobile portrait 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('partial joystick walks, near-full joystick runs, release resets both', async ({ page }) => {
    await waitForReady(page);

    // Moderate displacement (≈50% of the 40px radius) → walking.
    await dragJoystick(page, 20, 0);
    await page.waitForTimeout(300);
    const walking = await getPlayer(page);
    expect(walking.moving).toBe(true);
    expect(walking.running).toBe(false);

    // Near-full displacement (≥80%) → running without releasing the stick.
    await dragJoystick(page, 40, 0);
    await page.waitForTimeout(300);
    const running = await getPlayer(page);
    expect(running.running).toBe(true);

    // Dip into the hysteresis band (0.72–0.80) → still running, no flicker.
    await dragJoystick(page, 31, 0);
    await page.waitForTimeout(200);
    expect((await getPlayer(page)).running).toBe(true);

    // Drop below the exit threshold → walking again.
    await dragJoystick(page, 20, 0);
    await page.waitForTimeout(200);
    const backToWalk = await getPlayer(page);
    expect(backToWalk.moving).toBe(true);
    expect(backToWalk.running).toBe(false);

    // Release → full stop and run-state reset.
    await releaseJoystick(page);
    await page.waitForTimeout(200);
    const released = await getPlayer(page);
    expect(released.moving).toBe(false);
    expect(released.running).toBe(false);
  });

  test('joystick shows, moves the player, and resets on release', async ({ page }) => {
    await waitForReady(page);
    await expect(page.getByTestId('virtual-joystick')).toBeVisible();
    await expect(page.getByTestId('action-button')).toHaveCount(0);

    const start = await getPlayer(page);
    await dragJoystick(page, 34, 0);
    await page.waitForTimeout(450);
    await releaseJoystick(page);
    const after = await getPlayer(page);
    expect(after.x).toBeGreaterThan(start.x + 8);

    // Fully stops after release.
    await page.waitForTimeout(150);
    const rest = await getPlayer(page);
    await page.waitForTimeout(250);
    const later = await getPlayer(page);
    expect(later.x).toBe(rest.x);
    expect(later.moving).toBe(false);
  });

  test('contextual action button appears in range and triggers the dialogue', async ({ page }) => {
    await waitForReady(page);
    await teleport(page, 368, 380);
    const button = page.getByTestId('action-button');
    await expect(button).toBeVisible();
    await expect(button).toContainText('Talk');

    await button.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await expect(page.getByTestId('dialogue-panel')).toBeVisible();
    // Button hides while the dialogue (a primary modal) is open.
    await expect(page.getByTestId('action-button')).toHaveCount(0);
    await page.getByTestId('dialogue-continue').click();
    await page.getByTestId('dialogue-continue').click();
    await page.getByTestId('dialogue-continue').click();
    await expect(page.getByTestId('dialogue-panel')).toHaveCount(0);
  });

  test('contextual Enter action appears at the lodge door and fires exactly once', async ({
    page,
  }) => {
    await waitForReady(page);
    await teleport(page, 384, 200);
    await face(page, 'KeyW');

    const button = page.getByTestId('action-button');
    await expect(button).toBeVisible();
    await expect(button).toContainText('Enter');

    // Two rapid taps dispatched back-to-back: the double-activation guard
    // plus the transition machine must collapse them into a single entry.
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="action-button"]');
      const opts: PointerEventInit = { bubbles: true, pointerType: 'touch', isPrimary: true };
      el?.dispatchEvent(new PointerEvent('pointerdown', opts));
      el?.dispatchEvent(new PointerEvent('pointerdown', opts));
    });
    await waitForMap(page, 'dawnroot-lodge');
    await page.waitForTimeout(500);
    expect((await getWorldState(page)).mapId).toBe('dawnroot-lodge');

    // The action button hides while no target is in range facing north.
    await expect(page.getByTestId('action-button')).toHaveCount(0);

    // Walking away from a target hides the contextual action again.
    await face(page, 'KeyS');
    await expect(page.getByTestId('action-button')).toContainText('Exit');
    await teleport(page, 190, 140); // open floor, out of range of everything
    await expect(page.getByTestId('action-button')).toHaveCount(0);
  });

  test('joystick and action button sit inside the viewport without overlap', async ({ page }) => {
    await waitForReady(page);
    await teleport(page, 368, 380);
    const stick = await page.getByTestId('virtual-joystick').boundingBox();
    const action = await page.getByTestId('action-button').boundingBox();
    const viewport = page.viewportSize()!;
    expect(stick!.x).toBeGreaterThanOrEqual(8);
    expect(stick!.y + stick!.height).toBeLessThanOrEqual(viewport.height - 8);
    expect(action!.x + action!.width).toBeLessThanOrEqual(viewport.width - 8);
    // Horizontal separation: no overlap between the two control zones.
    expect(stick!.x + stick!.width).toBeLessThan(action!.x);
  });

  test('top HUD clusters never overlap on the narrowest layout', async ({ page }) => {
    await waitForReady(page);
    const card = await page.getByTestId('player-card').boundingBox();
    const badge = await page.getByTestId('area-badge').boundingBox();
    const menu = await page.getByTestId('menu-button').boundingBox();
    const viewport = page.viewportSize()!;
    // Identity card ends before the area badge begins; badge before the menu.
    expect(card!.x + card!.width).toBeLessThanOrEqual(badge!.x);
    expect(badge!.x + badge!.width).toBeLessThanOrEqual(menu!.x + 1);
    expect(menu!.x + menu!.width).toBeLessThanOrEqual(viewport.width - 8);
  });
});

test.describe('mobile landscape 932×430', () => {
  test.use({ viewport: { width: 932, height: 430 }, hasTouch: true });

  test('compact landscape layout keeps controls usable', async ({ page }) => {
    await waitForReady(page);
    await expect(page.getByTestId('virtual-joystick')).toBeVisible();
    const stick = await page.getByTestId('virtual-joystick').boundingBox();
    const viewport = page.viewportSize()!;
    expect(stick!.y + stick!.height).toBeLessThanOrEqual(viewport.height - 8);

    const start = await getPlayer(page);
    await dragJoystick(page, 0, -34);
    await page.waitForTimeout(400);
    await releaseJoystick(page);
    const after = await getPlayer(page);
    expect(after.y).toBeLessThan(start.y - 6);
  });

  test('touch controls can be hidden from settings', async ({ page }) => {
    await waitForReady(page);
    await page.getByTestId('menu-button').click();
    await page.getByTestId('menu-settings').click();
    await page.getByTestId('setting-touch-hidden').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('virtual-joystick')).toHaveCount(0);
    await page.evaluate(() => window.localStorage.removeItem('pokentara.settings.v1'));
  });

  test('settings sliders and mute controls stay touch-friendly in landscape', async ({ page }) => {
    await waitForReady(page);
    await page.getByTestId('menu-button').click();
    await page.getByTestId('menu-settings').click();
    const slider = await page.getByTestId('setting-master-slider').boundingBox();
    const mute = await page.getByTestId('setting-master-mute').boundingBox();
    const viewport = page.viewportSize()!;
    expect(slider!.height).toBeGreaterThanOrEqual(24);
    expect(mute!.height).toBeGreaterThanOrEqual(30);
    expect(mute!.x + mute!.width).toBeLessThanOrEqual(viewport.width - 8);
    // The settings body scrolls internally rather than overflowing the panel.
    const panel = await page.getByTestId('settings-panel').boundingBox();
    expect(panel!.y + panel!.height).toBeLessThanOrEqual(viewport.height - 8);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });
});
