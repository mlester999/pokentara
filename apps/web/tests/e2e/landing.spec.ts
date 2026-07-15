import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollWidth > el.clientWidth + 1;
  });
  expect(overflow).toBe(false);
}

const DESKTOP_VIEWPORTS = [
  { name: 'desktop 1920×1080', width: 1920, height: 1080 },
  { name: 'laptop 1440×900', width: 1440, height: 900 },
  { name: 'tablet 1024×768', width: 1024, height: 768 },
  { name: 'tablet portrait 820×1180', width: 820, height: 1180 },
] as const;

for (const viewport of DESKTOP_VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('hero fits the viewport with all primary content visible', async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto('/');

      await expect(page.getByTestId('hero')).toBeVisible();
      await expect(page.getByTestId('hero-scene')).toBeVisible();
      await expect(page.getByTestId('play-now')).toBeVisible();
      await expect(page.getByTestId('hero-stage')).toBeVisible();
      await expect(page.getByTestId('kens-mint')).toBeVisible();

      // Full-viewport hero with no page scrolling at desktop sizes.
      await expectNoHorizontalOverflow(page);
      const vertical = await page.evaluate(() => {
        const el = document.scrollingElement ?? document.documentElement;
        return el.scrollHeight > el.clientHeight + 1;
      });
      expect(vertical).toBe(false);

      // Everything the hero promises must be real: no spectate (disabled),
      // no player-stats row (disabled), no wallet button (no project id).
      await expect(page.getByTestId('spectate')).toHaveCount(0);
      await expect(page.getByTestId('player-stats')).toHaveCount(0);
      await expect(page.getByTestId('wallet-connect')).toHaveCount(0);

      // The old feature-card homepage must be gone.
      await expect(page.getByText('What exists today')).toHaveCount(0);
      await expect(page.getByText('Planned — not yet available')).toHaveCount(0);

      expect(errors).toEqual([]);
    });
  });
}

test.describe('navigation and routes (desktop)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Play Now links to the configured game URL', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('play-now')).toHaveAttribute('href', 'http://localhost:5173');
  });

  test('How to Play, Docs and Roadmap are real routes with real content', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'How to Play' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'How to Play' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Hold Shift' })).toBeVisible(); // Shift-to-run help

    await page.goto('/docs');
    await expect(page.getByRole('heading', { level: 1, name: 'Documentation' })).toBeVisible();

    await page.goto('/roadmap');
    await expect(page.getByRole('heading', { level: 1, name: 'Roadmap' })).toBeVisible();
    await expect(page.getByText('intentionally not shipped')).toBeVisible();
  });

  test('social links carry safe rel attributes', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('social-discord')).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.getByTestId('social-x')).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('KENS mint row shows a truncated address and copies the full one', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    const row = page.getByTestId('kens-mint');
    await expect(row).toContainText('So1111…111112');
    await page.getByTestId('kens-copy').click();
    await expect(page.getByTestId('kens-copy')).toContainText('Copied');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe('So11111111111111111111111111111111111111112');
  });
});

const MOBILE_VIEWPORTS = [
  // The nav collapses into the mobile menu below 900px; the 932px-wide
  // landscape layout intentionally keeps the full link row (it fits).
  { name: 'mobile portrait 390×844', width: 390, height: 844, collapsedNav: true },
  { name: 'mobile landscape 932×430', width: 932, height: 430, collapsedNav: false },
] as const;

for (const viewport of MOBILE_VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: true,
      isMobile: true,
    });

    test('layout is sound and navigation stays usable', async ({ page }) => {
      await page.goto('/');
      await expectNoHorizontalOverflow(page);

      // Primary action stays visible without scrolling.
      await expect(page.getByTestId('play-now')).toBeInViewport();

      // KENS row stays inside the viewport.
      const mint = await page.getByTestId('kens-mint').boundingBox();
      expect(mint!.x).toBeGreaterThanOrEqual(0);
      expect(mint!.x + mint!.width).toBeLessThanOrEqual(viewport.width);

      if (!viewport.collapsedNav) {
        // Wide landscape: the full link row remains directly usable.
        await expect(page.getByRole('link', { name: 'Docs' })).toBeVisible();
        await expect(page.getByTestId('menu-button')).toBeHidden();
        return;
      }

      // Collapsed layout: the link row hides and the menu button takes over.
      await expect(page.getByRole('link', { name: 'Docs' })).toHaveCount(0);
      const menuButton = page.getByTestId('menu-button');
      await expect(menuButton).toBeVisible();

      await menuButton.click();
      const menu = page.getByTestId('mobile-menu');
      await expect(menu).toBeVisible();
      const menuBox = await menu.boundingBox();
      expect(menuBox!.x).toBeGreaterThanOrEqual(0);
      expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(viewport.width);

      // Escape closes without navigating.
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);

      // Navigating from the menu closes it and lands on the real route.
      await menuButton.click();
      await page.getByTestId('mobile-menu').getByRole('link', { name: 'Roadmap' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Roadmap' })).toBeVisible();
    });
  });
}
