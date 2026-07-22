/**
 * Real-transport integration tests: an actual game server on an ephemeral
 * port, actual WebSocket clients, actual signed tickets — only persistence
 * is in-memory (fake mode), exactly like the local dev harness.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { gameConfig } from '@pokentara/config';
import { dawnrootCrossing } from '@pokentara/world-art/content';
import {
  encodeClientMessage,
  parseServerMessage,
  type ServerMessage,
  type ServerMessageType,
} from '@pokentara/realtime-protocol';
import { loadGameServerEnv } from '../env';
import { startGameServer, type RunningGameServer } from '../server';
import { MemoryPersistence } from '../world/persistence';
import { mintTestTicket, silentLogger } from './helpers';

let server: RunningGameServer;
let persistence: MemoryPersistence;
let url: string;

beforeAll(async () => {
  persistence = new MemoryPersistence();
  const env = loadGameServerEnv({
    POKENTARA_AUTH_MODE: 'fake',
    REALTIME_RECONNECT_GRACE_SECONDS: '2',
    CHANNEL_SWITCH_COOLDOWN_SECONDS: '1',
  });
  server = await startGameServer({ env, logger: silentLogger, persistence, port: 0 });
  url = `ws://127.0.0.1:${server.port}/realtime`;
});

afterAll(async () => {
  await server.close();
});

/** Thin test client: buffers every server message, promise-based waits. */
class TestClient {
  ws!: WebSocket;
  messages: ServerMessage[] = [];
  closed: Promise<{ code: number }>;
  private resolveClosed!: (v: { code: number }) => void;
  private waiters: Array<{
    predicate: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
  }> = [];

  constructor() {
    this.closed = new Promise((resolve) => {
      this.resolveClosed = resolve;
    });
  }

  async connect(origin?: string): Promise<void> {
    this.ws = new WebSocket(url, origin ? { headers: { origin } } : undefined);
    this.ws.on('message', (raw) => {
      const parsed = parseServerMessage(raw.toString());
      if (!parsed.ok) throw new Error(`unparseable server frame: ${raw.toString()}`);
      this.messages.push(parsed.message);
      for (const waiter of [...this.waiters]) {
        if (waiter.predicate(parsed.message)) {
          this.waiters.splice(this.waiters.indexOf(waiter), 1);
          waiter.resolve(parsed.message);
        }
      }
    });
    this.ws.on('close', (code) => this.resolveClosed({ code }));
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
  }

  send(frame: string): void {
    this.ws.send(frame);
  }

  async waitFor<T extends ServerMessageType>(
    type: T,
    predicate: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true,
    timeoutMs = 4000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const existing = this.messages.find(
      (m): m is Extract<ServerMessage, { type: T }> =>
        m.type === type && predicate(m as Extract<ServerMessage, { type: T }>),
    );
    if (existing) return existing;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), timeoutMs);
      this.waiters.push({
        predicate: (m) => m.type === type && predicate(m as Extract<ServerMessage, { type: T }>),
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m as Extract<ServerMessage, { type: T }>);
        },
      });
    });
  }

  close(code?: number): void {
    this.ws.close(code);
  }
}

async function joinPlayer(ticket?: string): Promise<{ client: TestClient; ticket: string }> {
  const minted = ticket ?? mintTestTicket().ticket;
  const client = new TestClient();
  await client.connect();
  client.send(encodeClientMessage('authenticate', { ticket: minted }));
  await client.waitFor('authenticated');
  await client.waitFor('initial_snapshot');
  client.send(encodeClientMessage('client_ready', {}));
  return { client, ticket: minted };
}

const idle = { up: false, down: false, left: false, right: false, run: false };

