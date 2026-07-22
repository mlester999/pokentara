/**
 * Phase 3 multiplayer — multi-client browser tests against REAL services.
 *
 * Every player in this suite is a genuine authenticated client: a real
 * fake-wallet sign-in against the fake API harness (port 4178, real ed25519
 * verification, real HttpOnly session cookies), a real realtime ticket, and
 * a real WebSocket session on the REAL game server (port 4180). There are
 * no mocked sockets and no fake static player sprites — when player B
 * renders player A, it is because the authoritative server broadcast it.
 *
 * Movement uses real inputs only (the server owns position, so the local
 * teleport debug hook cannot move a multiplayer avatar), which is itself a
 * regression assertion on server authority.
 *
 * The channel-capacity suite reroutes tickets to a second real game server
 * (port 4181) configured with CHANNEL_CAPACITY=2, so full-channel spillover
 * and manual switching are exercised with three real clients instead of a
 * fabricated channel list.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ed25519 } from '@noble/curves/ed25519.js';

const API = 'http://localhost:4178';
const GAME = 'http://localhost:4179';
const CAPACITY_SERVER_URL = 'ws://localhost:4181/realtime';

const CSRF_HEADERS = { origin: GAME, 'x-pokentara-csrf': '1' };

/** Matches packages/account-core parseAppearance (used to onboard "fresh"). */
const RANGER_APPEARANCE = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-umber',
  hairStyle: 'long',
  hairColor: 'hair-black',
  outfitPalette: 'outfit-moss',
  accentColor: 'accent-ash',
};

interface MultiplayerDebug {
  enabled: boolean;
  status: string;
  channelId: number;
  channels: Array<{ id: number; population: number; capacity: number }>;
  publicId: string;
  remoteCount: number;
  remotePlayers: Array<{
    publicId: string;
    username: string;
    x: number;
    y: number;
    facing: string;
    moving: boolean;
    running: boolean;
    nameVisible: boolean;
  }>;
  pendingInputs: number;
}

/**
 * Real wallet sign-in through the API: challenge → ed25519 signature →
 * verify. Runs through the context's request jar so the HttpOnly session
 * cookie lands in the browser exactly like the production flow.
 */
async function walletSignIn(
  context: BrowserContext,
  persona: 'onboarded' | 'buddy' | 'fresh' | 'third',
): Promise<void> {
  const wallet = (await (
    await context.request.get(`${API}/testing/fake-wallet?label=${persona}`)
  ).json()) as { address: string; seedHex: string };

  const challengeResponse = await context.request.post(`${API}/auth/challenge`, {
    headers: CSRF_HEADERS,
    data: { address: wallet.address },
  });
  expect(challengeResponse.ok()).toBe(true);
  const challenge = (await challengeResponse.json()) as { message: string; nonce: string };

  const seed = Uint8Array.from(Buffer.from(wallet.seedHex, 'hex'));
  const signature = Buffer.from(
    ed25519.sign(new TextEncoder().encode(challenge.message), seed),
  ).toString('base64');

  const verifyResponse = await context.request.post(`${API}/auth/verify`, {
    headers: CSRF_HEADERS,
    data: { address: wallet.address, nonce: challenge.nonce, signature },
  });
  expect(verifyResponse.ok()).toBe(true);
}

/** Complete onboarding for a signed-in account that has no character yet. */
async function completeOnboarding(context: BrowserContext, username: string): Promise<void> {
  const response = await context.request.post(`${API}/onboarding/complete`, {
    headers: CSRF_HEADERS,
    data: { username, appearance: RANGER_APPEARANCE },
  });
  expect(response.ok()).toBe(true);
}

/** Open the game and wait until the realtime session is synchronized. */
async function openWorld(context: BrowserContext, existingPage?: Page): Promise<Page> {
  const page = existingPage ?? (await context.newPage());
  await page.goto(`${GAME}/`);
  await page.waitForFunction(
    () =>
      (window as unknown as { __pokentara?: { isReady(): boolean } }).__pokentara?.isReady() ===
      true,
    undefined,
    { timeout: 30_000 },
  );
  await waitForStatus(page, 'synchronized');
  return page;
}

