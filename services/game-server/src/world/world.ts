/**
 * The authoritative Pokentara world: sessions, channels, fixed-tick
 * movement simulation, presence, chat and map transitions.
 *
 * Ownership rules (Phase 3):
 *  - This class owns ALL live state. Supabase only ever sees durable
 *    checkpoints written through the persistence seam.
 *  - Clients send movement INTENT; position is only ever computed here,
 *    through the same shared stepPlayerMovement the client predicts with.
 *  - Channel capacity (40) is enforced here, atomically — JavaScript's
 *    single-threaded execution makes each join's check-and-insert
 *    indivisible.
 *  - Everything broadcast to other players goes through buildRemoteState,
 *    which only knows public fields: no wallet, no account UUID, no session
 *    data has a field to leak through.
 *
 * The class is deliberately transport-free (sessions hold a SocketLike);
 * unit and integration tests drive it with fake sockets and a fake clock.
 */
import { randomUUID } from 'node:crypto';
import { gameConfig } from '@pokentara/config';
import type { Direction8, Rect } from '@pokentara/game-core';
import { resolveSpawn } from '@pokentara/game-core';
import type { MapContent } from '@pokentara/world-art/content';
import {
  allColliders,
  getMapById,
  mapTransitions,
  worldHeightPx,
  worldMaps,
  worldWidthPx,
} from '@pokentara/world-art/content';
import {
  CLOSE_CODES,
  INPUT_STEP_SECONDS,
  PROTOCOL_VERSION,
  chatDuplicateKey,
  encodeServerMessage,
  stepPlayerMovement,
  validateChatText,
  type ChannelSummary,
  type ChatMessagePayload,
  type ChatScope,
  type MovementIntent,
  type RemotePlayerState,
  type ServerMessageType,
  type serverMessageSchemas,
} from '@pokentara/realtime-protocol';
import type { RealtimeTicketPayload } from '@pokentara/realtime-protocol/ticket';
import type { Logger } from '@pokentara/observability';
import type { StoredWorldState, WorldPersistence } from './persistence';
import type { z } from 'zod';

export interface SocketLike {
  send(frame: string): void;
  close(code: number, reason?: string): void;
}

export interface WorldConfig {
  channelCapacity: number;
  maxChannels: number;
  channelSwitchCooldownMs: number;
  channelEmptyTtlMs: number;
  reconnectGraceMs: number;
  inputRatePerSecond: number;
  chatRateLimitCount: number;
  chatRateLimitWindowMs: number;
  chatNearbyRadius: number;
}

interface QueuedInput {
  seq: number;
  intent: MovementIntent;
}

export interface PlayerSession {
  readonly accountId: string;
  readonly publicId: string;
  readonly username: string;
  readonly appearance: RealtimeTicketPayload['appearance'];
  connectionId: string;
  socket: SocketLike | null;
  connected: boolean;
  /** True after client_ready — presence exists only from this point. */
  ready: boolean;
  channelId: number;
  mapId: string;
  x: number;
  y: number;
  facing: Direction8;
  moving: boolean;
  running: boolean;
  /** Sequence tracking is per-connection; reset on every socket attach. */
  lastReceivedSeq: number;
  lastProcessedSeq: number;
  pendingInputs: QueuedInput[];
  /** Token bucket for input-rate enforcement. */
  inputTokens: number;
  inputRefilledAtMs: number;
  droppedInputs: number;
  /** Chat rate limiting. */
  chatTimestamps: number[];
  chatViolations: number[];
  chatCooldownUntilMs: number;
  lastChatKey: string | null;
  lastChatAtMs: number;
  /** Future admin hook — never set by any Phase 3 flow. */
  muted: boolean;
  lastSwitchAtMs: number;
  transitionBusyUntilMs: number;
  graceDeadlineMs: number | null;
  lastActivityAtMs: number;
  /** Persistence throttling. */
  lastSavedAtMs: number;
  lastSavedX: number;
  lastSavedY: number;
}

interface ChannelRecord {
  id: number;
  accounts: Set<string>;
  emptySinceMs: number | null;
  chatHistory: ChatMessagePayload[];
}