describe('realtime authentication', () => {
  it('a valid ticket authenticates exactly one socket', async () => {
    const { client, ticket } = await joinPlayer();
    const snapshot = await client.waitFor('initial_snapshot');
    expect(snapshot.data.mapId).toBe(gameConfig.world.starterMapId);
    expect(snapshot.data.channelId).toBeGreaterThanOrEqual(1);

    // The same ticket cannot authenticate a second socket (replay).
    const replay = new TestClient();
    await replay.connect();
    replay.send(encodeClientMessage('authenticate', { ticket }));
    const error = await replay.waitFor('protocol_error');
    expect(error.data.code).toBe('ticket-replayed');
    const closed = await replay.closed;
    expect(closed.code).toBe(4003);
    client.close(1000);
    await client.closed;
  });

  it('rejects a forged ticket', async () => {
    const client = new TestClient();
    await client.connect();
    client.send(
      encodeClientMessage('authenticate', { ticket: `${'a'.repeat(60)}.${'b'.repeat(43)}` }),
    );
    const error = await client.waitFor('protocol_error');
    expect(error.data.code).toBe('ticket-invalid');
    expect((await client.closed).code).toBe(4003);
  });

  it('rejects an expired ticket', async () => {
    const expired = mintTestTicket({ ttlSeconds: 1, nowMs: Date.now() - 10_000 });
    const client = new TestClient();
    await client.connect();
    client.send(encodeClientMessage('authenticate', { ticket: expired.ticket }));
    const error = await client.waitFor('protocol_error');
    expect(error.data.code).toBe('ticket-expired');
    expect((await client.closed).code).toBe(4003);
  });

  it('rejects messages before authentication', async () => {
    const client = new TestClient();
    await client.connect();
    client.send(encodeClientMessage('chat_send', { scope: 'world', text: 'hi' }));
    const error = await client.waitFor('protocol_error');
    expect(error.data.code).toBe('not-authenticated');
    client.close(1000);
    await client.closed;
  });

  it('rejects a browser origin that is not allowlisted', async () => {
    const client = new TestClient();
    await expect(client.connect('https://evil.example')).rejects.toThrow();
  });

  it('accepts an allowlisted browser origin', async () => {
    const client = new TestClient();
    await client.connect('http://localhost:4173');
    client.close(1000);
    await client.closed;
  });
});

