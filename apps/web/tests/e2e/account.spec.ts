/**
 * Phase 2 wallet-authentication flows against the real API server (fake
 * gateway): real cross-origin fetches, CSRF headers, HttpOnly session
 * cookies and REAL ed25519 signatures — the fake mode substitutes only the
 * wallet extension (deterministic dev fixtures) and the database.
 *
 * Fake wallet personas (see services/api/src/testing/fake-wallets.ts):
 *  - onboarded → username Marky, referral code Q29SZ4S
 *  - fresh     → account exists, no character
 *  - third     → first login creates the account
 */
import { expect, test, type Page } from '@playwright/test';

const API = 'http://localhost:4103';
const GAME_STUB = 'http://localhost:5173';

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollWidth > el.clientWidth + 1;
  });
  expect(overflow).toBe(false);
}

/** Connect the fake wallet persona and sign the server challenge. */
async function walletSignIn(
  page: Page,
  persona: 'onboarded' | 'fresh' | 'third',
  returnPath?: string,
) {
  const params = new URLSearchParams({ wallet: persona });
  if (returnPath) params.set('return', returnPath);
  await page.goto(`/auth/connect?${params.toString()}`);
  await page.getByTestId('connect-wallet').click();
  await expect(page.getByTestId('connected-address')).toBeVisible();
  await page.getByTestId('sign-to-enter').click();
}

test.beforeEach(async ({ context }) => {
  // Sessions live on the API origin; start every test signed out even when
  // a previous test failed before its own cleanup.
  await context.clearCookies();
});

function uniqueSuffix() {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}