function getMultiplayer(page: Page): Promise<MultiplayerDebug> {
  return page.evaluate(() =>
    (
      window as unknown as { __pokentara: { getMultiplayer(): MultiplayerDebug } }
    ).__pokentara.getMultiplayer(),
  );
}

async function waitForStatus(page: Page, status: string, timeout = 20_000): Promise<void> {
  await page.waitForFunction(
    (expected) =>
      (
        window as unknown as { __pokentara?: { getMultiplayer(): { status: string } } }
      ).__pokentara?.getMultiplayer().status === expected,
    status,
    { timeout },
  );
}

async function waitForRemoteCount(page: Page, count: number, timeout = 15_000): Promise<void> {
  await page.waitForFunction(
    (expected) =>
      (
        window as unknown as { __pokentara?: { getMultiplayer(): { remoteCount: number } } }
      ).__pokentara?.getMultiplayer().remoteCount === expected,
    count,
    { timeout },
  );
}

function getPlayer(page: Page): Promise<{ x: number; y: number; direction: string }> {
  return page.evaluate(() =>
    (
      window as unknown as {
        __pokentara: { getPlayer(): { x: number; y: number; direction: string } };
      }
    ).__pokentara.getPlayer(),
  );
}

function setInput(page: Page, joyX: number, joyY: number, run = false): Promise<void> {
  return page.evaluate(
    ([x, y, r]) =>
      (
        window as unknown as {
          __pokentara: {
            setMovementInput(partial: { joyX: number; joyY: number; runHeld: boolean }): void;
          };
        }
      ).__pokentara.setMovementInput({ joyX: x as number, joyY: y as number, runHeld: r === 1 }),
    [joyX, joyY, run ? 1 : 0],
  );
}

/**
 * Walk (real inputs, so real server-side movement) toward a waypoint,
 * re-aiming every poll. Collisions are avoided with waypoints, not magic.
 */
async function walkTo(page: Page, tx: number, ty: number, tolerance = 8): Promise<void> {
  const deadline = Date.now() + 25_000;
  let arrived = false;
  while (Date.now() < deadline) {
    const p = await getPlayer(page);
    const dx = tx - p.x;
    const dy = ty - p.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= tolerance) {
      arrived = true;
      break;
    }
    await setInput(page, dx / distance, dy / distance, true);
    await page.waitForTimeout(110);
  }
  await setInput(page, 0, 0);
  expect(arrived, `walkTo(${tx}, ${ty}) should arrive before the deadline`).toBe(true);
  // Let the last inputs reach the server and reconcile.
  await page.waitForTimeout(400);
}

/** Send a chat message through the real chat panel UI. */
async function sendChat(page: Page, scope: 'world' | 'nearby', text: string): Promise<void> {
  if (await page.getByTestId('chat-toggle').isVisible()) {
    await page.getByTestId('chat-toggle').click();
  }
  await page.getByTestId(`chat-tab-${scope}`).click();
  await page.getByTestId('chat-input').fill(text);
  await page.getByTestId('chat-send').click();
}

