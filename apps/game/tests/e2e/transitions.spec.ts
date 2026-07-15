import { expect, test } from '@playwright/test';
import { face, getPlayer, getWorldState, teleport, waitForMap, waitForReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

/** Stand just south of the lodge door, facing it (prompt requires facing). */
async function approachLodgeDoor(page: Parameters<typeof teleport>[0]) {
  await teleport(page, 384, 200);
  await face(page, 'KeyW');
}

async function enterLodge(page: Parameters<typeof teleport>[0]) {
  await approachLodgeDoor(page);
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-lodge');
}

test('approaching the lodge door shows E · Enter; walking away hides it', async ({ page }) => {
  await waitForReady(page);
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);

  await approachLodgeDoor(page);
  await expect(page.getByTestId('interaction-prompt')).toBeVisible();
  await expect(page.getByTestId('interaction-prompt')).toContainText('Enter');

  await teleport(page, 384, 320);
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);
});

test('E enters the lodge: fade veil, correct spawn, area name update', async ({ page }) => {
  await waitForReady(page);
  await approachLodgeDoor(page);

  await page.keyboard.press('KeyE');
  // The veil covers the screen while the transition runs.
  await expect(page.getByTestId('transition-veil')).not.toHaveAttribute('data-phase', 'idle');

  await waitForMap(page, 'dawnroot-lodge');
  await expect(page.getByTestId('area-badge')).toHaveText('Dawnroot Lodge');
  await expect(page.getByTestId('transition-veil')).toHaveAttribute('data-phase', 'idle');

  const world = await getWorldState(page);
  expect(world.previousMapId).toBe('dawnroot-crossing');

  // Spawned just inside the door, facing into the room.
  const player = await getPlayer(page);
  expect(Math.abs(player.x - 120)).toBeLessThanOrEqual(2);
  expect(Math.abs(player.y - 150)).toBeLessThanOrEqual(2);
  expect(player.direction).toBe('n');
});

test('held/repeated E triggers exactly one transition and movement stays locked', async ({
  page,
}) => {
  await waitForReady(page);
  await approachLodgeDoor(page);

  await page.keyboard.press('KeyE');
  // Spam E and hold a movement key mid-transition: all of it must be inert.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(40);
  }
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(150);
  const during = await getPlayer(page);
  await page.waitForTimeout(150);
  const later = await getPlayer(page);
  await page.keyboard.up('KeyD');
  expect(later.x).toBe(during.x);
  expect(later.y).toBe(during.y);

  await waitForMap(page, 'dawnroot-lodge');
  // Still exactly one transition deep: we are in the lodge at its entry
  // spawn, not bounced back outside by a duplicate exit.
  await page.waitForTimeout(500);
  const world = await getWorldState(page);
  expect(world.mapId).toBe('dawnroot-lodge');
});

test('interior: collision, NPC dialogue and bed inspection all work', async ({ page }) => {
  await waitForReady(page);
  await enterLodge(page);

  // Collision: walking left from the spawn must stop at the west wall.
  await teleport(page, 40, 120);
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyA');
  const blocked = await getPlayer(page);
  expect(blocked.x).toBeGreaterThanOrEqual(16 + 5 - 1); // wall edge + half body

  // Keeper Maren.
  await teleport(page, 100, 134);
  await expect(page.getByTestId('interaction-prompt')).toContainText('Talk');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await expect(page.getByTestId('dialogue-panel')).toContainText('Keeper Maren');
  await expect(page.getByTestId('dialogue-text')).toContainText('Dawnroot Lodge');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dialogue-panel')).toHaveCount(0);

  // The bed inspection.
  await teleport(page, 44, 84);
  await face(page, 'KeyW');
  await expect(page.getByTestId('interaction-prompt')).toContainText('Inspect');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await expect(page.getByTestId('dialogue-text')).toContainText('Pathfinders');
  await page.keyboard.press('Escape');
});

test('exit returns outside the lodge facing away, with no instant re-entry', async ({ page }) => {
  await waitForReady(page);
  await enterLodge(page);

  // Let the deliberate post-arrival re-entry guard lapse (a real player
  // takes far longer than 400 ms to turn around and leave).
  await page.waitForTimeout(500);

  // Face the doorway mat south of the spawn and leave.
  await face(page, 'KeyS');
  await expect(page.getByTestId('interaction-prompt')).toContainText('Exit');
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-crossing');
  await expect(page.getByTestId('area-badge')).toHaveText('Dawnroot Crossing');

  const player = await getPlayer(page);
  expect(Math.abs(player.x - 384)).toBeLessThanOrEqual(2);
  expect(Math.abs(player.y - 196)).toBeLessThanOrEqual(2);
  expect(player.direction).toBe('s');

  // Facing away from the door: no Enter prompt, and no re-entry happens.
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(700);
  expect((await getWorldState(page)).mapId).toBe('dawnroot-crossing');
});

test('menu cannot open during a transition; door interaction needs no menu conflict', async ({
  page,
}) => {
  await waitForReady(page);
  await approachLodgeDoor(page);
  await page.keyboard.press('KeyE');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
  await waitForMap(page, 'dawnroot-lodge');
  // After the transition settles, the menu opens normally again.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  await page.keyboard.press('Escape');
});