test.describe('connect and sign', () => {
  test('the connect page states the no-transaction guarantee and never asks for keys', async ({
    page,
  }) => {
    await page.goto('/auth/connect');
    await expect(page.getByTestId('connect-wallet')).toBeVisible();
    await expect(page.getByText('never creates a blockchain transaction')).toBeVisible();
    await expect(page.getByText('never asks for your seed phrase')).toBeVisible();
    // No email or password fields exist anywhere in the flow.
    await expect(page.locator('input[type=email]')).toHaveCount(0);
    await expect(page.locator('input[type=password]')).toHaveCount(0);
  });

  test('an onboarded wallet signs in and continues to the game', async ({ page, context }) => {
    await page.route(`${GAME_STUB}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>game stub</h1>' }),
    );
    await walletSignIn(page, 'onboarded');
    await page.waitForURL(`${GAME_STUB}/**`);
    await context.clearCookies();
  });

  test('a failed verification shows a clear error and no session', async ({ page, context }) => {
    await page.route(`${API}/auth/verify`, (route) =>
      route.fulfill({
        status: 401,
        headers: {
          'access-control-allow-origin': 'http://localhost:3105',
          'access-control-allow-credentials': 'true',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ error: 'signature-invalid' }),
      }),
    );
    await walletSignIn(page, 'third');
    await expect(page.getByTestId('status-error')).toContainText('could not be verified');
    // Still signed out: the settings area bounces back to connect.
    await page.goto('/account');
    await page.waitForURL(/auth\/connect/);
    await context.clearCookies();
  });

  test('an unsafe return target is rejected after sign-in', async ({ page, context }) => {
    await page.route(`${GAME_STUB}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>game stub</h1>' }),
    );
    await walletSignIn(page, 'onboarded', 'https://evil.example/phish');
    await page.waitForURL(`${GAME_STUB}/**`);
    expect(page.url()).not.toContain('evil.example');
    await context.clearCookies();
  });
});

test.describe('onboarding journey', () => {
  test('first wallet login → onboarding → the character enters the world', async ({
    page,
    context,
  }) => {
    const username = `Trav${uniqueSuffix()}`.slice(0, 16);

    // 1. First login with the never-registered persona.
    await walletSignIn(page, 'third');
    await page.waitForURL(/onboarding/);
    await expect(page.getByTestId('character-preview')).toBeVisible();

    // 2. Username with live availability feedback.
    await page.getByLabel('Username').fill('Marky'); // taken by the seeded account
    await expect(page.getByText('already taken')).toBeVisible();
    await page.getByLabel('Username').fill(username);
    await expect(page.getByTestId('username-available')).toBeVisible();

    // 3. Every appearance change updates the live preview canvas.
    const snapshot = () =>
      page
        .locator('[data-testid="character-preview-canvas"]')
        .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
    const initial = await snapshot();
    await page.getByTestId('appearance-outfit-rust').click();
    const afterOutfit = await snapshot();
    expect(afterOutfit).not.toBe(initial);
    await page.getByTestId('appearance-long').click();
    const afterHair = await snapshot();
    expect(afterHair).not.toBe(afterOutfit);
    await page.getByTestId('appearance-sturdy').click();
    const afterBody = await snapshot();
    expect(afterBody).not.toBe(afterHair);

    // 4. Submit and land in the (stubbed) game — the default destination.
    await page.route(`${GAME_STUB}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>game stub</h1>' }),
    );
    await page.getByTestId('onboarding-submit').click();
    await page.waitForURL(`${GAME_STUB}/**`);

    // 5. The account is now fully onboarded: profile shows the identity.
    await page.goto('/account');
    await expect(page.getByTestId('profile-username')).toHaveText(username);
    await context.clearCookies();
  });

  test('onboarding requires a wallet session', async ({ page }) => {
    await page.goto('/onboarding');
    await page.waitForURL(/auth\/connect/);
  });
});

test.describe('settings', () => {
  test('protected settings redirect to connect and return after signing in', async ({
    page,
    context,
  }) => {
    await page.goto('/account/referral');
    await page.waitForURL(/auth\/connect\?return=%2Faccount%2Freferral/);
    await page.getByTestId('connect-wallet').click();
    await expect(page.getByTestId('connected-address')).toBeVisible();
    await page.getByTestId('sign-to-enter').click();
    await page.waitForURL(/account\/referral/);
    await expect(page.getByTestId('referral-code')).toHaveText('Q29SZ4S');
    await context.clearCookies();
  });

  test('wallet settings show the verified wallet, copy the address, and sign out', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await walletSignIn(page, 'onboarded', '/account/wallet');
    await page.waitForURL(/account\/wallet/);

    await expect(page.getByTestId('wallet-network')).toHaveText('devnet');
    await expect(page.getByTestId('wallet-verified')).toHaveText('Verified by signature');
    const truncated = await page.getByTestId('wallet-address').textContent();
    expect(truncated).toContain('…');

    await page.getByTestId('copy-wallet-address').click();
    await expect(page.getByTestId('copy-wallet-address')).toContainText('Copied');
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.length).toBeGreaterThanOrEqual(32); // the FULL address
    expect(clipboard).not.toContain('…');

    // No email/password surface exists in settings.
    await expect(page.getByText('email', { exact: false })).toHaveCount(0);
    await expect(page.locator('input[type=password]')).toHaveCount(0);

    await page.getByTestId('sign-out').click();
    await page.waitForURL(/auth\/connect/);
    await page.goto('/account');
    await page.waitForURL(/auth\/connect/);
    await context.clearCookies();
  });

  test('sign out everywhere revokes the session', async ({ page, context }) => {
    await walletSignIn(page, 'onboarded', '/account/wallet');
    await page.waitForURL(/account\/wallet/);
    await page.getByTestId('sign-out-all').click();
    await page.waitForURL(/auth\/connect/);
    await page.goto('/account/referral');
    await page.waitForURL(/auth\/connect/);
    await context.clearCookies();
  });

  test('profile and referral settings render the wallet-era controls', async ({
    page,
    context,
  }) => {
    await walletSignIn(page, 'onboarded', '/account');
    await page.waitForURL(/\/account$/);
    await expect(page.getByTestId('profile-username')).toHaveText('Marky');
    await expect(page.getByTestId('save-appearance')).toBeDisabled();

    await page.goto('/account/referral');
    await expect(page.getByTestId('referral-url')).toContainText('/?ref=Q29SZ4S');
    await expect(page.getByTestId('referral-count')).toHaveText('0');

    const codeField = page.getByLabel('New referral code');
    await codeField.fill('AB');
    await page.getByRole('button', { name: 'Claim custom code' }).click();
    await expect(page.getByText('Referral codes need at least 3 characters.')).toBeVisible();
    await codeField.fill('MARKY ONE');
    await page.getByRole('button', { name: 'Claim custom code' }).click();
    await expect(page.getByText('Referral codes may only use letters and numbers.')).toBeVisible();
    await context.clearCookies();
  });
});

test.describe('referral landing capture', () => {
  test('/?ref=CODE sets the HttpOnly first-touch cookie without touching the page', async ({
    page,
    context,
  }) => {
    await page.goto('/?ref=Q29SZ4S');
    await expect(page.getByTestId('hero')).toBeVisible();
    await expect(page.getByTestId('play-now')).toBeVisible();

    await expect
      .poll(async () => {
        const cookies = await context.cookies(API);
        return cookies.find((cookie) => cookie.name === 'pk_ref')?.httpOnly ?? null;
      })
      .toBe(true);

    const first = (await context.cookies(API)).find((cookie) => cookie.name === 'pk_ref');
    await page.goto('/?ref=OTHERCODE');
    await expect(page.getByTestId('hero')).toBeVisible();
    await page.waitForTimeout(400);
    const second = (await context.cookies(API)).find((cookie) => cookie.name === 'pk_ref');
    expect(second?.value).toBe(first?.value);
    await context.clearCookies();
  });

  test('an invalid code leaves the landing page fully functional', async ({ page, context }) => {
    await page.goto('/?ref=NOSUCHCODE1');
    await expect(page.getByTestId('hero')).toBeVisible();
    await expect(page.getByTestId('play-now')).toBeVisible();
    await page.waitForTimeout(400);
    const cookies = await context.cookies(API);
    expect(cookies.find((cookie) => cookie.name === 'pk_ref')).toBeUndefined();
  });
});

test.describe('responsive account screens', () => {
  const VIEWPORTS = [
    { name: 'mobile portrait 390×844', width: 390, height: 844 },
    { name: 'mobile landscape 932×430', width: 932, height: 430 },
  ] as const;

  for (const viewport of VIEWPORTS) {
    test(`connect and onboarding fit ${viewport.name} without overflow`, async ({
      page,
      context,
    }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      await page.goto('/auth/connect');
      await expect(page.getByTestId('connect-wallet')).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await walletSignIn(page, 'fresh');
      await page.waitForURL(/onboarding/);
      await expect(page.getByTestId('character-preview')).toBeVisible();
      await expect(page.getByTestId('onboarding-submit')).toBeVisible();
      await expectNoHorizontalOverflow(page);

      expect(errors).toEqual([]);
      await context.clearCookies();
    });
  }
});
