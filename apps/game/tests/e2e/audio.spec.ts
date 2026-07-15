import { expect, test } from '@playwright/test';
import { face, getAudioState, teleport, waitForMap, waitForReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

/** Deliver a real user gesture and wait for the audio context to unlock. */
async function unlockAudio(page: Parameters<typeof waitForReady>[0]) {
  await page.mouse.click(640, 400);
  await page.waitForFunction(
    () =>
      (
        window as unknown as { __pokentara: { getAudioState(): { unlocked: boolean } } }
      ).__pokentara.getAudioState().unlocked,
    undefined,
    { timeout: 5_000 },
  );
}

async function enterLodge(page: Parameters<typeof waitForReady>[0]) {
  await teleport(page, 384, 200);
  await face(page, 'KeyW');
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-lodge');
}

test('audio unlocks on a normal game gesture and starts the outdoor track once', async ({
  page,
}) => {
  await waitForReady(page);

  // Before any gesture: locked, silent, no errors — the intent is remembered.
  const before = await getAudioState(page);
  expect(before.unlocked).toBe(false);
  expect(before.activeTrackCount).toBe(0);
  expect(before.intendedTrackId).toBe('dawnroot-day');

  await unlockAudio(page);
  // Repeated clicks must not start duplicate copies.
  await page.mouse.click(640, 400);
  await page.mouse.click(640, 400);
  await page.waitForTimeout(300);

  const after = await getAudioState(page);
  expect(after.unlocked).toBe(true);
  expect(after.contextState).toBe('running');
  expect(after.currentTrackId).toBe('dawnroot-day');
  expect(after.activeTrackCount).toBe(1);
});

test('music changes between maps without duplicating', async ({ page }) => {
  await waitForReady(page);
  await unlockAudio(page);

  await enterLodge(page);
  await page.waitForFunction(
    () => {
      const state = (
        window as unknown as {
          __pokentara: { getAudioState(): { currentTrackId: string | null } };
        }
      ).__pokentara.getAudioState();
      return state.currentTrackId === 'dawnroot-lodge';
    },
    undefined,
    { timeout: 5_000 },
  );

  // After the crossfade settles only one track instance remains.
  await page.waitForTimeout(1100);
  const inside = await getAudioState(page);
  expect(inside.currentTrackId).toBe('dawnroot-lodge');
  expect(inside.activeTrackCount).toBe(1);

  // Leave again: back to the outdoor track, still exactly one instance.
  await face(page, 'KeyS');
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-crossing');
  await page.waitForTimeout(1100);
  const outside = await getAudioState(page);
  expect(outside.currentTrackId).toBe('dawnroot-day');
  expect(outside.activeTrackCount).toBe(1);
});

test('volume sliders apply immediately, support keyboard, and mutes preserve volume', async ({
  page,
}) => {
  await waitForReady(page);
  await unlockAudio(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-settings').click();

  // Slider drag → value display and real gain change (80 → 30 ⇒ 0.3).
  await page.getByTestId('setting-master-slider').fill('30');
  await expect(page.getByTestId('setting-master-value')).toHaveText('30');
  await page.waitForTimeout(250);
  expect((await getAudioState(page)).masterGain).toBeLessThan(0.35);

  // Keyboard on the focused slider.
  await page.getByTestId('setting-music-slider').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('setting-music-value')).toHaveText('56');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('setting-music-value')).toHaveText('55');

  // Muting music silences the category but keeps the saved volume at 55.
  await page.getByTestId('setting-music-mute').click();
  await expect(page.getByTestId('setting-music-mute')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('setting-music-value')).toHaveText('55');
  await page.waitForTimeout(250);
  expect((await getAudioState(page)).musicGain).toBeLessThan(0.02);

  // Unmuting restores the remembered volume.
  await page.getByTestId('setting-music-mute').click();
  await page.waitForTimeout(250);
  const restored = await getAudioState(page);
  expect(restored.musicGain).toBeGreaterThan(0.5);

  // Effects mute works independently.
  await page.getByTestId('setting-effects-mute').click();
  await page.waitForTimeout(250);
  expect((await getAudioState(page)).effectsGain).toBeLessThan(0.02);
  await page.getByTestId('setting-effects-mute').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
});

test('audio settings persist after a reload (mute state and volumes)', async ({ page }) => {
  await waitForReady(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('menu-settings').click();
  await page.getByTestId('setting-master-slider').fill('42');
  await page.getByTestId('setting-music-mute').click();

  await waitForReady(page); // full reload
  const raw = await page.evaluate(() => window.localStorage.getItem('pokentara.settings.v1'));
  expect(JSON.parse(raw ?? '{}')).toMatchObject({
    masterVolume: 42,
    musicMuted: true,
    musicVolume: 55,
  });

  await page.keyboard.press('Escape');
  await page.getByTestId('menu-settings').click();
  await expect(page.getByTestId('setting-master-value')).toHaveText('42');
  await expect(page.getByTestId('setting-music-mute')).toHaveAttribute('aria-checked', 'true');

  // Reset for other tests.
  await page.evaluate(() => window.localStorage.removeItem('pokentara.settings.v1'));
});