interface MapRuntime {
  content: MapContent;
  colliders: readonly Rect[];
  bounds: Rect;
}

export type AuthenticateOutcome =
  { status: 'ok'; session: PlayerSession; resumed: boolean } | { status: 'server-full' };

const CHAT_HISTORY_LIMIT = 50;
const INPUT_BUCKET_CAPACITY = 10;
const MAX_INPUTS_PER_TICK = 10;
const MAX_PENDING_INPUTS = 40;
const DOOR_PROXIMITY_SLACK_PX = 12;
const TRANSITION_BUSY_MS = 400;
const DUPLICATE_CHAT_WINDOW_MS = 5000;
const CHAT_VIOLATION_WINDOW_MS = 60_000;
const CHAT_VIOLATION_COOLDOWN_MS = 30_000;
const CHAT_VIOLATIONS_BEFORE_COOLDOWN = 3;
const CHECKPOINT_INTERVAL_MS = 30_000;
const CHECKPOINT_MIN_GAP_MS = 25_000;

const speeds = {
  walkSpeed: gameConfig.movement.walkSpeed,
  runSpeed: gameConfig.movement.runSpeed,
  directionHysteresisDeg: gameConfig.movement.directionHysteresisDeg,
};

export class World {
  private readonly sessions = new Map<string, PlayerSession>();
  private readonly channels = new Map<number, ChannelRecord>();
  private readonly maps = new Map<string, MapRuntime>();
  private tickCount = 0;
  private lastCheckpointAtMs = 0;

  constructor(
    private readonly config: WorldConfig,
    private readonly persistence: WorldPersistence,
    private readonly logger: Logger,
  ) {
    for (const map of worldMaps) {
      this.maps.set(map.id, {
        content: map,
        colliders: allColliders(map),
        bounds: { x: 0, y: 0, w: worldWidthPx(map), h: worldHeightPx(map) },
      });
    }
    // The default channel always exists.
    this.channels.set(1, { id: 1, accounts: new Set(), emptySinceMs: null, chatHistory: [] });
  }

  // ------------------------------------------------------------------ utils

  private send<K extends ServerMessageType>(
    session: PlayerSession,
    type: K,
    data: z.infer<(typeof serverMessageSchemas)[K]>,
  ): void {
    if (!session.socket || !session.connected) return;
    try {
      session.socket.send(encodeServerMessage(type, data));
    } catch {
      this.logger.warn('send failed', { connection: session.connectionId, type });
    }
  }

  private buildRemoteState(session: PlayerSession): RemotePlayerState {
    return {
      publicId: session.publicId,
      username: session.username,
      appearance: session.appearance,
      x: session.x,
      y: session.y,
      facing: session.facing,
      moving: session.moving,
      running: session.running,
    };
  }

  /** Ready sessions in a channel, optionally restricted to one map. */
  private *presentSessions(channelId: number, mapId?: string): Iterable<PlayerSession> {
    const channel = this.channels.get(channelId);
    if (!channel) return;
    for (const accountId of channel.accounts) {
      const session = this.sessions.get(accountId);
      if (!session || !session.ready) continue;
      if (mapId !== undefined && session.mapId !== mapId) continue;
      yield session;
    }
  }

  private broadcastToMap<K extends ServerMessageType>(
    channelId: number,
    mapId: string,
    type: K,
    data: z.infer<(typeof serverMessageSchemas)[K]>,
    excludeAccountId?: string,
  ): void {
    for (const session of this.presentSessions(channelId, mapId)) {
      if (session.accountId === excludeAccountId) continue;
      this.send(session, type, data);
    }
  }

  private channelSummaries(): ChannelSummary[] {
    const summaries: ChannelSummary[] = [];
    for (const channel of [...this.channels.values()].sort((a, b) => a.id - b.id)) {
      summaries.push({
        id: channel.id,
        population: channel.accounts.size,
        capacity: this.config.channelCapacity,
      });
    }
    return summaries;
  }