describe('movement and visibility', () => {
  it('two players see each other and movement propagates authoritatively', async () => {
    const a = await joinPlayer();
    const b = await joinPlayer();

    // B appears to A through presence (or the next snapshot).
    await a.client.waitFor('player_joined');

    // A moves right for ~0.5s of simulated input.
    for (let seq = 1; seq <= 10; seq += 1) {
      a.client.send(encodeClientMessage('input', { seq, ...idle, right: true, run: true }));
      await new Promise((resolve) => setTimeout(resolve, 45));
    }

    const aAuth = await a.client.waitFor('authenticated');
    // A's own snapshot acknowledges processed input and a moved position.
    const spawnX = dawnrootSpawnX();
    const selfSnapshot = await a.client.waitFor(
      'world_snapshot',
      (m) => m.data.you.lastProcessedSeq >= 10,
    );
    expect(selfSnapshot.data.you.x).toBeGreaterThan(spawnX);

    // B sees A at the server-simulated position, moving.
    const remoteSnapshot = await b.client.waitFor('world_snapshot', (m) =>
      m.data.players.some((p) => p.publicId === aAuth.data.publicId && p.x > spawnX),
    );
    const remoteA = remoteSnapshot.data.players.find((p) => p.publicId === aAuth.data.publicId)!;
    expect(remoteA.username).toMatch(/^Player/);
    expect(remoteA.appearance.bodyVariant).toBe('traveler');

    // The distance traveled can never exceed run speed × wall time (with
    // generous scheduling slack) — speed hacks are structurally impossible.
    expect(remoteA.x - spawnX).toBeLessThanOrEqual(76 * 1.5);

    a.client.close(1000);
    b.client.close(1000);
    await Promise.all([a.client.closed, b.client.closed]);
  });

  it('input flooding does not produce super-speed', async () => {
    const a = await joinPlayer();
    const started = Date.now();
    // 300 inputs in a burst — a cheater trying to buy 15 seconds of motion.
    for (let seq = 1; seq <= 300; seq += 1) {
      a.client.send(encodeClientMessage('input', { seq, ...idle, right: true, run: true }));
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
    const snapshot = await a.client.waitFor('world_snapshot', (m) => m.data.you.x > 0);
    const wallSeconds = (Date.now() - started) / 1000;
    const maxHonestDistance = 76 * (wallSeconds + 0.6); // bucket burst allowance
    expect(snapshot.data.you.x - dawnrootSpawnX()).toBeLessThanOrEqual(maxHonestDistance);
    a.client.close(1000);
    await a.client.closed;
  });
});

describe('chat scopes', () => {
  it('world chat reaches the channel; nearby chat respects the radius', async () => {
    const a = await joinPlayer();
    const b = await joinPlayer();

    a.client.send(encodeClientMessage('chat_send', { scope: 'world', text: 'hello world scope' }));
    const worldMsgB = await b.client.waitFor(
      'chat_message',
      (m) => m.data.text === 'hello world scope',
    );
    expect(worldMsgB.data.scope).toBe('world');

    // Both players spawned at the same marker → within the nearby radius.
    a.client.send(encodeClientMessage('chat_send', { scope: 'nearby', text: 'psst nearby' }));
    const nearbyB = await b.client.waitFor('chat_message', (m) => m.data.text === 'psst nearby');
    expect(nearbyB.data.mapId).toBe(gameConfig.world.starterMapId);

    // Chat persisted through the server-only path.
    expect(
      persistence.chatMessages.filter((m) => m.text === 'hello world scope').length,
    ).toBeGreaterThanOrEqual(1);

    a.client.close(1000);
    b.client.close(1000);
    await Promise.all([a.client.closed, b.client.closed]);
  });

  it('enforces the chat rate limit server-side', async () => {
    const a = await joinPlayer();
    for (let i = 0; i < 8; i += 1) {
      a.client.send(
        encodeClientMessage('chat_send', { scope: 'world', text: `flood message ${i}` }),
      );
    }
    const rejected = await a.client.waitFor('chat_rejected');
    expect(rejected.data.reason).toBe('rate-limited');
    a.client.close(1000);
    await a.client.closed;
  });

  it('rejects malformed chat payloads without crashing the socket', async () => {
    const a = await joinPlayer();
    a.client.send(JSON.stringify({ v: 1, type: 'chat_send', data: { scope: 'world' } }));
    const error = await a.client.waitFor('protocol_error');
    expect(error.data.code).toBe('malformed-message');
    // Socket still works afterward.
    a.client.send(encodeClientMessage('ping', { t: 42 }));
    await a.client.waitFor('pong', (m) => m.data.t === 42);
    a.client.close(1000);
    await a.client.closed;
  });
});

describe('duplicate connections and reconnect', () => {
  it('a second tab replaces the first with an explicit reason', async () => {
    const first = await joinPlayer();
    const authenticated = await first.client.waitFor('authenticated');

    // Fresh ticket, same account.
    const accountId = `same-account-${Date.now()}`;
    // joinPlayer mints unique accounts; do this one manually for a shared id.
    const t1 = mintTestTicket({ accountId, publicId: 'pub-same', username: 'SameUser' });
    const c1 = new TestClient();
    await c1.connect();
    c1.send(encodeClientMessage('authenticate', { ticket: t1.ticket }));
    await c1.waitFor('authenticated');
    c1.send(encodeClientMessage('client_ready', {}));

    const t2 = mintTestTicket({ accountId, publicId: 'pub-same', username: 'SameUser' });
    const c2 = new TestClient();
    await c2.connect();
    c2.send(encodeClientMessage('authenticate', { ticket: t2.ticket }));
    await c2.waitFor('authenticated');

    await c1.waitFor('player_replaced');
    expect((await c1.closed).code).toBe(4001);

    // The new connection resumed the same world state.
    const snapshot = await c2.waitFor('initial_snapshot');
    expect(snapshot.data.resumed).toBe(true);

    expect(authenticated.data.publicId).not.toBe('pub-same');
    first.client.close(1000);
    c2.close(1000);
    await Promise.all([first.client.closed, c2.closed]);
  });

  it('an abrupt disconnect can reconnect within grace and restore state', async () => {
    const accountId = `reconnect-account-${Date.now()}`;
    const t1 = mintTestTicket({ accountId, publicId: 'pub-rec', username: 'Reconnector' });
    const c1 = new TestClient();
    await c1.connect();
    c1.send(encodeClientMessage('authenticate', { ticket: t1.ticket }));
    await c1.waitFor('authenticated');
    c1.send(encodeClientMessage('client_ready', {}));

    // Move somewhere distinctive.
    for (let seq = 1; seq <= 8; seq += 1) {
      c1.send(encodeClientMessage('input', { seq, ...idle, down: true, run: true }));
      await new Promise((resolve) => setTimeout(resolve, 45));
    }
    const before = await c1.waitFor('world_snapshot', (m) => m.data.you.lastProcessedSeq >= 8);

    // Abrupt close (no 1000): grace should hold the slot.
    c1.ws.terminate();

    const t2 = mintTestTicket({ accountId, publicId: 'pub-rec', username: 'Reconnector' });
    const c2 = new TestClient();
    await c2.connect();
    c2.send(encodeClientMessage('authenticate', { ticket: t2.ticket }));
    await c2.waitFor('authenticated');
    const snapshot = await c2.waitFor('initial_snapshot');
    expect(snapshot.data.resumed).toBe(true);
    expect(snapshot.data.x).toBeCloseTo(before.data.you.x, 1);
    expect(snapshot.data.y).toBeCloseTo(before.data.you.y, 1);

    c2.close(1000);
    await c2.closed;
  });
});

describe('map transitions over the wire', () => {
  it('authorizes the lodge door only when standing at it', async () => {
    const a = await joinPlayer();

    // Far from the door: denied.
    a.client.send(
      encodeClientMessage('map_transition_request', { transitionId: 'dawnroot-lodge-entry' }),
    );
    const denied = await a.client.waitFor('map_transition_denied');
    expect(['too-far', 'wrong-map']).toContain(denied.data.reason);

    a.client.close(1000);
    await a.client.closed;
  });

  it('rejects invented transition ids', async () => {
    const a = await joinPlayer();
    a.client.send(
      encodeClientMessage('map_transition_request', { transitionId: 'warp-to-admin-room' }),
    );
    const denied = await a.client.waitFor('map_transition_denied');
    expect(denied.data.reason).toBe('unknown-transition');
    a.client.close(1000);
    await a.client.closed;
  });
});

describe('channel state', () => {
  it('reports real channels and populations to connected players', async () => {
    const a = await joinPlayer();
    const state = await a.client.waitFor('channel_state');
    const current = state.data.channels.find((c) => c.id === state.data.currentChannelId)!;
    expect(current.population).toBeGreaterThanOrEqual(1);
    expect(current.capacity).toBe(40);
    a.client.close(1000);
    await a.client.closed;
  });

  it('rejects switching to an unknown channel over the wire', async () => {
    const a = await joinPlayer();
    a.client.send(encodeClientMessage('channel_switch_request', { channelId: 42 }));
    const failed = await a.client.waitFor('channel_switch_failed');
    expect(failed.data.reason).toBe('unknown-channel');
    a.client.close(1000);
    await a.client.closed;
  });
});

describe('protocol hygiene', () => {
  it('closes sockets that keep sending garbage', async () => {
    const client = new TestClient();
    await client.connect();
    for (let i = 0; i < 6; i += 1) {
      client.send('{broken json');
    }
    const closed = await client.closed;
    expect(closed.code).toBe(4000);
  });

  it('rejects protocol version mismatches fatally', async () => {
    const client = new TestClient();
    await client.connect();
    client.send(JSON.stringify({ v: 99, type: 'ping', data: { t: 1 } }));
    const error = await client.waitFor('protocol_error');
    expect(error.data.code).toBe('protocol-version-mismatch');
    expect((await client.closed).code).toBe(4000);
  });

  it('health endpoint reports realtime state without private data', async () => {
    const response = await fetch(`http://127.0.0.1:${server.port}/health`);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.status).toBe('ok');
    expect(body.protocolVersion).toBe(1);
    const realtime = body.realtime as Record<string, unknown>;
    expect(realtime).toHaveProperty('channels');
    expect(realtime).toHaveProperty('tick');
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('acct-');
    expect(raw).not.toContain('ticket');
  });
});

function dawnrootSpawnX(): number {
  return dawnrootCrossing.spawn.x;
}
