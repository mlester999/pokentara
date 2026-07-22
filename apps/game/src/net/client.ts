/**
 * The game client's realtime connection manager (Phase 3).
 *
 * Owns the WebSocket lifecycle end to end: requesting a short-lived
 * single-use connection ticket from the trusted API (HttpOnly session
 * cookie, CSRF header — the ticket is never stored, never in a URL),
 * authenticating the socket, heartbeats, bounded-backoff reconnects and
 * protocol parsing. Chat and channel state flow into the bridge stores;
 * world-state messages are re-emitted to the active WorldScene through a
 * tiny typed emitter.
 *
 * The application session cookie and Supabase JWTs never appear here —
 * the only credential this module ever touches is the opaque ticket
 * string, held in memory for the milliseconds between fetch and send.
 */
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '@pokentara/account-core';
import {
  CLOSE_CODES,
  encodeClientMessage,
  parseServerMessage,
  type MovementIntent,
  type ServerMessage,
} from '@pokentara/realtime-protocol';
import { gameAuthMode } from '../env';
import {
  chatStore,
  multiplayerStore,
  pushChatEntry,
  resetChat,
  type ConnectionStatus,
} from '../game/bridge';

type SceneEvent =
  | 'initial_snapshot'
  | 'world_snapshot'
  | 'player_joined'
  | 'player_left'
  | 'map_transition'
  | 'map_transition_denied';

type SceneMessage = Extract<ServerMessage, { type: SceneEvent }>;
type Listener = (message: SceneMessage) => void;

const PING_INTERVAL_MS = 10_000;
/**
 * A connection with no pong for this long is dead even if the OS still
 * reports the socket open (unplugged network, sleeping laptop). Closing it
 * locally hands control to the normal reconnect path instead of waiting
 * minutes for a TCP timeout.
 */
const PONG_TIMEOUT_MS = 25_000;
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000];

function setStatus(status: ConnectionStatus): void {
  multiplayerStore.set({ status });
}

class RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private lastPongAt = 0;
  /**
   * Highest input sequence sent on the CURRENT connection. Sequences are
   * per-connection: the server resets its tracking on socket attach and
   * channel switch (both delivered as initial_snapshot), and scenes rebuilt
   * mid-connection (map transitions) continue from here instead of
   * restarting at 1 — a restart would make the server drop every input.
   */
  private lastSentInputSeq = 0;

  /** The sequence a predictor created mid-connection must continue from. */
  get nextInputSeq(): number {
    return this.lastSentInputSeq + 1;
  }
  private stopped = true;
  private readySent = false;
  /** Latest full snapshot, kept for scenes created after it arrived. */
  private lastInitialSnapshot: Extract<ServerMessage, { type: 'initial_snapshot' }>['data'] | null =
    null;

  /**
   * One-shot consumption for a scene created after the snapshot arrived
   * (boot ordering). Clearing prevents a later scene restart from applying
   * a stale world state.
   */
  takeInitialSnapshot(): Extract<ServerMessage, { type: 'initial_snapshot' }>['data'] | null {
    const snapshot = this.lastInitialSnapshot;
    this.lastInitialSnapshot = null;
    return snapshot;
  }

  get active(): boolean {
    return multiplayerStore.get().enabled && !this.stopped;
  }

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Begin (or resume) the realtime session. Idempotent. */
  start(): void {
    if (gameAuthMode.mode !== 'hosted' && gameAuthMode.mode !== 'fake') return;
    this.stopped = false;
    multiplayerStore.set({ enabled: true });
    if (this.ws) return;
    void this.connect();
  }

  /** Tear the connection down (sign-out, page teardown). */
  stop(): void {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'client-close');
      } catch {
        // Already closing.
      }
      this.ws = null;
    }
    this.lastInitialSnapshot = null;
    this.readySent = false;
    multiplayerStore.set({ enabled: false, status: 'offline', channelId: 0, channels: [] });
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.pingTimer = null;
    this.reconnectTimer = null;
  }

  private async fetchTicket(): Promise<
    { ok: true; ticket: string; gameServerUrl: string } | { ok: false; fatal: boolean }
  > {
    if (gameAuthMode.mode !== 'hosted' && gameAuthMode.mode !== 'fake') {
      return { ok: false, fatal: true };
    }
    try {
      const response = await fetch(`${gameAuthMode.apiUrl}/realtime/ticket`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
        body: '{}',
      });
      if (!response.ok) {
        // 401/403: the session or account state is the problem — retrying
        // the socket cannot fix it. Other statuses are outages.
        return { ok: false, fatal: response.status === 401 || response.status === 403 };
      }
      const body = (await response.json()) as { ticket?: string; gameServerUrl?: string };
      if (typeof body.ticket !== 'string' || typeof body.gameServerUrl !== 'string') {
        return { ok: false, fatal: false };
      }
      return { ok: true, ticket: body.ticket, gameServerUrl: body.gameServerUrl };
    } catch {
      return { ok: false, fatal: false };
    }
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');
    const ticket = await this.fetchTicket();
    if (this.stopped) return;
    if (!ticket.ok) {
      if (ticket.fatal) {
        setStatus('unavailable');
        return;
      }
      this.scheduleReconnect();
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(ticket.gameServerUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.stopped) return;
      setStatus('authenticating');
      // First protocol message — never a URL parameter.
      ws.send(encodeClientMessage('authenticate', { ticket: ticket.ticket }));
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      const parsed = parseServerMessage(event.data);
      if (!parsed.ok) return;
      this.handleMessage(parsed.message);
    };

    ws.onclose = (event) => {
      if (this.ws === ws) this.ws = null;
      this.clearTimers();
      this.readySent = false;
      if (this.stopped) return;
      if (event.code === CLOSE_CODES.replaced) {
        setStatus('replaced');
        return;
      }
      if (event.code === CLOSE_CODES.protocolError) {
        const status = multiplayerStore.get().status;
        setStatus(status === 'protocol-mismatch' ? 'protocol-mismatch' : 'lost');
        return;
      }
      if (event.code === CLOSE_CODES.ticketRejected) {
        // Expired/invalid ticket — get a fresh one and try again.
        this.scheduleReconnect();
        return;
      }
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose always follows; state handled there.
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== null) return;
    const delay =
      RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)]!;
    this.reconnectAttempt += 1;
    setStatus(this.reconnectAttempt > 1 ? 'reconnecting' : 'connecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'authenticated':
        multiplayerStore.set({ publicId: message.data.publicId });
        setStatus('joining');
        return;
      case 'initial_snapshot': {
        this.reconnectAttempt = 0;
        this.readySent = false;
        // Fresh synchronization point: the server has reset its sequence
        // tracking (new socket or channel switch), so the client restarts.
        this.lastSentInputSeq = 0;
        this.lastInitialSnapshot = message.data;
        multiplayerStore.set({
          channelId: message.data.channelId,
          channels: message.data.channels,
          switching: false,
          lastSwitchError: '',
        });
        resetChat(message.data.chatHistory);
        this.emit(message);
        // A live scene just consumed the snapshot through the emit; keeping
        // the stored copy would hand a STALE world state to the next scene
        // restart (e.g. a server map transition would immediately bounce
        // back to the old map). The stored copy exists only for the boot
        // ordering where no scene listener exists yet.
        if (this.listeners.size > 0) this.lastInitialSnapshot = null;
        return;
      }
      case 'channel_state':
        multiplayerStore.set({
          channels: message.data.channels,
          channelId: message.data.currentChannelId,
          // Stored as an absolute deadline so the UI can tick it down —
          // the raw duration would otherwise stay stale until the next
          // channel event happens somewhere in the world.
          switchCooldownUntil:
            message.data.switchCooldownMs > 0 ? Date.now() + message.data.switchCooldownMs : 0,
        });
        return;
      case 'channel_switch_started':
        multiplayerStore.set({ switching: true, lastSwitchError: '' });
        return;
      case 'channel_switch_failed':
        multiplayerStore.set({ switching: false, lastSwitchError: message.data.reason });
        if (message.data.reason === 'cooldown' && message.data.retryAfterMs) {
          multiplayerStore.set({ switchCooldownUntil: Date.now() + message.data.retryAfterMs });
        }
        return;
      case 'chat_message':
        pushChatEntry(message.data);
        return;
      case 'chat_rejected': {
        const reason =
          message.data.reason === 'rate-limited'
            ? 'You are sending messages too quickly.'
            : message.data.reason === 'duplicate'
              ? 'That message was just sent.'
              : message.data.reason === 'too-long'
                ? 'Messages are limited to 300 characters.'
                : message.data.reason === 'muted'
                  ? 'You cannot chat right now.'
                  : 'That message could not be sent.';
        pushChatEntry({
          id: `system-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          scope: chatStore.get().activeScope,
          channelId: multiplayerStore.get().channelId,
          mapId: null,
          publicId: '',
          username: '',
          text: reason,
          at: Date.now(),
          system: true,
        });
        return;
      }
      case 'player_replaced':
        // The close code carries the final word; nothing to do here.
        return;
      case 'protocol_error':
        if (message.data.code === 'protocol-version-mismatch') {
          setStatus('protocol-mismatch');
        }
        return;
      case 'pong':
        this.lastPongAt = Date.now();
        return;
      case 'world_snapshot':
      case 'player_joined':
      case 'player_left':
      case 'map_transition':
      case 'map_transition_denied':
        this.emit(message);
        return;
    }
  }

  private emit(message: SceneMessage): void {
    for (const listener of this.listeners) listener(message);
  }

  /** Called by the scene once the initial snapshot is applied and rendered. */
  confirmReady(): void {
    if (this.readySent || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.readySent = true;
    this.ws.send(encodeClientMessage('client_ready', {}));
    setStatus('synchronized');
    this.lastPongAt = Date.now();
    if (this.pingTimer === null) {
      this.pingTimer = window.setInterval(() => {
        // Pong watchdog: a silent socket is a dead socket.
        if (Date.now() - this.lastPongAt > PONG_TIMEOUT_MS) {
          this.severSocket('pong-timeout');
          return;
        }
        this.sendFrame(encodeClientMessage('ping', { t: Date.now() }));
      }, PING_INTERVAL_MS);
    }
  }

  private sendFrame(frame: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(frame);
    }
  }

  /**
   * Sever the active socket locally and enter the reconnect path
   * immediately. `close()` only STARTS the closing handshake — Chrome
   * fires `onclose` when the server answers, and on a dead (or
   * devtools-offline) network that handshake can stall indefinitely with
   * no client-side timeout — so a socket we already know is dead must
   * not wait for it. The old socket is detached first; its late close
   * event, if any, is ignored.
   */
  private severSocket(reason: string): void {
    const ws = this.ws;
    if (!ws) return;
    this.ws = null;
    this.clearTimers();
    this.readySent = false;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      // 4100: client-local code, distinct from every server CLOSE_CODES
      // value.
      ws.close(4100, reason);
    } catch {
      // Already closing.
    }
    if (this.stopped) return;
    this.scheduleReconnect();
  }

  /**
   * DEV/TEST ONLY (reached through the dev debug hook): sever the socket
   * without stopping the client, so the full reconnect path — close,
   * backoff, fresh ticket, grace resume — runs exactly as it would after
   * a real network drop. Chromium's offline emulation cannot cut an
   * established WebSocket, so automated reconnect tests need this seam.
   */
  debugDropConnection(): void {
    this.severSocket('debug-drop');
  }

  sendInput(seq: number, intent: MovementIntent): void {
    if (seq > this.lastSentInputSeq) this.lastSentInputSeq = seq;
    this.sendFrame(
      encodeClientMessage('input', {
        seq,
        up: intent.up,
        down: intent.down,
        left: intent.left,
        right: intent.right,
        run: intent.run,
        sentAt: Date.now(),
      }),
    );
  }

  sendChat(scope: 'world' | 'nearby', text: string): void {
    this.sendFrame(encodeClientMessage('chat_send', { scope, text }));
  }

  requestChannelSwitch(channelId: number): void {
    this.sendFrame(encodeClientMessage('channel_switch_request', { channelId }));
  }

  requestMapTransition(transitionId: string): void {
    this.sendFrame(encodeClientMessage('map_transition_request', { transitionId }));
  }
}

export const realtimeClient = new RealtimeClient();