  private switchCooldownRemaining(session: PlayerSession, nowMs: number): number {
    const elapsed = nowMs - session.lastSwitchAtMs;
    return Math.max(0, this.config.channelSwitchCooldownMs - elapsed);
  }

  /** Broadcast the real channel list to every connected player. */
  private broadcastChannelState(nowMs: number): void {
    const channels = this.channelSummaries();
    for (const session of this.sessions.values()) {
      if (!session.ready || !session.connected) continue;
      this.send(session, 'channel_state', {
        channels,
        currentChannelId: session.channelId,
        switchCooldownMs: this.switchCooldownRemaining(session, nowMs),
      });
    }
  }

  private mapRuntime(mapId: string): MapRuntime {
    const runtime = this.maps.get(mapId);
    if (runtime) return runtime;
    // Defensive: sessions can only ever hold registry map ids, but a safe
    // fallback beats a crash if content changes underneath a stale save.
    const fallback = this.maps.get(gameConfig.world.starterMapId);
    if (!fallback) throw new Error('world content missing starter map');
    return fallback;
  }

  private defaultSpawnState(): StoredWorldState {
    const starter = this.mapRuntime(gameConfig.world.starterMapId);
    return {
      mapId: starter.content.id,
      x: starter.content.spawn.x,
      y: starter.content.spawn.y,
      facing: 's',
    };
  }

