/**
 * Protocol-level constants shared by the game client and the authoritative
 * game server. Timing values that BOTH sides must agree on for deterministic
 * client prediction live here (not in server env) — the server may tune its
 * own snapshot cadence, but the per-input simulation step is part of the
 * wire contract.
 */

/** Bumped on any breaking wire change; mismatches are rejected explicitly. */
export const PROTOCOL_VERSION = 1;

/** Hard cap on any single WebSocket message, either direction. */
export const MAX_MESSAGE_BYTES = 4096;

/** Client movement-intent sampling rate; one input message per step. */
export const INPUT_SEND_HZ = 20;

/**
 * Fixed simulation step applied per movement input, in seconds. The client
 * predicts each input with this dt and the server integrates the same dt,
 * so replaying unacknowledged inputs reproduces the server result exactly.
 */
export const INPUT_STEP_SECONDS = 1 / INPUT_SEND_HZ;

/** Default authoritative simulation tick rate (server env may not lower it
 * below the input rate; documented in the game server). */
export const SIMULATION_TICK_HZ = 20;

/** Default world-snapshot broadcast rate. */
export const SNAPSHOT_HZ = 10;

/** Remote players render this far in the past to interpolate smoothly. */
export const INTERPOLATION_DELAY_MS = 150;

/** Reconciliation: positional error at or below this is smoothed. */
export const RECONCILE_SMOOTH_THRESHOLD_PX = 0.75;

/** Reconciliation: positional error above this snaps immediately. */
export const RECONCILE_SNAP_THRESHOLD_PX = 24;

/** Chat message maximum length in characters (after trimming). */
export const CHAT_MESSAGE_MAX_LENGTH = 300;

/** Upper bound on the ticket string a client may present. */
export const MAX_TICKET_LENGTH = 2048;

/** WebSocket close codes (4000-range is application-defined). */
export const CLOSE_CODES = {
  /** Malformed, oversized or protocol-violating traffic. */
  protocolError: 4000,
  /** A newer authenticated connection for the same account took over. */
  replaced: 4001,
  /** The socket did not authenticate within the allowed window. */
  authTimeout: 4002,
  /** Ticket rejected (invalid, expired or replayed). */
  ticketRejected: 4003,
  /** No pong/traffic inside the idle window. */
  idleTimeout: 4004,
  /** Server is shutting down cleanly. */
  serverShutdown: 4005,
} as const;

export type CloseCode = (typeof CLOSE_CODES)[keyof typeof CLOSE_CODES];

/** Structured protocol error codes sent to clients (never stack traces). */
export const PROTOCOL_ERROR_CODES = [
  'protocol-version-mismatch',
  'not-authenticated',
  'already-authenticated',
  'auth-timeout',
  'ticket-invalid',
  'ticket-expired',
  'ticket-replayed',
  'malformed-message',
  'unknown-message',
  'message-too-large',
  'rate-limited',
  'input-invalid',
  'not-ready',
  'internal-error',
] as const;

export type ProtocolErrorCode = (typeof PROTOCOL_ERROR_CODES)[number];
