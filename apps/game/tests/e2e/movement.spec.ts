import { expect, test } from '@playwright/test';
import { getPlayer, waitForReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

test('WASD moves the player and updates facing', async ({ page }) => {
  await waitForReady(page);
  const start = await getPlayer(page);

  await page.keyboard.down('KeyD');
  await page.waitForTimeout(450);
  await page.keyboard.up('KeyD');

  const after = await getPlayer(page);
  expect(after.x).toBeGreaterThan(start.x + 10);
  expect(after.direction).toBe('e');
  // Stops within a frame or two of key release.
  await page.waitForFunction(
    () =>
      (
        window as unknown as { __pokentara: { getPlayer(): { moving: boolean } } }
      ).__pokentara.getPlayer().moving === false,
    undefined,
    { timeout: 2000 },
  );
});

test('all eight facings resolve while moving and persist when standing still', async ({ page }) => {
  await waitForReady(page);
  // Joystick injection via the debug hook starts and stops both axes
  // atomically — staggered keyboard key-ups would legitimately pass through
  // the cardinal direction for a frame on diagonals.
  const setInput = (x: number, y: number) =>
    page.evaluate(
      ([jx, jy]) =>
        (
          window as unknown as {
            __pokentara: { setMovementInput(partial: { joyX: number; joyY: number }): void };
          }
        ).__pokentara.setMovementInput({ joyX: jx!, joyY: jy! }),
      [x, y],
    );
  // Rotation order matches the character-creator preview cycle.
  const vectors: ReadonlyArray<[number, number, string]> = [
    [0, -1, 'n'],
    [0.7, -0.7, 'ne'],
    [1, 0, 'e'],
    [0.7, 0.7, 'se'],
    [0, 1, 's'],
    [-0.7, 0.7, 'sw'],
    [-1, 0, 'w'],
    [-0.7, -0.7, 'nw'],
  ];
  for (const [x, y, direction] of vectors) {
    await setInput(x, y);
    await page.waitForTimeout(250);
    const moving = await getPlayer(page);
    expect(moving.direction, `moving ${direction}`).toBe(direction);
    await setInput(0, 0);
    await page.waitForTimeout(200);
    // Standing still preserves the last movement direction.
    const idle = await getPlayer(page);
    expect(idle.moving).toBe(false);
    expect(idle.direction, `idle after ${direction}`).toBe(direction);
  }
});

test('diagonal movement is normalized (never faster than straight)', async ({ page }) => {
  await waitForReady(page);

  // Warm-up run so JIT/first-frame jitter doesn't skew the baseline.
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(150);

  const straightStart = await getPlayer(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyD');
  const straightEnd = await getPlayer(page);
  const straightDist = Math.abs(straightEnd.x - straightStart.x);

  const diagStart = await getPlayer(page);
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  const midDiag = await getPlayer(page);
  expect(midDiag.direction).toBe('nw');
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyW');
  const diagEnd = await getPlayer(page);
  const diagDist = Math.hypot(diagEnd.x - diagStart.x, diagEnd.y - diagStart.y);

  // Allow generous timing tolerance; a non-normalized diagonal would be ~41% faster.
  expect(diagDist).toBeLessThan(straightDist * 1.25);
  expect(diagDist).toBeGreaterThan(straightDist * 0.65);
});

test('WASD walks by default; holding Shift runs at the faster speed', async ({ page }) => {
  await waitForReady(page);

  // Warm-up to settle first-frame jitter.
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(250);
  await page.keyboard.up('KeyS');
  await page.waitForTimeout(150);

  // Walk east for 900ms.
  const walkStart = await getPlayer(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(200);
  const midWalk = await getPlayer(page);
  expect(midWalk.running).toBe(false);
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyD');
  const walkEnd = await getPlayer(page);
  const walkDist = Math.abs(walkEnd.x - walkStart.x);
  await page.waitForTimeout(150);

  // Run west for 900ms.
  const runStart = await getPlayer(page);
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(200);
  const midRun = await getPlayer(page);
  expect(midRun.running).toBe(true);
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('Shift');
  const runEnd = await getPlayer(page);
  const runDist = Math.abs(runEnd.x - runStart.x);

  // Config ratio is 52/76 ≈ 0.68; allow generous timing tolerance.
  expect(walkDist).toBeGreaterThan(20);
  expect(runDist).toBeGreaterThan(walkDist * 1.15);
  expect(walkDist).toBeLessThan(runDist * 0.85);
});

test('pressing and releasing Shift mid-movement switches modes immediately', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(200);
  expect((await getPlayer(page)).running).toBe(false);

  await page.keyboard.down('Shift');
  await page.waitForTimeout(150);
  expect((await getPlayer(page)).running).toBe(true);

  await page.keyboard.up('Shift');
  await page.waitForTimeout(150);
  const afterRelease = await getPlayer(page);
  expect(afterRelease.running).toBe(false);
  expect(afterRelease.moving).toBe(true);
  await page.keyboard.up('KeyD');
});

test('Shift alone does not move the player', async ({ page }) => {
  await waitForReady(page);
  const before = await getPlayer(page);
  await page.keyboard.down('Shift');
  await page.waitForTimeout(400);
  await page.keyboard.up('Shift');
  const after = await getPlayer(page);
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
  expect(after.moving).toBe(false);
});

test('running into the fountain collider never tunnels through it', async ({ page }) => {
  await waitForReady(page);
  await page.evaluate(() =>
    (
      window as unknown as { __pokentara: { setPlayerPosition(x: number, y: number): void } }
    ).__pokentara.setPlayerPosition(392, 380),
  );
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  const after = await getPlayer(page);
  // Fountain collider spans y 322–346: body must rest below it, never above/inside.
  expect(after.y).toBeGreaterThanOrEqual(346 + 6 - 1);
});

test('movement and run state stop on window blur', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(200);
  expect((await getPlayer(page)).running).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(150);
  const stopped = await getPlayer(page);
  await page.waitForTimeout(350);
  const later = await getPlayer(page);
  expect(later.x).toBe(stopped.x);
  expect(later.y).toBe(stopped.y);
  expect(later.running).toBe(false);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('Shift');
});

test('movement keys are ignored while typing in a text field', async ({ page }) => {
  await waitForReady(page);
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'qa-typing-probe';
    input.style.position = 'fixed';
    input.style.top = '8px';
    input.style.left = '50%';
    input.style.zIndex = '999';
    document.body.appendChild(input);
    input.focus();
  });
  const before = await getPlayer(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(400);
  await page.keyboard.up('KeyD');
  const after = await getPlayer(page);
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
  await page.evaluate(() => document.getElementById('qa-typing-probe')?.remove());
});

test('local movement is blocked while the Game Menu is open, restored on close', async ({
  page,
}) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  const before = await getPlayer(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(350);
  await page.keyboard.up('KeyD');
  const after = await getPlayer(page);
  expect(after.x).toBe(before.x);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
  // Closing the menu restores local movement.
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyD');
  const resumed = await getPlayer(page);
  expect(resumed.x).toBeGreaterThan(after.x);
});

test('collision stops the player at the fountain', async ({ page }) => {
  await waitForReady(page);
  // Just south of the fountain basin (collider bottom edge at y=346).
  await page.evaluate(() =>
    (
      window as unknown as { __pokentara: { setPlayerPosition(x: number, y: number): void } }
    ).__pokentara.setPlayerPosition(392, 366),
  );
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyW');
  const after = await getPlayer(page);
  // Body top is y-6; it must rest at or below the collider edge, never inside.
  expect(after.y).toBeGreaterThanOrEqual(346 + 6 - 1);
  expect(after.y).toBeLessThan(366);
});