  /** Safe-spawn recovery: any invalid persisted field falls back wholesale. */
  private sanitizeStoredState(stored: StoredWorldState | null): StoredWorldState {
    const fallback = this.defaultSpawnState();
    if (!stored) return fallback;
    const runtime = this.maps.get(stored.mapId);
    if (!runtime) return fallback;
    if (!Number.isFinite(stored.x) || !Number.isFinite(stored.y)) return fallback;
    const { bounds } = runtime;
    if (
      stored.x < bounds.x ||
      stored.x > bounds.x + bounds.w ||
      stored.y < bounds.y ||
      stored.y > bounds.y + bounds.h
    ) {
      return fallback;
    }
    const validFacings: readonly Direction8[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
    const facing = validFacings.includes(stored.facing) ? stored.facing : 's';
    return { mapId: stored.mapId, x: stored.x, y: stored.y, facing };
  }

  // ------------------------------------------------------------- channels

  /** Lowest-numbered channel with a free slot; creates one when all full. */
  private assignChannel(): ChannelRecord | null {
    const sorted = [...this.channels.values()].sort((a, b) => a.id - b.id);
    for (const channel of sorted) {
      if (channel.accounts.size < this.config.channelCapacity) return channel;
    }
    if (this.channels.size >= this.config.maxChannels) return null;
    let id = 1;
    while (this.channels.has(id)) id += 1;
    const channel: ChannelRecord = {
      id,
      accounts: new Set(),
      emptySinceMs: null,
      chatHistory: [],
    };
    this.channels.set(id, channel);
    this.logger.info('channel created', { channel: id });
    return channel;
  }

  private noteChannelOccupancy(channel: ChannelRecord, nowMs: number): void {
    channel.emptySinceMs = channel.accounts.size === 0 ? nowMs : null;
  }

  /** Remove long-empty temporary channels; channel 1 always survives. */
  sweepChannels(nowMs: number): void {
    for (const channel of this.channels.values()) {
      if (channel.id === 1) continue;
      if (channel.accounts.size > 0) continue;
      if (channel.emptySinceMs === null) {
        channel.emptySinceMs = nowMs;
        continue;
      }
      if (nowMs - channel.emptySinceMs >= this.config.channelEmptyTtlMs) {
        this.channels.delete(channel.id);
        this.logger.info('channel removed', { channel: channel.id });
      }
    }
  }

  // -------------------------------------------------------- authentication

  /**
   * Attach an authenticated socket for a verified, consumed ticket.
   * Handles the three shapes: fresh join, reconnect inside grace, and the
   * newest-connection-replaces-oldest duplicate policy.
   */
  async authenticate(
    socket: SocketLike,
    payload: RealtimeTicketPayload,
    nowMs: number = Date.now(),
  ): Promise<AuthenticateOutcome> {
    const existing = this.sessions.get(payload.accountId);
    if (existing) {
      return { status: 'ok', session: this.adoptSession(existing, socket, nowMs), resumed: true };
    }

    const stored = this.sanitizeStoredState(
      await this.persistence.loadWorldState(payload.accountId),
    );

    // Re-check after the await: a concurrent authenticate for the same
    // account may have created the session while we loaded.
    const raced = this.sessions.get(payload.accountId);
    if (raced) {
      return { status: 'ok', session: this.adoptSession(raced, socket, nowMs), resumed: true };
    }

    const channel = this.assignChannel();
    if (!channel) return { status: 'server-full' };

    const session: PlayerSession = {
      accountId: payload.accountId,
      publicId: payload.publicId,
      username: payload.username,
      appearance: payload.appearance,
      connectionId: randomUUID(),
      socket,
      connected: true,
      ready: false,
      channelId: channel.id,
      mapId: stored.mapId,
      x: stored.x,
      y: stored.y,
      facing: stored.facing,
      moving: false,
      running: false,
      lastReceivedSeq: 0,
      lastProcessedSeq: 0,
      pendingInputs: [],
      inputTokens: INPUT_BUCKET_CAPACITY,
      inputRefilledAtMs: nowMs,
      droppedInputs: 0,
      chatTimestamps: [],
      chatViolations: [],
      chatCooldownUntilMs: 0,
      lastChatKey: null,
      lastChatAtMs: 0,
      muted: false,
      lastSwitchAtMs: 0,
      transitionBusyUntilMs: 0,
      graceDeadlineMs: null,
      lastActivityAtMs: nowMs,
      lastSavedAtMs: nowMs,
      lastSavedX: stored.x,
      lastSavedY: stored.y,
    };
    this.sessions.set(payload.accountId, session);
    channel.accounts.add(payload.accountId);
    this.noteChannelOccupancy(channel, nowMs);
    this.logger.info('session created', {
      connection: session.connectionId,
      channel: channel.id,
      map: session.mapId,
    });
    return { status: 'ok', session, resumed: false };
  }

  /**
   * Newest-connection-replaces-oldest AND reconnect-inside-grace: both
   * swap the socket into the existing session so the avatar, channel slot
   * and authoritative position carry over without a leave/join flicker.
   */
  private adoptSession(session: PlayerSession, socket: SocketLike, nowMs: number): PlayerSession {
    if (session.socket && session.connected) {
      this.send(session, 'player_replaced', {});
      try {
        session.socket.close(CLOSE_CODES.replaced, 'replaced-by-newer-connection');
      } catch {
        // Socket already dying; nothing to do.
      }
      this.logger.info('connection replaced', { connection: session.connectionId });
    }
    session.socket = socket;
    session.connected = true;
    session.connectionId = randomUUID();
    session.graceDeadlineMs = null;
    // Sequence tracking is per-connection: the new client starts at seq 1.
    session.lastReceivedSeq = 0;
    session.lastProcessedSeq = 0;
    session.pendingInputs = [];
    session.inputTokens = INPUT_BUCKET_CAPACITY;
    session.inputRefilledAtMs = nowMs;
    session.lastActivityAtMs = nowMs;
    session.moving = false;
    session.running = false;
    return session;
  }

  /** The initial snapshot for a session (fresh join, resume or switch). */
  initialSnapshotData(session: PlayerSession, resumed: boolean) {
    const channel = this.channels.get(session.channelId);
    const players: RemotePlayerState[] = [];
    for (const other of this.presentSessions(session.channelId, session.mapId)) {
      if (other.accountId === session.accountId) continue;
      players.push(this.buildRemoteState(other));
    }
    return {
      channelId: session.channelId,
      mapId: session.mapId,
      x: session.x,
      y: session.y,
      facing: session.facing,
      players,
      channels: this.channelSummaries(),
      chatHistory: channel ? [...channel.chatHistory] : [],
      resumed,
    };
  }

  /** client_ready: the join broadcast happens only after synchronization. */
  markReady(session: PlayerSession, nowMs: number): void {
    const wasReady = session.ready;
    session.ready = true;
    session.lastActivityAtMs = nowMs;
    if (!wasReady) {
      this.broadcastToMap(
        session.channelId,
        session.mapId,
        'player_joined',
        { player: this.buildRemoteState(session) },
        session.accountId,
      );
      this.broadcastChannelState(nowMs);
    }
  }

  // ---------------------------------------------------------------- input

  handleInput(
    session: PlayerSession,
    input: { seq: number } & MovementIntent,
    nowMs: number,
  ): void {
    session.lastActivityAtMs = nowMs;
    // Stale or duplicated sequences are dropped silently (metric only).
    if (input.seq <= session.lastReceivedSeq) {
      session.droppedInputs += 1;
      return;
    }
    // Token bucket: bounds how much simulated time a client can buy per
    // real second, which is what makes speed hacks impossible even with
    // input flooding.
    const elapsed = (nowMs - session.inputRefilledAtMs) / 1000;
    session.inputTokens = Math.min(
      INPUT_BUCKET_CAPACITY,
      session.inputTokens + elapsed * this.config.inputRatePerSecond,
    );
    session.inputRefilledAtMs = nowMs;
    if (session.inputTokens < 1) {
      session.droppedInputs += 1;
      return;
    }
    session.inputTokens -= 1;
    session.lastReceivedSeq = input.seq;
    if (session.pendingInputs.length >= MAX_PENDING_INPUTS) {
      session.droppedInputs += 1;
      return;
    }
    session.pendingInputs.push({
      seq: input.seq,
      intent: {
        up: input.up,
        down: input.down,
        left: input.left,
        right: input.right,
        run: input.run,
      },
    });
  }

  /** One fixed simulation tick: apply queued movement for every session. */
  tick(nowMs: number): void {
    this.tickCount += 1;
    for (const session of this.sessions.values()) {
      if (session.pendingInputs.length === 0) continue;
      const runtime = this.mapRuntime(session.mapId);
      let processed = 0;
      while (session.pendingInputs.length > 0 && processed < MAX_INPUTS_PER_TICK) {
        const queued = session.pendingInputs.shift()!;
        const result = stepPlayerMovement(
          { x: session.x, y: session.y, facing: session.facing },
          queued.intent,
          INPUT_STEP_SECONDS,
          runtime.colliders,
          runtime.bounds,
          speeds,
        );
        session.x = result.x;
        session.y = result.y;
        session.facing = result.facing;
        session.moving = result.moving;
        session.running = result.moving && queued.intent.run;
        session.lastProcessedSeq = queued.seq;
        processed += 1;
      }
    }
    this.maybeCheckpoint(nowMs);
  }

  get currentTick(): number {
    return this.tickCount;
  }

  /** Build one world_snapshot frame per ready session, map-scoped. */
  buildSnapshotFrames(): Array<{ session: PlayerSession; frame: string }> {
    const frames: Array<{ session: PlayerSession; frame: string }> = [];
    for (const channel of this.channels.values()) {
      // Group present sessions by map once per channel.
      const byMap = new Map<string, PlayerSession[]>();
      for (const session of this.presentSessions(channel.id)) {
        const list = byMap.get(session.mapId);
        if (list) list.push(session);
        else byMap.set(session.mapId, [session]);
      }
      for (const sessionsOnMap of byMap.values()) {
        for (const recipient of sessionsOnMap) {
          if (!recipient.connected || !recipient.socket) continue;
          const players: RemotePlayerState[] = [];
          for (const other of sessionsOnMap) {
            if (other.accountId === recipient.accountId) continue;
            players.push(this.buildRemoteState(other));
          }
          frames.push({
            session: recipient,
            frame: encodeServerMessage('world_snapshot', {
              tick: this.tickCount,
              you: {
                x: recipient.x,
                y: recipient.y,
                facing: recipient.facing,
                lastProcessedSeq: recipient.lastProcessedSeq,
              },
              players,
            }),
          });
        }
      }
    }
    return frames;
  }

  // ----------------------------------------------------------------- chat

  handleChat(session: PlayerSession, scope: ChatScope, rawText: string, nowMs: number): void {
    session.lastActivityAtMs = nowMs;
    if (session.muted) {
      this.send(session, 'chat_rejected', { reason: 'muted' });
      return;
    }
    const validated = validateChatText(rawText);
    if (!validated.ok) {
      this.send(session, 'chat_rejected', {
        reason: validated.reason ?? 'empty',
      });
      return;
    }

    if (nowMs < session.chatCooldownUntilMs) {
      this.send(session, 'chat_rejected', {
        reason: 'rate-limited',
        retryAfterMs: session.chatCooldownUntilMs - nowMs,
      });
      return;
    }

    // Sliding-window rate limit.
    session.chatTimestamps = session.chatTimestamps.filter(
      (t) => nowMs - t < this.config.chatRateLimitWindowMs,
    );
    if (session.chatTimestamps.length >= this.config.chatRateLimitCount) {
      const oldest = session.chatTimestamps[0]!;
      session.chatViolations = session.chatViolations.filter(
        (t) => nowMs - t < CHAT_VIOLATION_WINDOW_MS,
      );
      session.chatViolations.push(nowMs);
      if (session.chatViolations.length >= CHAT_VIOLATIONS_BEFORE_COOLDOWN) {
        session.chatCooldownUntilMs = nowMs + CHAT_VIOLATION_COOLDOWN_MS;
        this.logger.info('chat cooldown applied', { connection: session.connectionId });
      }
      this.send(session, 'chat_rejected', {
        reason: 'rate-limited',
        retryAfterMs: Math.max(0, this.config.chatRateLimitWindowMs - (nowMs - oldest)),
      });
      return;
    }

    // Duplicate-message throttle.
    const key = chatDuplicateKey(validated.text);
    if (session.lastChatKey === key && nowMs - session.lastChatAtMs < DUPLICATE_CHAT_WINDOW_MS) {
      this.send(session, 'chat_rejected', { reason: 'duplicate' });
      return;
    }

    session.chatTimestamps.push(nowMs);
    session.lastChatKey = key;
    session.lastChatAtMs = nowMs;

    const message: ChatMessagePayload = {
      id: randomUUID(),
      scope,
      channelId: session.channelId,
      mapId: scope === 'nearby' ? session.mapId : null,
      publicId: session.publicId,
      username: session.username,
      text: validated.text,
      at: nowMs,
    };

    if (scope === 'world') {
      const channel = this.channels.get(session.channelId);
      if (channel) {
        channel.chatHistory.push(message);
        if (channel.chatHistory.length > CHAT_HISTORY_LIMIT) channel.chatHistory.shift();
      }
      for (const recipient of this.presentSessions(session.channelId)) {
        this.send(recipient, 'chat_message', message);
      }
    } else {
      // Nearby: recipient eligibility is computed HERE, never client-side.
      const radius = this.config.chatNearbyRadius;
      for (const recipient of this.presentSessions(session.channelId, session.mapId)) {
        const distance = Math.hypot(recipient.x - session.x, recipient.y - session.y);
        if (distance <= radius) this.send(recipient, 'chat_message', message);
      }
    }

    this.persistence.saveChatMessage({ ...message, accountId: session.accountId });
  }

  // ------------------------------------------------------- map transitions

  handleMapTransition(session: PlayerSession, transitionId: string, nowMs: number): void {
    session.lastActivityAtMs = nowMs;
    if (!session.ready) {
      this.send(session, 'map_transition_denied', { reason: 'busy' });
      return;
    }
    if (nowMs < session.transitionBusyUntilMs) {
      this.send(session, 'map_transition_denied', { reason: 'busy' });
      return;
    }
    const def = mapTransitions.find((t) => t.id === transitionId);
    if (!def) {
      this.send(session, 'map_transition_denied', { reason: 'unknown-transition' });
      return;
    }
    if (def.fromMapId !== session.mapId) {
      this.send(session, 'map_transition_denied', { reason: 'wrong-map' });
      return;
    }
    // The player must genuinely stand at the door: find the interactable
    // that triggers this transition and check authoritative proximity.
    const runtime = this.mapRuntime(session.mapId);
    const door = runtime.content.interactables.find(
      (i) => i.effect.kind === 'transition' && i.effect.transitionId === transitionId,
    );
    if (!door) {
      this.send(session, 'map_transition_denied', { reason: 'unknown-transition' });
      return;
    }
    const distance = Math.hypot(session.x - door.position.x, session.y - door.position.y);
    if (distance > door.radius + DOOR_PROXIMITY_SLACK_PX) {
      this.send(session, 'map_transition_denied', { reason: 'too-far' });
      return;
    }

    const destination = getMapById(def.toMapId);
    if (!destination) {
      this.send(session, 'map_transition_denied', { reason: 'unknown-transition' });
      return;
    }
    const spawn = resolveSpawn(destination.spawns, def.destinationSpawnId, destination.spawn);

    const oldMapId = session.mapId;
    session.transitionBusyUntilMs = nowMs + TRANSITION_BUSY_MS;
    session.mapId = destination.id;
    session.x = spawn.x;
    session.y = spawn.y;
    session.facing = spawn.facing;
    session.moving = false;
    session.running = false;
    // Inputs sent for the old map must never move the player on the new one.
    session.pendingInputs = [];

    this.send(session, 'map_transition', {
      mapId: destination.id,
      x: spawn.x,
      y: spawn.y,
      facing: spawn.facing,
      transitionId,
    });
    this.broadcastToMap(session.channelId, oldMapId, 'player_left', {
      publicId: session.publicId,
      reason: 'map-change',
    });
    this.broadcastToMap(
      session.channelId,
      destination.id,
      'player_joined',
      { player: this.buildRemoteState(session) },
      session.accountId,
    );
    this.saveSession(session, 'transition', nowMs);
    this.logger.info('map transition', {
      connection: session.connectionId,
      from: oldMapId,
      to: destination.id,
    });
  }

  // -------------------------------------------------------- channel switch

  handleChannelSwitch(session: PlayerSession, targetChannelId: number, nowMs: number): void {
    session.lastActivityAtMs = nowMs;
    if (!session.ready) {
      this.send(session, 'channel_switch_failed', { reason: 'not-ready' });
      return;
    }
    if (nowMs < session.transitionBusyUntilMs) {
      this.send(session, 'channel_switch_failed', { reason: 'busy' });
      return;
    }
    if (targetChannelId === session.channelId) {
      this.send(session, 'channel_switch_failed', { reason: 'same-channel' });
      return;
    }
    const cooldownRemaining = this.switchCooldownRemaining(session, nowMs);
    if (cooldownRemaining > 0) {
      this.send(session, 'channel_switch_failed', {
        reason: 'cooldown',
        retryAfterMs: cooldownRemaining,
      });
      return;
    }
    const target = this.channels.get(targetChannelId);
    if (!target) {
      this.send(session, 'channel_switch_failed', { reason: 'unknown-channel' });
      return;
    }
    // Atomic capacity check — the single-threaded event loop guarantees no
    // interleaving between this check and the insertion below.
    if (target.accounts.size >= this.config.channelCapacity) {
      this.send(session, 'channel_switch_failed', { reason: 'full' });
      return;
    }

    const source = this.channels.get(session.channelId);
    source?.accounts.delete(session.accountId);
    if (source) this.noteChannelOccupancy(source, nowMs);
    this.broadcastToMap(session.channelId, session.mapId, 'player_left', {
      publicId: session.publicId,
      reason: 'channel-change',
    });

    session.channelId = target.id;
    target.accounts.add(session.accountId);
    this.noteChannelOccupancy(target, nowMs);
    session.lastSwitchAtMs = nowMs;
    session.pendingInputs = [];
    session.moving = false;
    session.running = false;
    // Every initial_snapshot restarts the client's input sequence at 1, so
    // the switch resets tracking exactly like a fresh socket attach does.
    session.lastReceivedSeq = 0;
    session.lastProcessedSeq = 0;

    this.send(session, 'channel_switch_started', { toChannelId: target.id });
    this.send(session, 'initial_snapshot', this.initialSnapshotData(session, false));
    this.broadcastToMap(
      target.id,
      session.mapId,
      'player_joined',
      { player: this.buildRemoteState(session) },
      session.accountId,
    );
    this.broadcastChannelState(nowMs);
    this.saveSession(session, 'channel-switch', nowMs);
    this.logger.info('channel switch', {
      connection: session.connectionId,
      from: source?.id ?? null,
      to: target.id,
    });
  }

  // ------------------------------------------------------------ disconnect

  /**
   * Socket gone. Explicit sign-offs leave immediately; everything else
   * gets the reconnect grace window before presence is dropped.
   */
  handleDisconnect(session: PlayerSession, explicit: boolean, nowMs: number): void {
    if (this.sessions.get(session.accountId) !== session) return;
    session.socket = null;
    session.connected = false;
    if (explicit || this.config.reconnectGraceMs === 0 || !session.ready) {
      this.removeSession(session, explicit ? 'left' : 'timeout', nowMs);
      return;
    }
    session.graceDeadlineMs = nowMs + this.config.reconnectGraceMs;
    this.logger.info('grace started', { connection: session.connectionId });
  }

  private removeSession(
    session: PlayerSession,
    reason: 'left' | 'timeout' | 'replaced',
    nowMs: number,
  ): void {
    this.sessions.delete(session.accountId);
    const channel = this.channels.get(session.channelId);
    channel?.accounts.delete(session.accountId);
    if (channel) this.noteChannelOccupancy(channel, nowMs);
    if (session.ready) {
      this.broadcastToMap(session.channelId, session.mapId, 'player_left', {
        publicId: session.publicId,
        reason,
      });
      this.broadcastChannelState(nowMs);
    }
    this.saveSession(session, 'disconnect', nowMs);
    this.logger.info('session removed', { connection: session.connectionId, reason });
  }

  /** Sweep expired reconnect graces — ghost players never linger. */
  sweepGrace(nowMs: number): void {
    for (const session of [...this.sessions.values()]) {
      if (session.graceDeadlineMs !== null && nowMs >= session.graceDeadlineMs) {
        this.removeSession(session, 'timeout', nowMs);
      }
    }
  }

  // ----------------------------------------------------------- persistence

  private saveSession(session: PlayerSession, reason: string, nowMs: number): void {
    session.lastSavedAtMs = nowMs;
    session.lastSavedX = session.x;
    session.lastSavedY = session.y;
    this.persistence.saveWorldState(
      session.accountId,
      { mapId: session.mapId, x: session.x, y: session.y, facing: session.facing },
      reason,
    );
  }

  /** Low-frequency positional checkpoint — never every tick. */
  private maybeCheckpoint(nowMs: number): void {
    if (nowMs - this.lastCheckpointAtMs < CHECKPOINT_INTERVAL_MS) return;
    this.lastCheckpointAtMs = nowMs;
    for (const session of this.sessions.values()) {
      if (nowMs - session.lastSavedAtMs < CHECKPOINT_MIN_GAP_MS) continue;
      if (session.x === session.lastSavedX && session.y === session.lastSavedY) continue;
      this.saveSession(session, 'checkpoint', nowMs);
    }
  }

  /** Best-effort save of every live session (shutdown path). */
  saveAll(nowMs: number, reason: string = 'shutdown'): void {
    for (const session of this.sessions.values()) {
      this.saveSession(session, reason, nowMs);
    }
  }

  // ---------------------------------------------------------------- stats

  stats() {
    let connected = 0;
    for (const session of this.sessions.values()) {
      if (session.connected) connected += 1;
    }
    return {
      protocolVersion: PROTOCOL_VERSION,
      sessions: this.sessions.size,
      connectedPlayers: connected,
      channels: this.channelSummaries(),
      persistence: this.persistence.status(),
    };
  }

  getSession(accountId: string): PlayerSession | undefined {
    return this.sessions.get(accountId);
  }
}
