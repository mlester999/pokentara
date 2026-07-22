/**
 * Character-creator directional preview: the live canvas must render a
 * distinct, coherent full-body pose for each of the eight facings, rotate in
 * the stable order (N → NE → E → SE → S → SW → W → NW), keep its layout
 * steady while turning, and preserve the selected direction across
 * appearance changes. Runs against the real API server with the fake
 * gateway, exactly like account.spec.ts.
 */
import { expect, test, type Page } from '@playwright/test';

/** Forward (⟳) rotation from the initial south facing. */
const FORWARD_FROM_SOUTH = ['sw', 'w', 'nw', 'n', 'ne', 'e', 'se', 's'] as const;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollWidth > el.clientWidth + 1;
  });
  expect(overflow).toBe(false);
}

/** Connect the fake wallet persona and sign the server challenge. */
async function walletSignIn(page: Page, persona: 'onboarded' | 'fresh' | 'third') {
  await page.goto(`/auth/connect?wallet=${persona}`);
  await page.getByTestId('connect-wallet').click();
  await expect(page.getByTestId('connected-address')).toBeVisible();
  await page.getByTestId('sign-to-enter').click();
}

/** Open the onboarding character creator with the fresh persona. */
async function openCreator(page: Page) {
  await walletSignIn(page, 'fresh');
  await page.waitForURL(/onboarding/);
  await expect(page.getByTestId('character-preview')).toBeVisible();
}

function previewFacing(page: Page) {
  return page.getByTestId('character-preview').getAttribute('data-facing');
}

function previewSnapshot(page: Page) {
  return page
    .locator('[data-testid="character-preview-canvas"]')
    .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
}

test.beforeEach(async ({ context }) => {
  await context.clearCookies();
});

const VIEWPORTS = [
  { name: 'desktop 1920×1080', width: 1920, height: 1080 },
  { name: 'mobile portrait 390×844', width: 390, height: 844 },
  { name: 'mobile landscape 932×430', width: 932, height: 430 },
] as const;

test.describe('directional preview rotation', () => {
  for (const viewport of VIEWPORTS) {
    test(`renders eight distinct full-body facings at ${viewport.name}`, async ({
      page,
      context,
    }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openCreator(page);

      expect(await previewFacing(page)).toBe('s');
      const canvas = page.getByTestId('character-preview-canvas');
      // Canvas geometry relative to its preview frame: catches real layout
      // jumps while staying immune to the sticky preview column following
      // the scrolling Playwright performs to reach the turn buttons.
      const frameBox = () =>
        canvas.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const frame = el.closest('[data-testid="character-preview"]')!.getBoundingClientRect();
          return {
            x: rect.x - frame.x,
            y: rect.y - frame.y,
            width: rect.width,
            height: rect.height,
          };
        });
      const initialBox = await frameBox();
      expect(initialBox.width).toBeGreaterThan(0);

      const snapshots = new Map<string, string>();
      snapshots.set('s', await previewSnapshot(page));

      const forward = page.getByRole('button', { name: 'Turn character right' });
      for (const expected of FORWARD_FROM_SOUTH) {
        await forward.click();
        // The label always matches the rendered pose.
        await expect(page.getByTestId('character-preview')).toHaveAttribute(
          'data-facing',
          expected,
        );
        snapshots.set(expected, await previewSnapshot(page));
        // Rotating never moves or resizes the preview (no layout jump).
        expect(await frameBox()).toEqual(initialBox);
      }

      // Every one of the eight facings paints a distinct full-body pose.
      expect(snapshots.size).toBe(8);
      expect(new Set(snapshots.values()).size).toBe(8);

      await expectNoHorizontalOverflow(page);
      expect(errors).toEqual([]);
      await context.clearCookies();
    });
  }

  test('the reverse control uses the opposite rotation order', async ({ page, context }) => {
    await openCreator(page);
    const reverse = page.getByRole('button', { name: 'Turn character left' });
    for (const expected of ['se', 'e', 'ne', 'n', 'nw', 'w', 'sw', 's'] as const) {
      await reverse.click();
      await expect(page.getByTestId('character-preview')).toHaveAttribute('data-facing', expected);
    }
    await context.clearCookies();
  });

  test('appearance changes preserve the selected direction', async ({ page, context }) => {
    await openCreator(page);

    // Turn to east (reverse control: s → se → e).
    const reverse = page.getByRole('button', { name: 'Turn character left' });
    await reverse.click();
    await reverse.click();
    await expect(page.getByTestId('character-preview')).toHaveAttribute('data-facing', 'e');
    const eastBefore = await previewSnapshot(page);

    // Every kind of appearance change keeps the east facing.
    for (const option of ['appearance-outfit-rust', 'appearance-long', 'appearance-sturdy']) {
      await page.getByTestId(option).click();
      await expect(page.getByTestId('character-preview')).toHaveAttribute('data-facing', 'e');
    }
    // ...and the east pose actually re-rendered with the new appearance.
    expect(await previewSnapshot(page)).not.toBe(eastBefore);
    await context.clearCookies();
  });
});
