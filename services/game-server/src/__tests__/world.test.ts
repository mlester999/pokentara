import { describe, expect, it } from 'vitest';
import { gameConfig } from '@pokentara/config';
import { INPUT_STEP_SECONDS } from '@pokentara/realtime-protocol';
import { dawnrootCrossing, dawnrootLodge } from '@pokentara/world-art/content';
import { MemoryPersistence } from '../world/persistence';
import { World, type PlayerSession } from '../world/world';
import { FakeSocket, baseWorldConfig, silentLogger, ticketPayload } from './helpers';

const T0 = 1_000_000;

function makeWorld(overrides: Partial<typeof baseWorldConfig> = {}) {
  const persistence = new MemoryPersistence();
  const world = new World({ ...baseWorldConfig, ...overrides }, persistence, silentLogger);
  return { world, persistence };
}

async function join(
  world: World,
  nowMs: number = T0,
): Promise<{ session: PlayerSession; socket: FakeSocket }> {
  const socket = new FakeSocket();
  const outcome = await world.authenticate(socket, ticketPayload(), nowMs);
  if (outcome.status !== 'ok') throw new Error('unexpected server-full');
  world.markReady(outcome.session, nowMs);
  return { session: outcome.session, socket };
}

const idle = { up: false, down: false, left: false, right: false, run: false };

describe('channel capacity and assignment', () => {
  it('assigns everyone to channel 1 until it is full, then creates channel 2', async () => {
    const { world } = makeWorld({ channelCapacity: 3 });
    const sessions: PlayerSession[] = [];
    for (let i = 0; i < 7; i += 1) {
      sessions.push((await join(world)).session);
    }
    expect(sessions.slice(0, 3).every((s) => s.channelId === 1)).toBe(true);
    expect(sessions.slice(3, 6).every((s) => s.channelId === 2)).toBe(true);
    expect(sessions[6]!.channelId).toBe(3);
  });

  it('enforces capacity exactly at the forty-first concurrent join', async () => {
    const { world } = makeWorld();
    const sessions: PlayerSession[] = [];
    // Concurrent authentication burst — all 41 at once.
    const outcomes = await Promise.all(
      Array.from({ length: 41 }, () => world.authenticate(new FakeSocket(), ticketPayload(), T0)),
    );
    for (const outcome of outcomes) {
      expect(outcome.status).toBe('ok');
      if (outcome.status === 'ok') sessions.push(outcome.session);
    }
    const inChannel1 = sessions.filter((s) => s.channelId === 1).length;
    const inChannel2 = sessions.filter((s) => s.channelId === 2).length;
    expect(inChannel1).toBe(40);
    expect(inChannel2).toBe(1);
  });

  it('fills the lowest-numbered channel with space first', async () => {
    const { world } = makeWorld({ channelCapacity: 2 });
    const a = await join(world);
    await join(world);
    const c = await join(world);
    expect(c.session.channelId).toBe(2);
    // A slot opens in channel 1 → the next join lands there.
    world.handleDisconnect(a.session, true, T0);
    const d = await join(world);
    expect(d.session.channelId).toBe(1);
  });

  it('reports real populations, never fabricated ones', async () => {
    const { world } = makeWorld({ channelCapacity: 2 });
    await join(world);
    await join(world);
    await join(world);
    expect(world.stats().channels).toEqual([
      { id: 1, population: 2, capacity: 2 },
      { id: 2, population: 1, capacity: 2 },
    ]);
  });

  it('removes empty temporary channels after the TTL but keeps channel 1', async () => {
    const { world } = makeWorld({ channelCapacity: 1, channelEmptyTtlMs: 60_000 });
    await join(world);
    const b = await join(world);
    expect(b.session.channelId).toBe(2);
    world.handleDisconnect(b.session, true, T0);
    world.sweepChannels(T0 + 30_000);
    expect(world.stats().channels.map((c) => c.id)).toEqual([1, 2]);
    world.sweepChannels(T0 + 61_000);
    expect(world.stats().channels.map((c) => c.id)).toEqual([1]);
    // Channel 1 survives even when empty forever.
    const only = world.stats().channels[0]!;
    expect(only.id).toBe(1);
  });
});

