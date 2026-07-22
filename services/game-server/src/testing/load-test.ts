/**
 * DEVELOPMENT/TEST TOOL ONLY — synthetic multiplayer load testing.
 *
 * Starts a REAL fake-mode game server in-process on an ephemeral port and
 * drives it with N genuine WebSocket clients: real minted tickets (fake
 * shared secret), the real authenticate → initial_snapshot → client_ready
 * handshake, movement intent at the real client cadence, chat, reconnect
 * churn, channel switching and lodge transitions. Nothing is stubbed — the
 * numbers reported are the server's own /health metrics plus what the
 * clients actually observed on the wire.
 *
 * Usage:
 *   pnpm --filter @pokentara/service-game-server exec tsx src/testing/load-test.ts <scenario>
 *
 * Scenarios:
 *   forty       — 40 players in one Dawnroot channel, all moving + chat
 *   fortyone    — 41st player: full channel spills into a new channel
 *   eighty      — 80 players across two channels, all moving
 *   onetwenty   — 120 players across three channels, all moving
 *   churn       — 40 players with continuous disconnect/reconnect churn
 *   switching   — 60 players switching channels under movement load
 *   transitions — 40 players cycling through the lodge door
 *   all         — every scenario in sequence
 */
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { createLogger } from '@pokentara/observability';
import {
  encodeClientMessage,
  parseServerMessage,
  type ServerMessage,
} from '@pokentara/realtime-protocol';
import {
  FAKE_REALTIME_TICKET_SECRET,
  mintRealtimeTicket,
} from '@pokentara/realtime-protocol/ticket';
import { loadGameServerEnv } from '../env';
import { startGameServer, type RunningGameServer } from '../server';

const CHANNEL_CAPACITY = 40;
const INPUT_INTERVAL_MS = 50;
const RUN_SECONDS = Number(process.env.LOAD_TEST_RUN_SECONDS ?? 20);

const APPEARANCE = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
} as const;

interface ClientStats {
  snapshots: number;
  messages: number;
  bytes: number;
  chatMessages: number;
  rejections: number;
  protocolErrors: number;
  reconciliationSeqLag: number;
}

class SyntheticPlayer {
  ws: WebSocket | null = null;
  channelId = 0;
  mapId = '';
  x = 0;
  y = 0;
  seq = 0;
  ready = false;
  closed = false;
  readonly stats: ClientStats = {
    snapshots: 0,
    messages: 0,
    bytes: 0,
    chatMessages: 0,
    rejections: 0,
    protocolErrors: 0,
    reconciliationSeqLag: 0,
  };
  private inputTimer: NodeJS.Timeout | null = null;
  private direction = { up: false, down: false, left: false, right: true };
  private lastTurnAt = Date.now();

  constructor(
    readonly index: number,
    private readonly url: string,
    private readonly moving: boolean,
  ) {}

