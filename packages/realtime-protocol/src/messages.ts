/**
 * The Pokentara realtime wire protocol, version 1.
 *
 * Every message travels as a JSON envelope `{ v, type, data }` and is
 * validated with zod on receipt — both directions, both sides. Unknown
 * types, malformed payloads and version mismatches are rejected with
 * structured error codes; no raw provider errors or stack traces ever
 * cross the wire. The envelope shape is forward-compatible: new fields on
 * `data` are additive, breaking changes bump PROTOCOL_VERSION.
 *
 * Presence payloads carry ONLY public player state: public id, username,
 * appearance, map, position, facing and movement state. Wallet addresses,
 * internal account UUIDs, session identifiers and tokens are excluded by
 * schema — they have no field to live in.
 */
import { z } from 'zod';
import { appearanceSchemaV1 } from '@pokentara/account-core';
import {
  CHAT_MESSAGE_MAX_LENGTH,
  MAX_MESSAGE_BYTES,
  MAX_TICKET_LENGTH,
  PROTOCOL_VERSION,
} from './constants';

// ---------------------------------------------------------------------------
// Shared fragments
// ---------------------------------------------------------------------------

export const directionSchema = z.enum(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);

const finite = z.number().finite();

/** Public identity + live state of one remote player, map-scoped. */
export const remotePlayerSchema = z.object({
  publicId: z.string().min(1).max(64),
  username: z.string().min(1).max(32),
  appearance: appearanceSchemaV1,
  x: finite,
  y: finite,
  facing: directionSchema,
  moving: z.boolean(),
  running: z.boolean(),
});
export type RemotePlayerState = z.infer<typeof remotePlayerSchema>;

export const channelSummarySchema = z.object({
  id: z.number().int().min(1),
  population: z.number().int().min(0),
  capacity: z.number().int().min(1),
});
export type ChannelSummary = z.infer<typeof channelSummarySchema>;

export const chatScopeSchema = z.enum(['world', 'nearby']);

export const chatMessageSchema = z.object({
  id: z.string().min(1).max(64),
  scope: chatScopeSchema,
  channelId: z.number().int().min(1),
  /** Present for nearby messages (map context); null for world scope. */
  mapId: z.string().max(64).nullable(),
  publicId: z.string().min(1).max(64),
  username: z.string().min(1).max(32),
  text: z.string().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
  /** Server timestamp, epoch milliseconds. */
  at: z.number().int().nonnegative(),
});
export type ChatMessagePayload = z.infer<typeof chatMessageSchema>;

/** Authoritative state of the local player inside a snapshot. */
export const selfStateSchema = z.object({
  x: finite,
  y: finite,
  facing: directionSchema,
  /** Highest input sequence the server has processed for this player. */
  lastProcessedSeq: z.number().int().min(0),
});
export type SelfState = z.infer<typeof selfStateSchema>;

// ---------------------------------------------------------------------------
// Client → server
// ---------------------------------------------------------------------------

export const clientMessageSchemas = {
  authenticate: z.object({
    ticket: z.string().min(16).max(MAX_TICKET_LENGTH),
  }),
  /** Sent after the client has applied the initial snapshot and rendered. */
  client_ready: z.object({}),
  /** One fixed-duration step of movement intent (INPUT_STEP_SECONDS). */
  input: z.object({
    seq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    up: z.boolean(),
    down: z.boolean(),
    left: z.boolean(),
    right: z.boolean(),
    run: z.boolean(),
    /** Client clock, for diagnostics only — never trusted for simulation. */
    sentAt: z.number().int().nonnegative().optional(),
  }),
  chat_send: z.object({
    scope: chatScopeSchema,
    text: z
      .string()
      .min(1)
      .max(CHAT_MESSAGE_MAX_LENGTH + 64),
  }),
  channel_switch_request: z.object({
    channelId: z.number().int().min(1),
  }),
  map_transition_request: z.object({
    transitionId: z.string().min(1).max(64),
  }),
  ping: z.object({
    t: z.number().int().nonnegative(),
  }),
} as const;

export type ClientMessageType = keyof typeof clientMessageSchemas;

export type ClientMessage = {
  [K in ClientMessageType]: { type: K; data: z.infer<(typeof clientMessageSchemas)[K]> };
}[ClientMessageType];

// ---------------------------------------------------------------------------
// Server → client
// ---------------------------------------------------------------------------

