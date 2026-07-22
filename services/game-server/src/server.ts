/**
 * Game-server transport layer: HTTP health/readiness endpoints plus the
 * authenticated realtime WebSocket listener at /realtime.
 *
 * Responsibilities here are strictly transport-shaped — origin screening,
 * per-IP throttling, the authentication timeout, protocol validation and
 * dispatch, the fixed-tick and snapshot schedulers, idle sweeping and
 * clean shutdown. All world rules live in ./world/world.ts.
 *
 * Log redaction: tickets, signatures and secrets never appear in logs;
 * connections are identified by generated connection ids only.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { gameBrand, gameConfig } from '@pokentara/config';
import {
  CLOSE_CODES,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  encodeServerMessage,
  parseClientMessage,
} from '@pokentara/realtime-protocol';
import { verifyRealtimeTicket } from '@pokentara/realtime-protocol/ticket';
import type { Logger } from '@pokentara/observability';
import type { GameServerEnv, RealtimeEnv } from './env';
import { ConsumedTicketRegistry } from './world/tickets';
import { MemoryPersistence, type WorldPersistence } from './world/persistence';
import { World, type PlayerSession } from './world/world';

const IDLE_TIMEOUT_MS = 45_000;
const MAX_PROTOCOL_STRIKES = 5;
const MAX_TICK_CATCHUP = 5;
const METRICS_WINDOW = 600;

interface ConnectionState {
  socket: WebSocket;
  ip: string;
  session: PlayerSession | null;
  authTimer: NodeJS.Timeout | null;
  strikes: number;
  closed: boolean;
}

class DurationMetrics {
  private samples: number[] = [];
  private worst = 0;

  record(ms: number): void {
    this.samples.push(ms);
    if (ms > this.worst) this.worst = ms;
    if (this.samples.length > METRICS_WINDOW) this.samples.shift();
  }

  summary() {
    if (this.samples.length === 0) return { avgMs: 0, p95Ms: 0, maxMs: 0, samples: 0 };
    const sorted = [...this.samples].sort((a, b) => a - b);
    const avg = sorted.reduce((sum, v) => sum + v, 0) / sorted.length;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
    return {
      avgMs: Math.round(avg * 1000) / 1000,
      p95Ms: Math.round(p95 * 1000) / 1000,
      maxMs: Math.round(this.worst * 1000) / 1000,
      samples: sorted.length,
    };
  }
}

export interface StartGameServerOptions {
  env: GameServerEnv;
  logger: Logger;
  /** Injectable for tests and the hosted entry point. */
  persistence?: WorldPersistence;
  /** Port override (0 = ephemeral, used by integration tests). */
  port?: number;
}

export interface RunningGameServer {
  port: number;
  world: World | null;
  httpServer: Server;
  close(): Promise<void>;
}