  ticket(): string {
    return mintRealtimeTicket(
      {
        accountId: `load-account-${this.index}`,
        publicId: `load-public-${this.index}`,
        username: `Loader${this.index}`,
        appearance: APPEARANCE,
        env: 'fake',
        ttlSeconds: 45,
      },
      FAKE_REALTIME_TICKET_SECRET,
    ).ticket;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timeout = setTimeout(
        () => reject(new Error(`client ${this.index} auth timeout`)),
        10_000,
      );
      ws.on('open', () => {
        ws.send(encodeClientMessage('authenticate', { ticket: this.ticket() }));
      });
      ws.on('message', (raw) => {
        const text = raw.toString();
        this.stats.messages += 1;
        this.stats.bytes += text.length;
        const parsed = parseServerMessage(text);
        if (!parsed.ok) return;
        this.onMessage(parsed.message);
        if (parsed.message.type === 'initial_snapshot') {
          clearTimeout(timeout);
          resolve();
        }
      });
      ws.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      ws.on('close', () => {
        this.stopInputs();
      });
    });
  }

  private onMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'initial_snapshot':
        this.channelId = message.data.channelId;
        this.mapId = message.data.mapId;
        this.x = message.data.x;
        this.y = message.data.y;
        this.seq = 0;
        this.ready = true;
        this.ws?.send(encodeClientMessage('client_ready', {}));
        if (this.moving) this.startInputs();
        break;
      case 'world_snapshot':
        this.stats.snapshots += 1;
        this.x = message.data.you.x;
        this.y = message.data.you.y;
        this.stats.reconciliationSeqLag = this.seq - message.data.you.lastProcessedSeq;
        break;
      case 'map_transition':
        this.mapId = message.data.mapId;
        this.x = message.data.x;
        this.y = message.data.y;
        break;
      case 'chat_message':
        this.stats.chatMessages += 1;
        break;
      case 'chat_rejected':
      case 'channel_switch_failed':
      case 'map_transition_denied':
        this.stats.rejections += 1;
        break;
      case 'protocol_error':
        this.stats.protocolErrors += 1;
        break;
      default:
        break;
    }
  }

  private startInputs(): void {
    if (this.inputTimer) return;
    this.inputTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      // Wander: turn to a random walkable direction every ~1.5s.
      if (Date.now() - this.lastTurnAt > 1200 + (this.index % 7) * 100) {
        this.lastTurnAt = Date.now();
        const pick = Math.floor(Math.random() * 4);
        this.direction = {
          up: pick === 0,
          down: pick === 1,
          left: pick === 2,
          right: pick === 3,
        };
      }
      this.seq += 1;
      this.ws.send(
        encodeClientMessage('input', {
          seq: this.seq,
          up: this.direction.up,
          down: this.direction.down,
          left: this.direction.left,
          right: this.direction.right,
          run: this.index % 3 === 0,
          sentAt: Date.now(),
        }),
      );
    }, INPUT_INTERVAL_MS);
  }

  stopInputs(): void {
    if (this.inputTimer) clearInterval(this.inputTimer);
    this.inputTimer = null;
  }

  sendChat(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(encodeClientMessage('chat_send', { scope: 'world', text }));
    }
  }

  requestSwitch(channelId: number): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(encodeClientMessage('channel_switch_request', { channelId }));
    }
  }

  requestTransition(transitionId: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(encodeClientMessage('map_transition_request', { transitionId }));
    }
  }

  close(): void {
    this.closed = true;
    this.stopInputs();
    this.ws?.close(1000, 'load-test-done');
  }

  /** Abrupt drop (no close frame) — exercises the reconnect grace path. */
  drop(): void {
    this.stopInputs();
    this.ws?.terminate();
  }
}

interface HealthReport {
  realtime: {
    connections: number;
    sessions: number;
    channels: Array<{ id: number; population: number; capacity: number }>;
    tick: { avgMs: number; p95Ms: number; maxMs: number; samples: number };
    tickOverruns: number;
    snapshot: { avgMs: number; p95Ms: number; maxMs: number; samples: number };
    eventLoopDelayP99Ms: number;
  };
}

async function fetchHealth(port: number): Promise<HealthReport> {
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  return (await response.json()) as HealthReport;
}

async function startServer(): Promise<RunningGameServer> {
  const env = loadGameServerEnv({
    POKENTARA_AUTH_MODE: 'fake',
    LOG_LEVEL: 'error',
    CHANNEL_CAPACITY: String(CHANNEL_CAPACITY),
    CHANNEL_SWITCH_COOLDOWN_SECONDS: '1',
    REALTIME_RECONNECT_GRACE_SECONDS: '3',
    CHAT_RATE_LIMIT_COUNT: '5',
    CHAT_RATE_LIMIT_WINDOW_SECONDS: '10',
  });
  const logger = createLogger({ service: 'game-server-load', level: 'error' });
  return startGameServer({ env, logger, port: 0 });
}

