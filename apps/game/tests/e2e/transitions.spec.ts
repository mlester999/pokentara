import { expect, test } from '@playwright/test';
import { face, getPlayer, getWorldState, teleport, waitForMap, waitForReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

/** Stand just south of the lodge door, facing it (prompt requires facing). */
async function approachLodgeDoor(page: Parameters<typeof teleport>[0]) {
  await teleport(page, 384, 200);
  await face(page, 'KeyW');
}

async function enterLodge(page: Parameters<typeof teleport>[0]) {
  await approachLodgeDoor(page);
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-lodge');
}

test('approaching the lodge door shows E · Enter; walking away hides it', async ({ page }) => {
  await waitForReady(page);
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);

  await approachLodgeDoor(page);
  await expect(page.getByTestId('interaction-prompt')).toBeVisible();
  await expect(page.getByTestId('interaction-prompt')).toContainText('Enter');

  await teleport(page, 384, 320);
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);
});

test('E enters the lodge: fade veil, correct spawn, area name update', async ({ page }) => {
  await waitForReady(page);
  await approachLodgeDoor(page);

  await page.keyboard.press('KeyE');
  // The veil covers the screen while the transition runs.
  await expect(page.getByTestId('transition-veil')).not.toHaveAttribute('data-phase', 'idle');

  await waitForMap(page, 'dawnroot-lodge');
  await expect(page.getByTestId('area-badge')).toHaveText('Dawnroot Lodge');
  await expect(page.getByTestId('transition-veil')).toHaveAttribute('data-phase', 'idle');

  const world = await getWorldState(page);
  expect(world.previousMapId).toBe('dawnroot-crossing');

  // Spawned just inside the door, facing into the room.
  const player = await getPlayer(page);
  expect(Math.abs(player.x - 120)).toBeLessThanOrEqual(2);
  expect(Math.abs(player.y - 150)).toBeLessThanOrEqual(2);
  expect(player.direction).toBe('n');
});