export async function startGameServer(options: StartGameServerOptions): Promise<RunningGameServer> {
  const { env, logger } = options;
  const startedAt = Date.now();
  const realtime = env.realtime;
  const persistence = options.persistence ?? new MemoryPersistence();
  const world = realtime ? new World(worldConfigFrom(realtime), persistence, logger) : null;
  const tickets = new ConsumedTicketRegistry();
  const tickMetrics = new DurationMetrics();
  const snapshotMetrics = new DurationMetrics();
  let tickOverruns = 0;
  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();

  const connections = new Set<ConnectionState>();
  const ipCounts = new Map<string, number>();
  // Localhost harnesses and load tests legitimately open many sockets from
  // one address; hosted deployments keep the strict per-IP cap.
  const maxConnectionsPerIp = env.authMode === 'hosted' ? 30 : 10_000;

  const httpServer = createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/health' || req.url === '/ready')) {
      const stats = world ? world.stats() : null;
      const healthy = env.authMode === 'disabled' || world !== null;
      res.writeHead(healthy ? 200 : 503, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          status: healthy ? 'ok' : 'unavailable',
          service: 'game-server',
          game: gameBrand.name,
          phase: gameConfig.build.phase,
          version: gameConfig.build.version,
          protocolVersion: PROTOCOL_VERSION,
          authMode: env.authMode,
          realtime: stats
            ? {
                connections: stats.connectedPlayers,
                sessions: stats.sessions,
                channels: stats.channels,
                tick: tickMetrics.summary(),
                tickOverruns,
                snapshot: snapshotMetrics.summary(),
                eventLoopDelayP99Ms: Math.round(loopDelay.percentile(99) / 1e6),
                persistence: stats.persistence,
              }
            : null,
          uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found', message: 'Unknown route.' }));
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const timers: NodeJS.Timeout[] = [];

  if (realtime && world) {
    httpServer.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (request.url !== '/realtime') {
        socket.destroy();
        return;
      }
      // Browsers always send Origin; when present it must be allowlisted.
      // (Absent Origin means a non-browser client — the ticket is the gate.)
      const origin = request.headers.origin;
      if (origin && !realtime.allowedOrigins.includes(origin)) {
        logger.warn('upgrade rejected', { reason: 'origin' });
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      const ip = request.socket.remoteAddress ?? 'unknown';
      if ((ipCounts.get(ip) ?? 0) >= maxConnectionsPerIp) {
        logger.warn('upgrade rejected', { reason: 'ip-throttle' });
        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    });

    wss.on('connection', (ws: WebSocket, request: IncomingMessage) => {
      const ip = request.socket.remoteAddress ?? 'unknown';
      ipCounts.set(ip, (ipCounts.get(ip) ?? 0) + 1);
      const conn: ConnectionState = {
        socket: ws,
        ip,
        session: null,
        authTimer: null,
        strikes: 0,
        closed: false,
      };
      connections.add(conn);
      logger.info('connection accepted', { pending: connections.size });

      // Sockets that never authenticate are dropped on a short fuse.
      conn.authTimer = setTimeout(() => {
        if (!conn.session) {
          sendError(ws, 'auth-timeout', true);
          ws.close(CLOSE_CODES.authTimeout, 'authentication-timeout');
        }
      }, realtime.authTimeoutMs);

      ws.on('message', (raw, isBinary) => {
        if (isBinary) {
          strike(conn, 'malformed-message');
          return;
        }
        void handleFrame(conn, raw.toString());
      });

      ws.on('close', (code) => {
        if (conn.closed) return;
        conn.closed = true;
        connections.delete(conn);
        const count = ipCounts.get(ip) ?? 1;
        if (count <= 1) ipCounts.delete(ip);
        else ipCounts.set(ip, count - 1);
        if (conn.authTimer) clearTimeout(conn.authTimer);
        if (conn.session && conn.session.socket === ws) {
          world.handleDisconnect(conn.session, code === 1000, Date.now());
        }
        logger.info('connection closed', { code, authenticated: conn.session !== null });
      });

      ws.on('error', () => {
        // 'close' follows; nothing to do beyond preventing an unhandled error.
      });
    });

    async function handleFrame(conn: ConnectionState, raw: string): Promise<void> {
      const parsed = parseClientMessage(raw);
      if (!parsed.ok) {
        if (parsed.error === 'message-too-large' || parsed.error === 'protocol-version-mismatch') {
          sendError(conn.socket, parsed.error, true);
          conn.socket.close(CLOSE_CODES.protocolError, parsed.error);
          return;
        }
        strike(conn, parsed.error);
        return;
      }
      const message = parsed.message;
      const nowMs = Date.now();

      if (message.type === 'authenticate') {
        if (conn.session) {
          strike(conn, 'already-authenticated');
          return;
        }
        const verified = verifyRealtimeTicket(
          message.data.ticket,
          realtime!.ticketSecret,
          env.authMode === 'hosted' ? 'hosted' : 'fake',
          nowMs,
        );
        if (!verified.ok) {
          const code =
            verified.problem === 'expired'
              ? 'ticket-expired'
              : verified.problem === 'wrong-environment'
                ? 'ticket-invalid'
                : verified.problem === 'bad-signature'
                  ? 'ticket-invalid'
                  : 'ticket-invalid';
          logger.warn('authentication failed', { category: verified.problem });
          sendError(conn.socket, code, true);
          conn.socket.close(CLOSE_CODES.ticketRejected, code);
          return;
        }
        if (!tickets.consume(verified.payload.jti, verified.payload.exp, nowMs)) {
          logger.warn('authentication failed', { category: 'replay' });
          sendError(conn.socket, 'ticket-replayed', true);
          conn.socket.close(CLOSE_CODES.ticketRejected, 'ticket-replayed');
          return;
        }
        const outcome = await world!.authenticate(
          makeSocketLike(conn.socket),
          verified.payload,
          nowMs,
        );
        if (outcome.status === 'server-full') {
          sendError(conn.socket, 'internal-error', true);
          conn.socket.close(CLOSE_CODES.protocolError, 'server-full');
          return;
        }
        conn.session = outcome.session;
        if (conn.authTimer) {
          clearTimeout(conn.authTimer);
          conn.authTimer = null;
        }
        conn.socket.send(
          encodeServerMessage('authenticated', {
            protocolVersion: PROTOCOL_VERSION,
            publicId: outcome.session.publicId,
            username: outcome.session.username,
          }),
        );
        conn.socket.send(
          encodeServerMessage(
            'initial_snapshot',
            world!.initialSnapshotData(outcome.session, outcome.resumed),
          ),
        );
        // A resumed session was already synchronized once; re-arm presence
        // so snapshots and broadcasts resume without waiting for ready.
        if (outcome.resumed && outcome.session.ready) {
          outcome.session.lastActivityAtMs = nowMs;
        }
        return;
      }

      if (!conn.session) {
        strike(conn, 'not-authenticated');
        return;
      }
      const session = conn.session;

      switch (message.type) {
        case 'client_ready':
          world!.markReady(session, nowMs);
          break;
        case 'input':
          world!.handleInput(session, message.data, nowMs);
          break;
        case 'chat_send':
          world!.handleChat(session, message.data.scope, message.data.text, nowMs);
          break;
        case 'map_transition_request':
          world!.handleMapTransition(session, message.data.transitionId, nowMs);
          break;
        case 'channel_switch_request':
          world!.handleChannelSwitch(session, message.data.channelId, nowMs);
          break;
        case 'ping':
          session.lastActivityAtMs = nowMs;
          conn.socket.send(encodeServerMessage('pong', { t: message.data.t }));
          break;
      }
    }

    function strike(conn: ConnectionState, code: string): void {
      conn.strikes += 1;
      sendError(conn.socket, code, conn.strikes >= MAX_PROTOCOL_STRIKES);
      logger.warn('protocol error', { category: code, strikes: conn.strikes });
      if (conn.strikes >= MAX_PROTOCOL_STRIKES) {
        conn.socket.close(CLOSE_CODES.protocolError, 'too-many-protocol-errors');
      }
    }

    // ---- fixed-tick simulation with drift-resistant accumulator ---------
    const tickStepMs = 1000 / realtime.tickRate;
    let lastTickTime = performance.now();
    let accumulator = 0;
    timers.push(
      setInterval(() => {
        const now = performance.now();
        accumulator += now - lastTickTime;
        lastTickTime = now;
        let steps = 0;
        while (accumulator >= tickStepMs && steps < MAX_TICK_CATCHUP) {
          const started = performance.now();
          world!.tick(Date.now());
          tickMetrics.record(performance.now() - started);
          accumulator -= tickStepMs;
          steps += 1;
        }
        if (accumulator >= tickStepMs) {
          // Catch-up cap hit: drop the remainder instead of spiraling.
          tickOverruns += 1;
          accumulator = 0;
          logger.warn('tick overrun', { dropped: true });
        }
      }, tickStepMs),
    );

    // ---- snapshot broadcast ----------------------------------------------
    timers.push(
      setInterval(() => {
        const started = performance.now();
        for (const { session, frame } of world!.buildSnapshotFrames()) {
          if (session.socket && session.connected) {
            try {
              session.socket.send(frame);
            } catch {
              // Socket died mid-broadcast; the close handler cleans up.
            }
          }
        }
        snapshotMetrics.record(performance.now() - started);
      }, 1000 / realtime.snapshotRate),
    );

    // ---- housekeeping ------------------------------------------------------
    timers.push(
      setInterval(() => {
        const nowMs = Date.now();
        world!.sweepGrace(nowMs);
        world!.sweepChannels(nowMs);
        tickets.sweep(nowMs);
        for (const conn of connections) {
          const session = conn.session;
          if (session && session.connected && nowMs - session.lastActivityAtMs > IDLE_TIMEOUT_MS) {
            sendError(conn.socket, 'auth-timeout', true);
            conn.socket.close(CLOSE_CODES.idleTimeout, 'idle-timeout');
          }
        }
      }, 1000),
    );
  }

  function sendError(socket: WebSocket, code: string, fatal: boolean): void {
    try {
      socket.send(encodeServerMessage('protocol_error', { code, fatal }));
    } catch {
      // Socket already closed.
    }
  }

  function makeSocketLike(socket: WebSocket) {
    return {
      send: (frame: string) => socket.send(frame),
      close: (code: number, reason?: string) => socket.close(code, reason),
    };
  }

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(options.port ?? env.port, () => {
      httpServer.removeListener('error', reject);
      resolve();
    });
  });
  const address = httpServer.address();
  const port = typeof address === 'object' && address ? address.port : env.port;
  logger.info('game-server listening', { port, authMode: env.authMode });

  return {
    port,
    world,
    httpServer,
    async close() {
      for (const timer of timers) clearInterval(timer);
      loopDelay.disable();
      if (world) {
        world.saveAll(Date.now());
      }
      for (const conn of connections) {
        try {
          conn.socket.close(CLOSE_CODES.serverShutdown, 'server-shutdown');
        } catch {
          // Ignore double-close races during shutdown.
        }
      }
      wss.close();
      await persistence.flush();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
        setTimeout(resolve, 2000).unref();
      });
    },
  };
}

function worldConfigFrom(realtime: RealtimeEnv) {
  return {
    channelCapacity: realtime.channelCapacity,
    maxChannels: realtime.maxChannels,
    channelSwitchCooldownMs: realtime.channelSwitchCooldownMs,
    channelEmptyTtlMs: realtime.channelEmptyTtlMs,
    reconnectGraceMs: realtime.reconnectGraceMs,
    inputRatePerSecond: realtime.inputRatePerSecond,
    chatRateLimitCount: realtime.chatRateLimitCount,
    chatRateLimitWindowMs: realtime.chatRateLimitWindowMs,
    chatNearbyRadius: realtime.chatNearbyRadius,
  };
}