function summarize(players: SyntheticPlayer[]) {
  const total = players.reduce(
    (acc, player) => {
      acc.snapshots += player.stats.snapshots;
      acc.messages += player.stats.messages;
      acc.bytes += player.stats.bytes;
      acc.chat += player.stats.chatMessages;
      acc.rejections += player.stats.rejections;
      acc.protocolErrors += player.stats.protocolErrors;
      acc.maxSeqLag = Math.max(acc.maxSeqLag, player.stats.reconciliationSeqLag);
      return acc;
    },
    {
      snapshots: 0,
      messages: 0,
      bytes: 0,
      chat: 0,
      rejections: 0,
      protocolErrors: 0,
      maxSeqLag: 0,
    },
  );
  return total;
}

async function report(
  name: string,
  port: number,
  players: SyntheticPlayer[],
  extra: Record<string, unknown> = {},
): Promise<void> {
  const health = await fetchHealth(port);
  const totals = summarize(players);
  const memory = process.memoryUsage();
  console.log(`\n=== ${name} ===`);
  console.log(
    JSON.stringify(
      {
        channels: health.realtime.channels,
        connections: health.realtime.connections,
        tick: health.realtime.tick,
        tickOverruns: health.realtime.tickOverruns,
        snapshot: health.realtime.snapshot,
        eventLoopDelayP99Ms: health.realtime.eventLoopDelayP99Ms,
        clientTotals: {
          ...totals,
          outboundMBReceived: Math.round((totals.bytes / 1024 / 1024) * 100) / 100,
        },
        processMemoryMB: {
          rss: Math.round(memory.rss / 1024 / 1024),
          heapUsed: Math.round(memory.heapUsed / 1024 / 1024),
        },
        note: 'server and all synthetic clients share this process; memory covers both',
        ...extra,
      },
      null,
      2,
    ),
  );
}

async function connectMany(url: string, count: number, moving: boolean, offset = 0) {
  const players: SyntheticPlayer[] = [];
  // Staggered connects (batches of 10) — realistic joins, not a thundering herd.
  for (let start = 0; start < count; start += 10) {
    const batch = [];
    for (let i = start; i < Math.min(start + 10, count); i++) {
      const player = new SyntheticPlayer(offset + i, url, moving);
      players.push(player);
      batch.push(player.connect());
    }
    await Promise.all(batch);
    await sleep(50);
  }
  return players;
}

