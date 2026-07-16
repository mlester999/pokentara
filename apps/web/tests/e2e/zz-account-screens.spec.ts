/**
 * Visual verification captures for the wallet-era account interfaces at the
 * required review viewports. Runs last (zz-) so earlier functional tests
 * are unaffected. Screenshots land in the gitignored test-results dir.
 */
import { test, type Page } from '@playwright/test';

const OUT = process.env.POKENTARA_SCREENS_DIR ?? 'test-results/screens';

async function shot(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

test('capture account interface screenshots', async ({ page, context }) => {
  test.setTimeout(120_000);

  await page.goto('/auth/connect');
  await page.getByTestId('connect-wallet').waitFor();
  await shot(page, 'account-01-connect-1440x900', 1440, 900);
  await shot(page, 'account-02-connect-390x844', 390, 844);

  // Connected (not yet signed) state.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('connect-wallet').click();
  await page.getByTestId('sign-to-enter').waitFor();
  await shot(page, 'account-03-connect-signed-state-1440x900', 1440, 900);

  // Onboarding as the fresh persona.
  await page.goto('/auth/connect?wallet=fresh');
  await page.getByTestId('connect-wallet').click();
  await page.getByTestId('sign-to-enter').click();
  await page.waitForURL(/onboarding/);
  await page.getByTestId('character-preview-canvas').waitFor();
  await shot(page, 'account-04-onboarding-1920x1080', 1920, 1080);
  await shot(page, 'account-05-onboarding-820x1180', 820, 1180);
  await shot(page, 'account-06-onboarding-390x844', 390, 844);
  await shot(page, 'account-07-onboarding-932x430', 932, 430);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('appearance-sturdy').click();
  await page.getByTestId('appearance-long').click();
  await page.getByTestId('appearance-outfit-rust').click();
  await page.getByTestId('appearance-tone-umber').click();
  await page.getByTestId('appearance-hair-slate').click();
  await shot(page, 'account-08-onboarding-customized-1440x900', 1440, 900);
  await context.clearCookies();

  // Settings as the onboarded persona.
  await page.goto('/auth/connect?wallet=onboarded&return=%2Faccount');
  await page.getByTestId('connect-wallet').click();
  await page.getByTestId('sign-to-enter').click();
  await page.waitForURL(/\/account$/);
  await page.getByTestId('profile-username').waitFor();
  await shot(page, 'account-09-profile-1440x900', 1440, 900);

  await page.goto('/account/wallet');
  await page.getByTestId('wallet-address').waitFor();
  await shot(page, 'account-10-wallet-1440x900', 1440, 900);
  await shot(page, 'account-11-wallet-390x844', 390, 844);

  await page.goto('/account/referral');
  await page.getByTestId('referral-code').waitFor();
  await shot(page, 'account-12-referral-1440x900', 1440, 900);
  await context.clearCookies();
});