describe('authoritative movement', () => {
  it('applies exactly walk speed for one input step', async () => {
    const { world } = makeWorld();
    const { session } = await join(world);
    const x0 = session.x;
    world.handleInput(session, { seq: 1, ...idle, right: true }, T0);
    world.tick(T0 + 50);
    expect(session.x).toBeCloseTo(x0 + gameConfig.movement.walkSpeed * INPUT_STEP_SECONDS, 5);
    expect(session.facing).toBe('e');
    expect(session.moving).toBe(true);
    expect(session.running).toBe(false);
  });

  it('applies exactly run speed for one running input step', async () => {
    const { world } = makeWorld();
    const { session } = await join(world);
    const x0 = session.x;
    world.handleInput(session, { seq: 1, ...idle, right: true, run: true }, T0);
    world.tick(T0 + 50);
    expect(session.x).toBeCloseTo(x0 + gameConfig.movement.runSpeed * INPUT_STEP_SECONDS, 5);
    expect(session.running).toBe(true);
  });

  it('rejects stale and duplicate sequences', async () => {
    const { world } = makeWorld();
    const { session } = await join(world);
    world.handleInput(session, { seq: 5, ...idle, right: true }, T0);
    world.handleInput(session, { seq: 5, ...idle, right: true }, T0);
    world.handleInput(session, { seq: 3, ...idle, right: true }, T0);
    expect(session.pendingInputs.length).toBe(1);
    expect(session.droppedInputs).toBe(2);
  });

  it('rate-limits input flooding so it cannot buy extra speed', async () => {
    const { world } = makeWorld();
    const { session } = await join(world);
    // 200 inputs delivered instantly — far beyond the 25/s budget.
    for (let seq = 1; seq <= 200; seq += 1) {
      world.handleInput(session, { seq, ...idle, right: true }, T0);
    }
    // Bucket capacity bounds what got queued.
    expect(session.pendingInputs.length).toBeLessThanOrEqual(10);
    expect(session.droppedInputs).toBeGreaterThanOrEqual(190);
  });

  it('acknowledges the last processed sequence', async () => {
    const { world } = makeWorld();
    const { session } = await join(world);
    world.handleInput(session, { seq: 1, ...idle, down: true }, T0);
    world.handleInput(session, { seq: 2, ...idle, down: true }, T0 + 50);
    world.tick(T0 + 100);
    expect(session.lastProcessedSeq).toBe(2);
  });

  it('stops movement at map colliders (server-side collision)', async () => {
    const { world } = makeWorld();
    const { session } = await join(world);
    // Walk hard left for a long time: the map border must stop the player.
    let now = T0;
    for (let seq = 1; seq <= 400; seq += 1) {
      now += 50;
      world.handleInput(session, { seq, ...idle, left: true, run: true }, now);
      world.tick(now);
    }
    expect(session.x).toBeGreaterThanOrEqual(5);
    expect(Number.isFinite(session.x)).toBe(true);
  });
});

describe('map transitions', () => {
  async function playerAtLodgeDoor(world: World) {
    const joined = await join(world);
    const door = dawnrootCrossing.interactables.find(
      (i) => i.effect.kind === 'transition' && i.effect.transitionId === 'dawnroot-lodge-entry',
    )!;
    joined.session.x = door.position.x;
    joined.session.y = door.position.y;
    return joined;
  }

  it('authorizes a valid door transition and moves the player to the lodge', async () => {
    const { world, persistence } = makeWorld();
    const { session, socket } = await playerAtLodgeDoor(world);
    world.handleMapTransition(session, 'dawnroot-lodge-entry', T0);
    expect(session.mapId).toBe(dawnrootLodge.id);
    const authorization = socket.lastOfType('map_transition');
    expect(authorization).toBeDefined();
    expect((authorization!.data as { mapId: string }).mapId).toBe(dawnrootLodge.id);
    // The transition checkpointed durable state.
    expect(persistence.worldStates.get(session.accountId)?.mapId).toBe(dawnrootLodge.id);
  });

  it('denies a transition from the wrong map', async () => {
    const { world } = makeWorld();
    const { session, socket } = await playerAtLodgeDoor(world);
    world.handleMapTransition(session, 'dawnroot-lodge-exit', T0);
    expect(session.mapId).toBe(dawnrootCrossing.id);
    expect((socket.lastOfType('map_transition_denied')!.data as { reason: string }).reason).toBe(
      'wrong-map',
    );
  });

  it('denies a transition when the player is too far from the door', async () => {
    const { world } = makeWorld();
    const { session, socket } = await join(world);
    session.x = 20;
    session.y = 20;
    world.handleMapTransition(session, 'dawnroot-lodge-entry', T0);
    expect((socket.lastOfType('map_transition_denied')!.data as { reason: string }).reason).toBe(
      'too-far',
    );
  });

  it('denies unknown transition ids', async () => {
    const { world } = makeWorld();
    const { session, socket } = await join(world);
    world.handleMapTransition(session, 'teleport-to-anywhere', T0);
    expect((socket.lastOfType('map_transition_denied')!.data as { reason: string }).reason).toBe(
      'unknown-transition',
    );
  });

  it('clears pending inputs across a transition', async () => {
    const { world } = makeWorld();
    const { session } = await playerAtLodgeDoor(world);
    world.handleInput(session, { seq: 1, ...idle, up: true }, T0);
    world.handleMapTransition(session, 'dawnroot-lodge-entry', T0);
    expect(session.pendingInputs.length).toBe(0);
  });

  it('sends map-scoped leave and join presence to other players', async () => {
    const { world } = makeWorld();
    const outside = await join(world);
    const mover = await playerAtLodgeDoor(world);
    outside.socket.frames = [];
    world.handleMapTransition(mover.session, 'dawnroot-lodge-entry', T0);
    const left = outside.socket.lastOfType('player_left');
    expect(left).toBeDefined();
    expect((left!.data as { publicId: string }).publicId).toBe(mover.session.publicId);
    expect((left!.data as { reason: string }).reason).toBe('map-change');
  });
});