function assertOrThrow(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function scenarioPlayers(
  name: string,
  count: number,
  expectedChannels: number,
): Promise<void> {
  const server = await startServer();
  const url = `ws://127.0.0.1:${server.port}/realtime`;
  try {
    const players = await connectMany(url, count, true);
    // Moderate chat load: every 4th player says something every ~4s.
    const chatTimer = setInterval(() => {
      for (const player of players) {
        if (player.index % 4 === 0) {
          player.sendChat(`load chatter ${player.index} ${Date.now()}`);
        }
      }
    }, 4000);
    await sleep(RUN_SECONDS * 1000);
    clearInterval(chatTimer);

    const health = await fetchHealth(server.port);
    const populations = health.realtime.channels.map((c) => c.population);
    assertOrThrow(
      health.realtime.channels.length === expectedChannels,
      `${name}: expected ${expectedChannels} channels, got ${health.realtime.channels.length}`,
    );
    assertOrThrow(
      populations.every((p) => p <= CHANNEL_CAPACITY),
      `${name}: a channel exceeded capacity (${populations.join(',')})`,
    );
    assertOrThrow(
      populations.reduce((a, b) => a + b, 0) === count,
      `${name}: total population ${populations.reduce((a, b) => a + b, 0)} !== ${count}`,
    );
    const anyMoved = players.some((p) => p.stats.snapshots > 10);
    assertOrThrow(anyMoved, `${name}: players did not receive snapshots`);
    await report(name, server.port, players, { populations });
    for (const player of players) player.close();
    await sleep(300);
  } finally {
    await server.close();
  }
}

async function scenarioFortyOne(): Promise<void> {
  const server = await startServer();
  const url = `ws://127.0.0.1:${server.port}/realtime`;
  try {
    const players = await connectMany(url, 40, false);
    assertOrThrow(
      players.every((p) => p.channelId === 1),
      'fortyone: first 40 players must all land in channel 1',
    );
    const fortyFirst = new SyntheticPlayer(40, url, false);
    await fortyFirst.connect();
    players.push(fortyFirst);
    assertOrThrow(
      fortyFirst.channelId === 2,
      `fortyone: 41st player must open channel 2 (got ${fortyFirst.channelId})`,
    );
    const health = await fetchHealth(server.port);
    const channel1 = health.realtime.channels.find((c) => c.id === 1);
    assertOrThrow(
      channel1?.population === 40,
      `fortyone: channel 1 population must stay 40 (got ${channel1?.population})`,
    );
    await report('fortyone (capacity spillover)', server.port, players);
    for (const player of players) player.close();
    await sleep(300);
  } finally {
    await server.close();
  }
}

async function scenarioChurn(): Promise<void> {
  const server = await startServer();
  const url = `ws://127.0.0.1:${server.port}/realtime`;
  try {
    const players = await connectMany(url, 40, true);
    const deadline = Date.now() + RUN_SECONDS * 1000;
    let reconnects = 0;
    while (Date.now() < deadline) {
      // Abruptly drop two random players, then reconnect them (grace path).
      const victims = [
        players[Math.floor(Math.random() * players.length)]!,
        players[Math.floor(Math.random() * players.length)]!,
      ];
      for (const victim of victims) victim.drop();
      await sleep(500);
      for (const victim of victims) {
        await victim.connect();
        reconnects += 1;
      }
      await sleep(500);
    }
    const health = await fetchHealth(server.port);
    assertOrThrow(
      health.realtime.sessions === 40,
      `churn: expected 40 sessions after churn (got ${health.realtime.sessions})`,
    );
    await report('churn (drop + reconnect)', server.port, players, { reconnects });
    for (const player of players) player.close();
    await sleep(300);
  } finally {
    await server.close();
  }
}

async function scenarioSwitching(): Promise<void> {
  const server = await startServer();
  const url = `ws://127.0.0.1:${server.port}/realtime`;
  try {
    // 60 players: channel 1 fills (40), channel 2 gets 20 — room to switch.
    const players = await connectMany(url, 60, true);
    const deadline = Date.now() + RUN_SECONDS * 1000;
    let switchRequests = 0;
    while (Date.now() < deadline) {
      const player = players[Math.floor(Math.random() * players.length)]!;
      const target = player.channelId === 1 ? 2 : 1;
      player.requestSwitch(target);
      switchRequests += 1;
      await sleep(200);
    }
    await sleep(1000);
    const health = await fetchHealth(server.port);
    const populations = health.realtime.channels.map((c) => c.population);
    assertOrThrow(
      populations.every((p) => p <= CHANNEL_CAPACITY),
      `switching: capacity held under churn (${populations.join(',')})`,
    );
    assertOrThrow(
      populations.reduce((a, b) => a + b, 0) === 60,
      `switching: players lost during switching (${populations.join(',')})`,
    );
    await report('switching (server-enforced)', server.port, players, {
      switchRequests,
      populations,
    });
    for (const player of players) player.close();
    await sleep(300);
  } finally {
    await server.close();
  }
}

async function scenarioTransitions(): Promise<void> {
  const server = await startServer();
  const url = `ws://127.0.0.1:${server.port}/realtime`;
  try {
    // moving=false: this scenario steers every player itself along a
    // collider-safe waypoint route (the fountain blocks the straight line),
    // requesting each transition only when the server-authoritative
    // position is inside the door radius — exactly like a real client.
    const players = await connectMany(url, 40, false);
    const deadline = Date.now() + RUN_SECONDS * 1000;
    const DOOR = { x: 384, y: 182 };
    const EXIT = { x: 120, y: 168 };
    const WAYPOINTS = [
      { x: 430, y: 415 },
      { x: 430, y: 245 },
    ];
    const waypointIndex = new Map<SyntheticPlayer, number>();
    const lastRequestAt = new Map<SyntheticPlayer, number>();
    let lodgeEntries = 0;
    const seenInLodge = new Set<SyntheticPlayer>();

    const steer = (player: SyntheticPlayer, tx: number, ty: number) => {
      const dx = tx - player.x;
      const dy = ty - player.y;
      player.seq += 1;
      player.ws!.send(
        encodeClientMessage('input', {
          seq: player.seq,
          up: dy < -4,
          down: dy > 4,
          left: dx < -4,
          right: dx > 4,
          run: true,
          sentAt: Date.now(),
        }),
      );
    };
    const requestGate = (player: SyntheticPlayer): boolean => {
      const last = lastRequestAt.get(player) ?? 0;
      if (Date.now() - last < 600) return false;
      lastRequestAt.set(player, Date.now());
      return true;
    };

    const mover = setInterval(() => {
      for (const player of players) {
        if (!player.ws || player.ws.readyState !== WebSocket.OPEN) continue;
        if (player.mapId === 'dawnroot-crossing') {
          if (Math.hypot(DOOR.x - player.x, DOOR.y - player.y) <= 30) {
            if (requestGate(player)) player.requestTransition('dawnroot-lodge-entry');
            continue;
          }
          // North of the plaza obstacles: head straight for the door.
          if (player.y < 245) {
            steer(player, DOOR.x, DOOR.y + 14);
            continue;
          }
          let index = waypointIndex.get(player) ?? 0;
          while (
            index < WAYPOINTS.length &&
            Math.hypot(WAYPOINTS[index]!.x - player.x, WAYPOINTS[index]!.y - player.y) < 10
          ) {
            index += 1;
            waypointIndex.set(player, index);
          }
          const target = WAYPOINTS[Math.min(index, WAYPOINTS.length - 1)]!;
          steer(player, target.x, target.y);
        } else if (player.mapId === 'dawnroot-lodge') {
          if (!seenInLodge.has(player)) {
            seenInLodge.add(player);
            lodgeEntries += 1;
          }
          if (Math.hypot(EXIT.x - player.x, EXIT.y - player.y) <= 14) {
            if (requestGate(player)) player.requestTransition('dawnroot-lodge-exit');
          } else {
            steer(player, EXIT.x, EXIT.y);
          }
        }
      }
    }, INPUT_INTERVAL_MS);

    while (Date.now() < deadline) await sleep(250);
    clearInterval(mover);

    const inLodgeNow = players.filter((p) => p.mapId === 'dawnroot-lodge').length;
    assertOrThrow(lodgeEntries > 0, 'transitions: no player ever entered the lodge');
    await report('transitions (lodge cycling)', server.port, players, {
      playersThatEnteredLodge: lodgeEntries,
      inLodgeNow,
      onCrossingNow: players.length - inLodgeNow,
    });
    for (const player of players) player.close();
    await sleep(300);
  } finally {
    await server.close();
  }
}

const scenarios: Record<string, () => Promise<void>> = {
  forty: () => scenarioPlayers('forty (40 players, one channel)', 40, 1),
  fortyone: scenarioFortyOne,
  eighty: () => scenarioPlayers('eighty (80 players, two channels)', 80, 2),
  onetwenty: () => scenarioPlayers('onetwenty (120 players, three channels)', 120, 3),
  churn: scenarioChurn,
  switching: scenarioSwitching,
  transitions: scenarioTransitions,
};

const requested = process.argv[2] ?? 'forty';
const names = requested === 'all' ? Object.keys(scenarios) : [requested];

for (const name of names) {
  const scenario = scenarios[name];
  if (!scenario) {
    console.error(
      `Unknown scenario "${name}". Available: ${Object.keys(scenarios).join(', ')}, all`,
    );
    process.exit(1);
  }
  await scenario();
}
console.log('\nLoad test complete.');
process.exit(0);