test('held/repeated E triggers exactly one transition and movement stays locked', async ({
  page,
}) => {
  await waitForReady(page);
  await approachLodgeDoor(page);

  // Frame-anchored invariant watcher, INSTALLED (awaited) before the
  // transition starts so neither CDP round-trip latency nor suite load can
  // miss the window (the old wall-clock sampling flaked once the ~600 ms
  // fade finished early; an un-awaited installation raced the first E
  // press the same way). Every frame while the transition phase is not
  // idle, the player must not move (positions may only change at the map
  // switch, when the scene re-spawns the player) and must never report
  // `moving`. The watcher also injects `right: true` directly into the
  // input store on its first armed frame, so the scene-level movement lock
  // is exercised even if the keyboard events below arrive late.
  await page.evaluate(() => {
    (window as unknown as { __pokentaraInvariant: unknown }).__pokentaraInvariant = new Promise<{
      timedOut: boolean;
      armed: boolean;
      frames: number;
      mapSwitches: number;
      readErrors: number;
      phasesSeen: string[];
      violations: Array<Record<string, unknown>>;
    }>((resolve) => {
      type Hook = {
        getPlayer(): { x: number; y: number; moving: boolean };
        getTransitionPhase(): string;
        getMapId(): string;
        setMovementInput(partial: Record<string, unknown>): void;
      };
      const hookOf = () => (window as unknown as { __pokentara: Hook }).__pokentara;
      const started = performance.now();
      const report = {
        timedOut: false,
        armed: false,
        frames: 0,
        mapSwitches: 0,
        readErrors: 0,
        phasesSeen: [] as string[],
        violations: [] as Array<Record<string, unknown>>,
      };
      let baseline: { x: number; y: number } | null = null;
      let baseMap = '';
      let injected = false;

      const finish = (timedOut: boolean) => {
        report.timedOut = timedOut;
        try {
          if (injected) hookOf().setMovementInput({ right: false });
        } catch {
          /* scene torn down — nothing to clear */
        }
        resolve(report);
      };

      const tick = () => {
        if (performance.now() - started > 8000) return finish(true);
        let phase = '';
        let player: { x: number; y: number; moving: boolean } | null = null;
        let mapId = '';
        try {
          const hook = hookOf();
          phase = hook.getTransitionPhase();
          mapId = hook.getMapId();
          player = hook.getPlayer();
        } catch {
          // Mid scene-restart reads may fail; count them as diagnostics.
          report.readErrors += 1;
          requestAnimationFrame(tick);
          return;
        }

        if (!report.armed) {
          if (phase !== 'idle') {
            report.armed = true;
            baseline = { x: player.x, y: player.y };
            baseMap = mapId;
            report.phasesSeen.push(phase);
            hookOf().setMovementInput({ right: true });
            injected = true;
          }
        } else {
          report.frames += 1;
          if (report.phasesSeen[report.phasesSeen.length - 1] !== phase) {
            report.phasesSeen.push(phase);
          }
          if (phase === 'idle') return finish(false);
          if (mapId !== baseMap) {
            report.mapSwitches += 1;
            baseMap = mapId;
            baseline = { x: player.x, y: player.y };
          } else if (
            baseline &&
            (Math.abs(player.x - baseline.x) > 0.5 || Math.abs(player.y - baseline.y) > 0.5)
          ) {
            report.violations.push({
              kind: 'moved-while-locked',
              atMs: Math.round(performance.now() - started),
              phase,
              mapId,
              from: baseline,
              to: { x: player.x, y: player.y },
            });
          }
          if (player.moving) {
            report.violations.push({
              kind: 'moving-flag-while-locked',
              atMs: Math.round(performance.now() - started),
              phase,
              mapId,
            });
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  });

  // Real input path on top of the injected input: start the transition,
  // spam E and hold a movement key. None of it may act.
  await page.keyboard.press('KeyE');
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('KeyE');
  }
  await page.keyboard.down('KeyD');
  const report = await page.evaluate(
    () =>
      (
        window as unknown as {
          __pokentaraInvariant: Promise<{
            timedOut: boolean;
            armed: boolean;
            frames: number;
            mapSwitches: number;
            readErrors: number;
            phasesSeen: string[];
            violations: Array<Record<string, unknown>>;
          }>;
        }
      ).__pokentaraInvariant,
  );
  await page.keyboard.up('KeyD');

  const diagnostics = JSON.stringify(report);
  expect(report.timedOut, diagnostics).toBe(false);
  expect(report.armed, diagnostics).toBe(true);
  expect(report.frames, diagnostics).toBeGreaterThan(3);
  expect(report.violations, diagnostics).toEqual([]);
  expect(report.mapSwitches, diagnostics).toBe(1);

  await waitForMap(page, 'dawnroot-lodge');
  // Exactly one transition deep: in the lodge, arrived from the crossing,
  // and still there after the re-entry cooldown has elapsed on the GAME
  // clock (state-based; no test-side sleep can drift against it).
  const world = await getWorldState(page);
  expect(world.mapId).toBe('dawnroot-lodge');
  expect(world.previousMapId).toBe('dawnroot-crossing');
  const t0 = await page.evaluate(() =>
    (window as unknown as { __pokentara: { getWorldTime(): number } }).__pokentara.getWorldTime(),
  );
  await page.waitForFunction(
    (start) =>
      (
        window as unknown as { __pokentara: { getWorldTime(): number } }
      ).__pokentara.getWorldTime() >
      start + 500,
    t0,
    { timeout: 10_000 },
  );
  expect((await getWorldState(page)).mapId).toBe('dawnroot-lodge');
});

test('interior: collision, NPC dialogue and bed inspection all work', async ({ page }) => {
  await waitForReady(page);
  await enterLodge(page);

  // Collision: walking left from the spawn must stop at the west wall.
  await teleport(page, 40, 120);
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyA');
  const blocked = await getPlayer(page);
  expect(blocked.x).toBeGreaterThanOrEqual(16 + 5 - 1); // wall edge + half body

  // Keeper Maren.
  await teleport(page, 100, 134);
  await expect(page.getByTestId('interaction-prompt')).toContainText('Talk');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await expect(page.getByTestId('dialogue-panel')).toContainText('Keeper Maren');
  await expect(page.getByTestId('dialogue-text')).toContainText('Dawnroot Lodge');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('dialogue-panel')).toHaveCount(0);

  // The bed inspection.
  await teleport(page, 44, 84);
  await face(page, 'KeyW');
  await expect(page.getByTestId('interaction-prompt')).toContainText('Inspect');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('dialogue-panel')).toBeVisible();
  await expect(page.getByTestId('dialogue-text')).toContainText('Pathfinders');
  await page.keyboard.press('Escape');
});

test('exit returns outside the lodge facing away, with no instant re-entry', async ({ page }) => {
  await waitForReady(page);
  await enterLodge(page);

  // Let the deliberate post-arrival re-entry guard lapse (a real player
  // takes far longer than 400 ms to turn around and leave).
  await page.waitForTimeout(500);

  // Face the doorway mat south of the spawn and leave.
  await face(page, 'KeyS');
  await expect(page.getByTestId('interaction-prompt')).toContainText('Exit');
  await page.keyboard.press('KeyE');
  await waitForMap(page, 'dawnroot-crossing');
  await expect(page.getByTestId('area-badge')).toHaveText('Dawnroot Crossing');

  const player = await getPlayer(page);
  expect(Math.abs(player.x - 384)).toBeLessThanOrEqual(2);
  expect(Math.abs(player.y - 196)).toBeLessThanOrEqual(2);
  expect(player.direction).toBe('s');

  // Facing away from the door: no Enter prompt, and no re-entry happens.
  await expect(page.getByTestId('interaction-prompt')).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(700);
  expect((await getWorldState(page)).mapId).toBe('dawnroot-crossing');
});

test('menu cannot open during a transition; door interaction needs no menu conflict', async ({
  page,
}) => {
  await waitForReady(page);
  await approachLodgeDoor(page);
  await page.keyboard.press('KeyE');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toHaveCount(0);
  await waitForMap(page, 'dawnroot-lodge');
  // After the transition settles, the menu opens normally again.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('game-menu')).toBeVisible();
  await page.keyboard.press('Escape');
});
