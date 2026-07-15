import { test } from '@playwright/test';
import { face, teleport, waitForMap, waitForReady } from './helpers';

// Screenshots land in the gitignored test-results dir unless overridden.
const OUT = process.env.POKENTARA_SCREENS_DIR ?? 'test-results/screens';

test.use({ viewport: { width: 1280, height: 800 } });

test('capture visual verification screenshots', async ({ page }) => {
  await waitForReady(page);

  // 1. Door prompt outside the lodge.
  await teleport(page, 384, 200);
  await face(page, 'KeyW');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/1-door-prompt.png` });

  // 2. Inside Dawnroot Lodge.
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-lodge');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/2-lodge-interior.png` });

  // 3. Near the keeper with dialogue open.
  await teleport(page, 100, 134);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/3-keeper-dialogue.png` });
  await page.keyboard.press('Escape');

  // 4. Game Menu over the interior.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/4-game-menu.png` });

  // 5. Settings with audio sliders.
  await page.getByTestId('menu-settings').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/5-settings-audio.png` });
});