export const serverMessageSchemas = {
  authenticated: z.object({
    protocolVersion: z.number().int().min(1),
    publicId: z.string().min(1).max(64),
    username: z.string().min(1).max(32),
  }),
  /** Full world state on join, reconnect and channel switch. */
  initial_snapshot: z.object({
    channelId: z.number().int().min(1),
    mapId: z.string().min(1).max(64),
    x: finite,
    y: finite,
    facing: directionSchema,
    players: z.array(remotePlayerSchema).max(64),
    channels: z.array(channelSummarySchema).max(64),
    /** Bounded recent world-chat history for this channel. */
    chatHistory: z.array(chatMessageSchema).max(50),
    /** True when this snapshot restored a reconnect-grace session. */
    resumed: z.boolean(),
  }),
  world_snapshot: z.object({
    tick: z.number().int().min(0),
    you: selfStateSchema,
    players: z.array(remotePlayerSchema).max(64),
  }),
  player_joined: z.object({ player: remotePlayerSchema }),
  player_left: z.object({
    publicId: z.string().min(1).max(64),
    reason: z.enum(['left', 'map-change', 'channel-change', 'timeout', 'replaced']),
  }),
  /** Sent to the OLD connection just before a newer one replaces it. */
  player_replaced: z.object({}),
  channel_state: z.object({
    channels: z.array(channelSummarySchema).max(64),
    currentChannelId: z.number().int().min(1),
    /** Milliseconds until this player may switch channels; 0 when allowed. */
    switchCooldownMs: z.number().int().min(0),
  }),
  channel_switch_started: z.object({ toChannelId: z.number().int().min(1) }),
  channel_switch_failed: z.object({
    reason: z.enum(['full', 'cooldown', 'unknown-channel', 'same-channel', 'busy', 'not-ready']),
    retryAfterMs: z.number().int().min(0).optional(),
  }),
  /** Authoritative map transition authorization (also spans channel joins). */
  map_transition: z.object({
    mapId: z.string().min(1).max(64),
    x: finite,
    y: finite,
    facing: directionSchema,
    transitionId: z.string().min(1).max(64).nullable(),
  }),
  map_transition_denied: z.object({
    reason: z.enum(['unknown-transition', 'wrong-map', 'too-far', 'busy']),
  }),
  chat_message: chatMessageSchema,
  chat_rejected: z.object({
    reason: z.enum([
      'rate-limited',
      'duplicate',
      'empty',
      'too-long',
      'control-characters',
      'muted',
      'invalid-scope',
    ]),
    retryAfterMs: z.number().int().min(0).optional(),
  }),
  protocol_error: z.object({
    code: z.string().min(1).max(64),
    /** True when the server closes the socket because of this error. */
    fatal: z.boolean(),
  }),
  pong: z.object({ t: z.number().int().nonnegative() }),
} as const;

export type ServerMessageType = keyof typeof serverMessageSchemas;

export type ServerMessage = {
  [K in ServerMessageType]: { type: K; data: z.infer<(typeof serverMessageSchemas)[K]> };
}[ServerMessageType];

// ---------------------------------------------------------------------------
// Envelope encode / decode
// ---------------------------------------------------------------------------

const envelopeSchema = z.object({
  v: z.number().int().min(1),
  type: z.string().min(1).max(64),
  data: z.unknown(),
});

export type ParseFailure =
  | { ok: false; error: 'message-too-large' }
  | { ok: false; error: 'malformed-message' }
  | { ok: false; error: 'protocol-version-mismatch' }
  | { ok: false; error: 'unknown-message' };

export type ClientParseResult = { ok: true; message: ClientMessage } | ParseFailure;
export type ServerParseResult = { ok: true; message: ServerMessage } | ParseFailure;

export function encodeClientMessage<K extends ClientMessageType>(
  type: K,
  data: z.infer<(typeof clientMessageSchemas)[K]>,
): string {
  return JSON.stringify({ v: PROTOCOL_VERSION, type, data });
}

export function encodeServerMessage<K extends ServerMessageType>(
  type: K,
  data: z.infer<(typeof serverMessageSchemas)[K]>,
): string {
  return JSON.stringify({ v: PROTOCOL_VERSION, type, data });
}

function parseEnvelope(
  raw: unknown,
  maxBytes: number,
): { ok: true; type: string; data: unknown } | ParseFailure {
  if (typeof raw !== 'string') return { ok: false, error: 'malformed-message' };
  // Fast byte-length guard before any JSON work (UTF-8 upper bound: 4×chars,
  // exact check only when the cheap bound is exceeded).
  if (raw.length * 4 > maxBytes && new TextEncoder().encode(raw).length > maxBytes) {
    return { ok: false, error: 'message-too-large' };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'malformed-message' };
  }
  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success) return { ok: false, error: 'malformed-message' };
  if (envelope.data.v !== PROTOCOL_VERSION) {
    return { ok: false, error: 'protocol-version-mismatch' };
  }
  return { ok: true, type: envelope.data.type, data: envelope.data.data };
}

/** Server-side: validate one raw frame from a client. */
export function parseClientMessage(
  raw: unknown,
  maxBytes: number = MAX_MESSAGE_BYTES,
): ClientParseResult {
  const envelope = parseEnvelope(raw, maxBytes);
  if (!envelope.ok) return envelope;
  const schema = Object.prototype.hasOwnProperty.call(clientMessageSchemas, envelope.type)
    ? clientMessageSchemas[envelope.type as ClientMessageType]
    : null;
  if (!schema) return { ok: false, error: 'unknown-message' };
  const parsed = schema.safeParse(envelope.data);
  if (!parsed.success) return { ok: false, error: 'malformed-message' };
  return {
    ok: true,
    message: { type: envelope.type, data: parsed.data } as ClientMessage,
  };
}

/** Client-side: validate one raw frame from the server. */
export function parseServerMessage(raw: unknown, maxBytes: number = 65536): ServerParseResult {
  const envelope = parseEnvelope(raw, maxBytes);
  if (!envelope.ok) return envelope;
  const schema = Object.prototype.hasOwnProperty.call(serverMessageSchemas, envelope.type)
    ? serverMessageSchemas[envelope.type as ServerMessageType]
    : null;
  if (!schema) return { ok: false, error: 'unknown-message' };
  const parsed = schema.safeParse(envelope.data);
  if (!parsed.success) return { ok: false, error: 'malformed-message' };
  return {
    ok: true,
    message: { type: envelope.type, data: parsed.data } as ServerMessage,
  };
}