describe('channel switching', () => {
  it('switches with cooldown enforcement', async () => {
    const { world } = makeWorld({ channelCapacity: 1 });
    const a = await join(world);
    await join(world); // creates channel 2 (full)
    const c = await join(world); // channel 3
    expect(c.session.channelId).toBe(3);

    // Cooldown starts at zero (lastSwitchAtMs = 0), so a first switch works.
    world.handleChannelSwitch(a.session, 3, T0);
    // Channel 3 already has player c → full (capacity 1).
    expect((a.socket.lastOfType('channel_switch_failed')!.data as { reason: string }).reason).toBe(
      'full',
    );

    world.handleDisconnect(c.session, true, T0);
    world.handleChannelSwitch(a.session, 3, T0);
    expect(a.session.channelId).toBe(3);
    expect(a.socket.lastOfType('channel_switch_started')).toBeDefined();
    expect(a.socket.lastOfType('initial_snapshot')).toBeDefined();

    // Immediately switching back is inside the 10s cooldown.
    world.handleChannelSwitch(a.session, 1, T0 + 2000);
    expect((a.socket.lastOfType('channel_switch_failed')!.data as { reason: string }).reason).toBe(
      'cooldown',
    );
    // After the cooldown it works.
    world.handleChannelSwitch(a.session, 1, T0 + 10_001);
    expect(a.session.channelId).toBe(1);
  });

  it('rejects switching to the current or an unknown channel', async () => {
    const { world } = makeWorld();
    const { session, socket } = await join(world);
    world.handleChannelSwitch(session, 1, T0);
    expect((socket.lastOfType('channel_switch_failed')!.data as { reason: string }).reason).toBe(
      'same-channel',
    );
    world.handleChannelSwitch(session, 99, T0);
    expect((socket.lastOfType('channel_switch_failed')!.data as { reason: string }).reason).toBe(
      'unknown-channel',
    );
  });

  it('preserves map and position across a switch', async () => {
    const { world } = makeWorld({ channelCapacity: 1 });
    const a = await join(world);
    await join(world);
    a.session.x = 123;
    a.session.y = 145;
    world.handleDisconnect((await join(world)).session, true, T0); // channel 3 emptied
    world.handleChannelSwitch(a.session, 3, T0);
    expect(a.session.channelId).toBe(3);
    expect(a.session.x).toBe(123);
    expect(a.session.y).toBe(145);
  });
});

describe('duplicate connections and reconnect grace', () => {
  it('newest connection replaces the older one without duplicating the avatar', async () => {
    const { world } = makeWorld();
    const first = new FakeSocket();
    const payload = ticketPayload();
    const a = await world.authenticate(first, payload, T0);
    expect(a.status).toBe('ok');
    if (a.status !== 'ok') return;
    world.markReady(a.session, T0);

    const second = new FakeSocket();
    const b = await world.authenticate(second, { ...payload, jti: 'second-jti-000000' }, T0 + 100);
    expect(b.status).toBe('ok');
    if (b.status !== 'ok') return;

    expect(first.lastOfType('player_replaced')).toBeDefined();
    expect(first.closed?.code).toBe(4001);
    expect(b.session).toBe(a.session);
    expect(world.stats().sessions).toBe(1);
    expect(world.stats().channels[0]!.population).toBe(1);
  });

  it('holds the slot during grace and resumes on reconnect', async () => {
    const { world } = makeWorld();
    const socket = new FakeSocket();
    const payload = ticketPayload();
    const a = await world.authenticate(socket, payload, T0);
    if (a.status !== 'ok') throw new Error('join failed');
    world.markReady(a.session, T0);
    a.session.x = 200;
    a.session.y = 210;

    world.handleDisconnect(a.session, false, T0);
    expect(world.stats().sessions).toBe(1); // grace holds the slot
    world.sweepGrace(T0 + 5000);
    expect(world.stats().sessions).toBe(1);

    const reconnect = new FakeSocket();
    const b = await world.authenticate(
      reconnect,
      { ...payload, jti: 'jti-reconnect-1' },
      T0 + 6000,
    );
    if (b.status !== 'ok') throw new Error('reconnect failed');
    expect(b.resumed).toBe(true);
    expect(b.session.x).toBe(200);
    expect(b.session.y).toBe(210);
    expect(b.session.channelId).toBe(1);
  });

  it('drops the session and broadcasts leave after grace expires', async () => {
    const { world, persistence } = makeWorld();
    const a = await join(world);
    const b = await join(world);
    world.handleDisconnect(a.session, false, T0);
    b.socket.frames = [];
    world.sweepGrace(T0 + 15_001);
    expect(world.stats().sessions).toBe(1);
    const left = b.socket.lastOfType('player_left');
    expect((left!.data as { reason: string }).reason).toBe('timeout');
    // Grace expiry persisted the final state.
    expect(persistence.worldStates.has(a.session.accountId)).toBe(true);
  });

  it('explicit sign-off leaves immediately without grace', async () => {
    const { world } = makeWorld();
    const a = await join(world);
    world.handleDisconnect(a.session, true, T0);
    expect(world.stats().sessions).toBe(0);
  });
});

