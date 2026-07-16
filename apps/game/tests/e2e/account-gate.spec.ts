/**
 * Phase 2 authenticated game entry. These tests run against the gated dev
 * server (port 4174, VITE_API_URL configured) and mock the API's
 * /auth/session responses per test — the gate's behavior is what's under
 * test, and it must treat the API as the single authority.
 */
import { expect, test, type Page } from '@playwright/test';

const GATED = 'http://localhost:4174';
const API = 'http://localhost:4177';
const WEB = 'http://localhost:3106';

test.use({ baseURL: GATED });

const CORS_HEADERS = {
  'access-control-allow-origin': GATED,
  'access-control-allow-credentials': 'true',
};

function mockSession(page: Page, status: number, body: unknown) {
  return page.route(`${API}/auth/session`, (route) =>
    route.fulfill({
      status,
      headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function stubWeb(page: Page) {
  return page.route(`${WEB}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<main data-testid="web-stub">Pokentara web stub</main>',
    }),
  );
}

const APPEARANCE_A = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
};

const APPEARANCE_B = {
  version: 1,
  bodyVariant: 'sturdy',
  skinTone: 'tone-ebony',
  hairStyle: 'long',
  hairColor: 'hair-slate',
  outfitPalette: 'outfit-rust',
  accentColor: 'accent-sky',
};

test('unauthenticated visitors are redirected to connect-and-sign with a safe return target', async ({
  page,
}) => {
  await mockSession(page, 200, { authenticated: false });
  await stubWeb(page);
  await page.goto('/');
  await page.waitForURL(`${WEB}/auth/connect**`);
  const url = new URL(page.url());
  expect(url.pathname).toBe('/auth/connect');
  expect(url.searchParams.get('return')).toBe(`${GATED}/`);
});

test('authenticated accounts without a character are routed to onboarding', async ({ page }) => {
  await mockSession(page, 200, {
    authenticated: true,
    onboardingComplete: false,
  });
  await stubWeb(page);
  await page.goto('/');
  await page.waitForURL(`${WEB}/onboarding**`);
});

test('an expired session shows the session-expired state without touching local settings', async ({
  page,
}) => {
  // Seed a persisted audio setting first (local mode uses localStorage).
  await mockSession(page, 200, { authenticated: false, expired: true });
  await page.addInitScript(() => {
    window.localStorage.setItem('pokentara.settings.v1', JSON.stringify({ musicVolume: 0.42 }));
  });
  await page.goto('/');
  await expect(page.getByTestId('gate-expired')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in again' })).toBeVisible();
  // The expired state must not erase persisted local settings.
  const kept = await page.evaluate(() => window.localStorage.getItem('pokentara.settings.v1'));
  expect(kept).toContain('0.42');
});

test('a network failure shows an error state and NEVER falls back to local play', async ({
  page,
}) => {
  await page.route(`${API}/auth/session`, (route) => route.abort('connectionrefused'));
  await page.goto('/');
  await expect(page.getByTestId('gate-error')).toBeVisible();
  await expect(page.getByTestId('game-host')).toHaveCount(0);
  await expect(page.getByTestId('player-card')).toHaveCount(0);
});

test('auth-not-configured (503) fails CLOSED in hosted mode — no Wanderer fallback', async ({
  page,
}) => {
  // A hosted API that lost its authentication configuration must read as an
  // outage. Entering local mode here would let a production outage bypass
  // authentication entirely.
  await mockSession(page, 503, { error: 'auth-not-configured' });
  await page.goto('/');
  await expect(page.getByTestId('gate-error')).toBeVisible();
  await expect(page.getByTestId('game-host')).toHaveCount(0);
  await expect(page.getByTestId('player-card')).toHaveCount(0);
});

test('retry succeeds after a temporary API outage without a page reload', async ({ page }) => {
  let failures = 1;
  await page.route(`${API}/auth/session`, (route) => {
    if (failures > 0) {
      failures -= 1;
      return route.abort('connectionrefused');
    }
    return route.fulfill({
      status: 200,
      headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
      body: JSON.stringify({
        authenticated: true,
        onboardingComplete: true,
        username: 'Marky',
        appearance: APPEARANCE_A,
      }),
    });
  });
  await page.goto('/');
  await expect(page.getByTestId('gate-error')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.waitForFunction(
    () =>
      (window as unknown as { __pokentara?: { isReady(): boolean } }).__pokentara?.isReady() ===
      true,
    undefined,
    { timeout: 20_000 },
  );
  await expect(page.getByTestId('player-card')).toContainText('Marky');
  await expect(page.getByTestId('session-indicator')).toContainText('Signed in');
});

test('a fully onboarded session enters with the real username and saved appearance', async ({
  page,
}) => {
  await mockSession(page, 200, {
    authenticated: true,
    onboardingComplete: true,
    username: 'Marky',
    appearance: APPEARANCE_A,
  });
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as unknown as { __pokentara?: { isReady(): boolean } }).__pokentara?.isReady() ===
      true,
    undefined,
    { timeout: 20_000 },
  );
  // The temporary Wanderer identity is replaced by the real account.
  await expect(page.getByTestId('player-card')).toContainText('Marky');
  await expect(page.getByTestId('player-card')).not.toContainText('Wanderer');
  await expect(page.getByTestId('session-indicator')).toContainText('Signed in');
  const portraitA = await page.locator('.player-card__portrait').getAttribute('src');
  expect(portraitA).toMatch(/^data:image\/png/);

  // A different saved appearance must visibly change the rendered identity.
  await page.unroute(`${API}/auth/session`);
  await mockSession(page, 200, {
    authenticated: true,
    onboardingComplete: true,
    username: 'Rustwalker',
    appearance: APPEARANCE_B,
  });
  await page.reload();
  await page.waitForFunction(
    () =>
      (window as unknown as { __pokentara?: { isReady(): boolean } }).__pokentara?.isReady() ===
      true,
    undefined,
    { timeout: 20_000 },
  );
  await expect(page.getByTestId('player-card')).toContainText('Rustwalker');
  const portraitB = await page.locator('.player-card__portrait').getAttribute('src');
  expect(portraitB).toMatch(/^data:image\/png/);
  expect(portraitB).not.toBe(portraitA);
});
