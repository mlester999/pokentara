import { expect, test } from '@playwright/test';
import { teleport, waitForReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

test('NPC talk: prompt in range, E opens dialogue, E advances, closes at end', async ({ page }) => {
  await waitForReady(page);

  // Out of range at spawn: no prompt.
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);

  // Walk-in range of Warden Sefa.
  await teleport(page, 368, 380);
  await expect(page.getByTestId('interaction-prompt')).toBeVisible();
  await expect(page.getByTestId('interaction-prompt')).toContainText('Talk');

  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await expect(page.getByTestId('dialogue-panel')).toContainText('Warden Sefa');
  await expect(page.getByTestId('dialogue-text')).toContainText('Dawnroot Crossing');

  // Advance through all three lines with E, then it closes.
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-text')).toContainText('lodge');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-text')).toContainText('quiet promises');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toHaveCount(0);
});

test('notice board: Inspect prompt and content, Escape closes', async ({ page }) => {
  await waitForReady(page);
  await teleport(page, 452, 372);
  await expect(page.getByTestId('interaction-prompt')).toContainText('Inspect');

  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await expect(page.getByTestId('dialogue-panel')).toContainText('Dawnroot Notice Board');
  await expect(page.getByTestId('dialogue-text')).toContainText('CROSSING NOTICE');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dialogue-panel')).toHaveCount(0);
});

test('prompt disappears when walking out of range', async ({ page }) => {
  await waitForReady(page);
  await teleport(page, 368, 380);
  await expect(page.getByTestId('interaction-prompt')).toBeVisible();
  await teleport(page, 560, 470);
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);
});

test('dialogue can be continued by clicking the button', async ({ page }) => {
  await waitForReady(page);
  await teleport(page, 452, 372);
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await page.getByTestId('dialogue-continue').click();
  await expect(page.getByTestId('dialogue-text')).toContainText('Dawnroot Lodge');
  await page.getByTestId('dialogue-continue').click();
  await expect(page.getByTestId('dialogue-panel')).toHaveCount(0);
});