describe('presence payload privacy', () => {
  it('exposes only public fields to other players', async () => {
    const { world } = makeWorld();
    const a = await join(world);
    const b = await join(world);
    const joined = a.socket.lastOfType('player_joined');
    expect(joined).toBeDefined();
    const player = (joined!.data as { player: Record<string, unknown> }).player;
    expect(Object.keys(player).sort()).toEqual([
      'appearance',
      'facing',
      'moving',
      'publicId',
      'running',
      'username',
      'x',
      'y',
    ]);
    expect(JSON.stringify(joined!.data)).not.toContain(b.session.accountId);
  });

  it('snapshots are map-scoped within a channel', async () => {
    const { world } = makeWorld();
    const a = await join(world);
    const b = await join(world);
    // Move b to the lodge.
    b.session.mapId = dawnrootLodge.id;
    const frames = world.buildSnapshotFrames();
    const forA = frames.find((f) => f.session === a.session)!;
    const parsed = JSON.parse(forA.frame) as { data: { players: unknown[] } };
    expect(parsed.data.players).toHaveLength(0);
  });
});

describe('safe spawn recovery', () => {
  it('falls back to the starter spawn for unknown maps and invalid coords', async () => {
    const { world, persistence } = makeWorld();
    const payload = ticketPayload();
    persistence.worldStates.set(payload.accountId, {
      mapId: 'deleted-map',
      x: 50,
      y: 50,
      facing: 's',
    });
    const a = await world.authenticate(new FakeSocket(), payload, T0);
    if (a.status !== 'ok') throw new Error('join failed');
    expect(a.session.mapId).toBe(gameConfig.world.starterMapId);
    expect(a.session.x).toBe(dawnrootCrossing.spawn.x);

    const payload2 = ticketPayload();
    persistence.worldStates.set(payload2.accountId, {
      mapId: dawnrootCrossing.id,
      x: Number.NaN,
      y: 1e12,
      facing: 's',
    });
    const b = await world.authenticate(new FakeSocket(), payload2, T0);
    if (b.status !== 'ok') throw new Error('join failed');
    expect(b.session.x).toBe(dawnrootCrossing.spawn.x);
    expect(b.session.y).toBe(dawnrootCrossing.spawn.y);
  });

  it('restores a valid persisted position', async () => {
    const { world, persistence } = makeWorld();
    const payload = ticketPayload();
    persistence.worldStates.set(payload.accountId, {
      mapId: dawnrootLodge.id,
      x: 100,
      y: 100,
      facing: 'w',
    });
    const a = await world.authenticate(new FakeSocket(), payload, T0);
    if (a.status !== 'ok') throw new Error('join failed');
    expect(a.session.mapId).toBe(dawnrootLodge.id);
    expect(a.session.x).toBe(100);
    expect(a.session.facing).toBe('w');
  });
});

describe('world-state persistence throttling', () => {
  it('does not write positions every tick', async () => {
    const { world, persistence } = makeWorld();
    const { session } = await join(world);
    const writes = () => persistence.worldStates.size;
    let now = T0;
    for (let seq = 1; seq <= 60; seq += 1) {
      now += 50;
      world.handleInput(session, { seq, ...idle, right: true }, now);
      world.tick(now);
    }
    // 3 seconds of movement, zero checkpoint writes (interval is 30s).
    expect(writes()).toBe(0);
    // After the checkpoint interval a single write lands.
    world.tick(T0 + 31_000);
    expect(writes()).toBe(1);
  });
});
