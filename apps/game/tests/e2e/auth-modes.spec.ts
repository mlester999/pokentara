/**
 * Explicit authentication-mode behavior at the game boundary:
 *
 *  - 4175 runs with VITE_POKENTARA_AUTH_MODE=fake — entry works against the
 *    (mocked) API and the HUD clearly labels the session as test mode.
 *  - 4176 runs with an invalid mode value — the gate fails closed with the
 *    misconfigured state: no Wanderer, no gameplay, no API call needed.
 *
 * The default-disabled mode (4173, no auth env) is covered by the Phase 1
 * suites plus the label assertion in foundation.spec.ts.
 */
import { expect, test, type Page } from '@playwright/test';

const FAKE_MODE = 'http://localhost:4175';
const BAD_MODE = 'http://localhost:4176';
const API = 'http://localhost:4177';

const CORS_HEADERS = {
  'access-control-allow-origin': FAKE_MODE,
  'access-control-allow-credentials': 'true',
};

const APPEARANCE = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
};

function mockOnboardedSession(page: Page) {
  return page.route(`${API}/auth/session`, (route) =>
    route.fulfill({
      status: 200,
      headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
      body: JSON.stringify({
        authenticated: true,
        onboardingComplete: true,
        username: 'Marky',
        appearance: APPEARANCE,
      }),
    }),
  );
}

test('fake mode enters with a clear test-mode label in the HUD', async ({ page }) => {
  await mockOnboardedSession(page);
  await page.goto(FAKE_MODE);
  await page.waitForFunction(
    () =>
      (window as unknown as { __pokentara?: { isReady(): boolean } }).__pokentara?.isReady() ===
      true,
    undefined,
    { timeout: 20_000 },
  );
  await expect(page.getByTestId('player-card')).toContainText('Marky');
  await expect(page.getByTestId('session-indicator')).toContainText('Test mode');
  await expect(page.getByTestId('session-indicator')).not.toContainText('Signed in');
});

test('an invalid auth mode fails closed: misconfigured state, no Wanderer, no API call', async ({
  page,
}) => {
  let sessionRequests = 0;
  await page.route(`${API}/auth/session`, (route) => {
    sessionRequests += 1;
    return route.abort();
  });
  await page.goto(BAD_MODE);
  await expect(page.getByTestId('gate-misconfigured')).toBeVisible();
  await expect(page.getByTestId('game-host')).toHaveCount(0);
  await expect(page.getByTestId('player-card')).toHaveCount(0);
  expect(sessionRequests).toBe(0);
});