test.describe('multiplayer world', () => {
  test('two real clients see each other, movement propagates, chat scopes hold', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const consoleErrors: string[] = [];
    try {
      await walletSignIn(contextA, 'onboarded'); // Marky
      await walletSignIn(contextB, 'buddy'); // Scout

      const pageA = await contextA.newPage();
      pageA.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      await openWorld(contextA, pageA);
      const pageB = await openWorld(contextB);

      // ---- presence: both render each other with real identity ----------
      await waitForRemoteCount(pageA, 1);
      await waitForRemoteCount(pageB, 1);
      const mpA = await getMultiplayer(pageA);
      const mpB = await getMultiplayer(pageB);
      expect(mpA.channelId).toBe(mpB.channelId);
      expect(mpA.remotePlayers[0]!.username).toBe('Scout');
      expect(mpB.remotePlayers[0]!.username).toBe('Marky');
      // Public identity only — never a wallet address or account UUID.
      expect(mpA.remotePlayers[0]!.publicId).not.toContain('0000-4000-a000');
      expect(mpB.remotePlayers[0]!.publicId).toBe(mpA.publicId);

      // Close nameplates are visible.
      expect(mpB.remotePlayers[0]!.nameVisible).toBe(true);

      // ---- real channel state (never fabricated) -------------------------
      await expect(pageA.getByTestId('channel-button')).toContainText('Ch 1 · 2/40');
      await pageA.getByTestId('channel-button').click();
      await expect(pageA.getByTestId('online-count')).toContainText('2 players online');
      // Only the one real channel exists — no invented "Channel 1–10" list.
      await expect(pageA.getByTestId('channel-panel').getByRole('option')).toHaveCount(1);
      await pageA.mouse.click(600, 500); // pointerdown outside closes the panel
      await expect(pageA.getByTestId('channel-panel')).toHaveCount(0);

      // ---- world chat (both players still at the shared spawn) -----------
      const worldText = `world hello ${Date.now()}`;
      await sendChat(pageA, 'world', worldText);
      // B has chat collapsed → unread badge, then the message renders as text.
      await expect(pageB.getByTestId('chat-unread')).toBeVisible();
      await pageB.getByTestId('chat-toggle').click();
      await expect(pageB.getByTestId('chat-messages')).toContainText(worldText);
      await expect(pageB.getByTestId('chat-messages')).toContainText('Marky');

      // ---- nearby chat inside the radius (distance ≈ 0) -------------------
      const nearText = `nearby ping ${Date.now()}`;
      await sendChat(pageA, 'nearby', nearText);
      await pageB.getByTestId('chat-tab-nearby').click();
      await expect(pageB.getByTestId('chat-messages')).toContainText(nearText);

      // Close A's chat so the focused input stops blocking gameplay input.
      await pageA.getByTestId('chat-close').click();

      // ---- movement: B watches A move smoothly ---------------------------
      const before = await pageB.evaluate(
        () =>
          (
            window as unknown as {
              __pokentara: { getMultiplayer(): MultiplayerDebug };
            }
          ).__pokentara.getMultiplayer().remotePlayers[0]!,
      );
      const samples: Array<{ x: number; y: number; moving: boolean }> = [];
      await setInput(pageA, 1, 0, false);
      for (let i = 0; i < 10; i++) {
        await pageB.waitForTimeout(150);
        const remote = (await getMultiplayer(pageB)).remotePlayers[0]!;
        samples.push({ x: remote.x, y: remote.y, moving: remote.moving });
      }
      await setInput(pageA, 0, 0);
      await pageA.waitForTimeout(600);

      const distinctX = new Set(samples.map((s) => Math.round(s.x))).size;
      expect(distinctX, 'remote movement should glide through many positions').toBeGreaterThan(4);
      expect(samples.some((s) => s.moving)).toBe(true);
      // Interpolated steps stay small — no snapshot-to-snapshot teleporting.
      for (let i = 1; i < samples.length; i++) {
        const step = Math.hypot(
          samples[i]!.x - samples[i - 1]!.x,
          samples[i]!.y - samples[i - 1]!.y,
        );
        expect(step).toBeLessThan(40);
      }
      const after = (await getMultiplayer(pageB)).remotePlayers[0]!;
      expect(after.x).toBeGreaterThan(before.x + 30);
      // B's view converges on A's authoritative position.
      const authoritative = await getPlayer(pageA);
      await pageB.waitForTimeout(400);
      const settled = (await getMultiplayer(pageB)).remotePlayers[0]!;
      expect(Math.hypot(settled.x - authoritative.x, settled.y - authoritative.y)).toBeLessThan(12);
      // Facing propagated with the movement.
      expect(settled.facing).toBe('e');

      // ---- nearby chat outside the radius ---------------------------------
      // Park both players at known points 160px apart (radius is 96px).
      await walkTo(pageA, 460, 420);
      await walkTo(pageB, 620, 420);
      const positionA = await getPlayer(pageA);
      const positionB = await getPlayer(pageB);
      expect(Math.hypot(positionA.x - positionB.x, positionA.y - positionB.y)).toBeGreaterThan(130);
      const farText = `too far away ${Date.now()}`;
      await sendChat(pageA, 'nearby', farText);
      await pageB.waitForTimeout(1200);
      await expect(pageB.getByTestId('chat-messages')).not.toContainText(farText);
      // World scope still spans the whole channel at any distance.
      const worldText2 = `world again ${Date.now()}`;
      await sendChat(pageA, 'world', worldText2);
      await pageB.getByTestId('chat-tab-world').click();
      await expect(pageB.getByTestId('chat-messages')).toContainText(worldText2);

      // ---- HTML is never interpreted --------------------------------------
      const htmlText = `<b data-x="inject">bold?</b> ${Date.now()}`;
      await sendChat(pageA, 'world', htmlText);
      await expect(pageB.getByTestId('chat-messages')).toContainText(htmlText);
      expect(await pageB.locator('[data-x="inject"]').count()).toBe(0);

      // ---- map visibility: the lodge --------------------------------------
      // A walks a collider-safe waypoint route to the lodge door (the
      // fountain blocks the straight line) and enters. Real inputs only.
      await pageA.getByTestId('chat-close').click();
      await walkTo(pageA, 428, 420);
      await walkTo(pageA, 428, 210);
      await walkTo(pageA, 392, 205, 6);
      await setInput(pageA, 0, -1); // face the doorway
      await pageA.waitForTimeout(200);
      await setInput(pageA, 0, 0);
      await expect(pageA.getByTestId('interaction-prompt')).toContainText('Enter');
      await pageA.keyboard.press('KeyE');
      await pageA.waitForFunction(
        () =>
          (window as unknown as { __pokentara: { getMapId(): string } }).__pokentara.getMapId() ===
          'dawnroot-lodge',
        undefined,
        { timeout: 15_000 },
      );
      await waitForStatus(pageA, 'synchronized');
      // B no longer renders A (different map, same channel)…
      await waitForRemoteCount(pageB, 0);
      // …but world chat still reaches across maps in the channel.
      const lodgeText = `from the lodge ${Date.now()}`;
      await sendChat(pageA, 'world', lodgeText);
      await pageB.getByTestId('chat-messages').waitFor();
      await expect(pageB.getByTestId('chat-messages')).toContainText(lodgeText);

      // A leaves the lodge; B sees the avatar return.
      await pageA.getByTestId('chat-close').click();
      await setInput(pageA, 0, 1); // face the exit mat
      await pageA.waitForTimeout(250);
      await setInput(pageA, 0, 0);
      await expect(pageA.getByTestId('interaction-prompt')).toContainText('Exit');
      await pageA.keyboard.press('KeyE');
      await pageA.waitForFunction(
        () =>
          (window as unknown as { __pokentara: { getMapId(): string } }).__pokentara.getMapId() ===
          'dawnroot-crossing',
        undefined,
        { timeout: 15_000 },
      );
      await waitForRemoteCount(pageB, 1);

      expect(consoleErrors, `console errors: ${consoleErrors.join('\n')}`).toHaveLength(0);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });

  test('reconnect restores channel, map and authoritative position', async ({ browser }) => {
    test.setTimeout(120_000);
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    try {
      await walletSignIn(contextA, 'onboarded');
      await walletSignIn(contextB, 'buddy');
      const pageA = await openWorld(contextA);
      const pageB = await openWorld(contextB);
      await waitForRemoteCount(pageB, 1);

      const beforeMp = await getMultiplayer(pageA);
      const beforePos = await getPlayer(pageA);

      // Chromium's offline emulation cannot cut an established WebSocket,
      // so the dev hook severs the socket; keeping the context offline
      // makes the ticket refetch fail, so the reconnecting state is
      // observable before recovery. (Real silent network loss is covered
      // by the client's 25s pong watchdog.) Offline emulation engages
      // asynchronously — prove fetches actually fail BEFORE severing, or a
      // warm localhost reconnect completes between expect polls.
      await contextA.setOffline(true);
      await pageA.waitForFunction(
        async () => {
          try {
            await fetch('http://localhost:4178/health', { cache: 'no-store' });
            return false;
          } catch {
            return true;
          }
        },
        undefined,
        { timeout: 10_000 },
      );
      await pageA.evaluate(() =>
        (
          window as unknown as { __pokentara: { dropRealtimeConnection(): void } }
        ).__pokentara.dropRealtimeConnection(),
      );
      await expect(pageA.getByTestId('connection-banner')).toBeVisible({ timeout: 15_000 });
      // Reconnect grace keeps A's presence alive; B never lost the avatar.
      expect((await getMultiplayer(pageB)).remoteCount).toBe(1);

      await contextA.setOffline(false);
      await waitForStatus(pageA, 'synchronized', 30_000);

      const afterMp = await getMultiplayer(pageA);
      const afterPos = await getPlayer(pageA);
      expect(afterMp.channelId).toBe(beforeMp.channelId);
      expect(Math.hypot(afterPos.x - beforePos.x, afterPos.y - beforePos.y)).toBeLessThan(8);
      // No duplicate avatar ever appeared on B's side.
      await waitForRemoteCount(pageB, 1);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });

  test('a second tab for the same account replaces the first connection', async ({ browser }) => {
    test.setTimeout(120_000);
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    try {
      await walletSignIn(contextA, 'onboarded');
      await walletSignIn(contextB, 'buddy');
      const tab1 = await openWorld(contextA);
      const pageB = await openWorld(contextB);
      await waitForRemoteCount(pageB, 1);

      // Same account, new tab: the newest connection wins, deterministically.
      const tab2 = await openWorld(contextA);
      await expect(tab1.getByTestId('connection-overlay')).toHaveAttribute(
        'data-status',
        'replaced',
        { timeout: 20_000 },
      );
      expect((await getMultiplayer(tab2)).status).toBe('synchronized');
      // B never sees a duplicate Marky.
      await waitForRemoteCount(pageB, 1);
      expect((await getMultiplayer(pageB)).remotePlayers[0]!.username).toBe('Marky');

      // "Play here instead" takes the session back.
      await tab1.getByTestId('connection-takeover').click();
      await waitForStatus(tab1, 'synchronized', 20_000);
      await expect(tab2.getByTestId('connection-overlay')).toHaveAttribute(
        'data-status',
        'replaced',
        { timeout: 20_000 },
      );
      await waitForRemoteCount(pageB, 1);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});

test.describe('channel capacity and switching (capacity-2 server)', () => {
  /** Reroute this page's realtime tickets to the capacity-2 game server. */
  async function rerouteToCapacityServer(page: Page): Promise<void> {
    await page.route(`${API}/realtime/ticket`, async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { gameServerUrl: string };
      body.gameServerUrl = CAPACITY_SERVER_URL;
      await route.fulfill({ response, body: JSON.stringify(body) });
    });
  }

  test('full channels spill over, populations are real, switching works', async ({ browser }) => {
    test.setTimeout(180_000);
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const contextC = await browser.newContext();
    try {
      await walletSignIn(contextA, 'onboarded'); // Marky
      await walletSignIn(contextB, 'buddy'); // Scout
      await walletSignIn(contextC, 'fresh'); // no character yet
      await completeOnboarding(contextC, `Ranger${Date.now().toString(36).slice(-4)}`);

      const pageA = await contextA.newPage();
      await rerouteToCapacityServer(pageA);
      await openWorld(contextA, pageA);
      const pageB = await contextB.newPage();
      await rerouteToCapacityServer(pageB);
      await openWorld(contextB, pageB);

      // Channel 1 is now exactly full (capacity 2 on this server).
      await expect(pageA.getByTestId('channel-button')).toContainText('Ch 1 · 2/2');

      // The next player cannot enter a full channel: a NEW channel is
      // created automatically (the forty-first-player behavior, scaled).
      const pageC = await contextC.newPage();
      await rerouteToCapacityServer(pageC);
      await openWorld(contextC, pageC);
      const mpC = await getMultiplayer(pageC);
      expect(mpC.channelId).toBe(2);
      expect((await getMultiplayer(pageC)).remoteCount).toBe(0);

      // C's selector shows the real list: channel 1 full and disabled.
      await pageC.getByTestId('channel-button').click();
      await expect(pageC.getByTestId('online-count')).toContainText('3 players online');
      const option1 = pageC.getByTestId('channel-option-1');
      await expect(option1).toContainText('2/2');
      await expect(option1).toContainText('full');
      await expect(option1).toBeDisabled();
      await pageC.mouse.click(600, 400);

      // A switches into channel 2: leaves Scout, joins Ranger.
      await pageA.getByTestId('channel-button').click();
      const option2 = pageA.getByTestId('channel-option-2');
      await expect(option2).toContainText('1/2');
      await expect(option2).toBeEnabled();
      await option2.click();
      await waitForStatus(pageA, 'synchronized');
      await pageA.waitForFunction(
        () =>
          (
            window as unknown as { __pokentara: { getMultiplayer(): { channelId: number } } }
          ).__pokentara.getMultiplayer().channelId === 2,
        undefined,
        { timeout: 15_000 },
      );

      // Cross-channel visibility: Scout is now alone; Ranger sees Marky.
      await waitForRemoteCount(pageB, 0);
      await waitForRemoteCount(pageC, 1);
      expect((await getMultiplayer(pageC)).remotePlayers[0]!.username).toBe('Marky');

      // Cross-channel chat isolation: Scout's world messages stay in ch 1.
      const isolatedText = `channel one only ${Date.now()}`;
      await sendChat(pageB, 'world', isolatedText);
      await pageC.getByTestId('chat-toggle').click();
      await pageC.waitForTimeout(1200);
      await expect(pageC.getByTestId('chat-messages')).not.toContainText(isolatedText);

      // The server-enforced switch cooldown is mirrored in the UI.
      await pageA.getByTestId('channel-button').click();
      await expect(pageA.getByTestId('channel-cooldown')).toBeVisible();
      await expect(pageA.getByTestId('channel-option-1')).toBeDisabled();
    } finally {
      await contextA.close();
      await contextB.close();
      await contextC.close();
    }
  });
});

test.describe('multiplayer on mobile', () => {
  test('chat and channel UI stay usable and clear of the joystick', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await walletSignIn(context, 'buddy');
      const page = await openWorld(context);

      // Collapsed by default on touch; the toggle sits clear of the joystick.
      const toggle = page.getByTestId('chat-toggle');
      await expect(toggle).toBeVisible();
      const joystick = page.locator('.joystick');
      await expect(joystick).toBeVisible();
      const toggleBox = (await toggle.boundingBox())!;
      const joyBox = (await joystick.boundingBox())!;
      const overlaps = !(
        toggleBox.x + toggleBox.width < joyBox.x ||
        joyBox.x + joyBox.width < toggleBox.x ||
        toggleBox.y + toggleBox.height < joyBox.y ||
        joyBox.y + joyBox.height < toggleBox.y
      );
      expect(overlaps, 'chat toggle must not cover the joystick').toBe(false);

      // Expanded panel also stays clear of the joystick and the viewport.
      await toggle.tap();
      const panel = page.getByTestId('chat-panel');
      await expect(panel).toBeVisible();
      const panelBox = (await panel.boundingBox())!;
      expect(panelBox.x).toBeGreaterThanOrEqual(0);
      expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(844);
      const panelOverlapsJoystick = !(
        panelBox.x + panelBox.width < joyBox.x ||
        joyBox.x + joyBox.width < panelBox.x ||
        panelBox.y + panelBox.height < joyBox.y ||
        joyBox.y + joyBox.height < panelBox.y
      );
      expect(panelOverlapsJoystick, 'chat panel must not cover the joystick').toBe(false);

      // Sending works with the touch keyboard flow.
      await page.getByTestId('chat-input').fill('mobile hello');
      await page.getByTestId('chat-send').tap();
      await expect(page.getByTestId('chat-messages')).toContainText('mobile hello');
      await page.getByTestId('chat-close').tap();

      // Channel selector is reachable and shows real state.
      await page.getByTestId('channel-button').tap();
      await expect(page.getByTestId('channel-panel')).toBeVisible();
      await expect(page.getByTestId('online-count')).toBeVisible();

      // No page-level scrolling leaked in either axis.
      const scroll = await page.evaluate(() => {
        const el = document.scrollingElement ?? document.documentElement;
        return {
          x: el.scrollWidth <= el.clientWidth + 1,
          y: el.scrollHeight <= el.clientHeight + 1,
        };
      });
      expect(scroll.x).toBe(true);
      expect(scroll.y).toBe(true);
    } finally {
      await context.close();
    }
  });
});
