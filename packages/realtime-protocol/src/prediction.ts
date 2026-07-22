/**
 * Client-side prediction and server reconciliation, framework-free.
 *
 * The local player moves the instant an input happens: each sampled intent
 * is applied immediately through the SAME stepPlayerMovement the server
 * runs, and remembered until the server acknowledges its sequence. When an
 * authoritative snapshot arrives, the predictor rewinds to the server
 * state and replays every unacknowledged input — deterministically
 * identical logic, so an honest client's replay lands exactly where
 * prediction already put it (zero visible correction on a clean link).
 *
 * When they DO diverge (packet loss, server-side collision the client
 * missed), the correction is bounded: small errors decay smoothly through
 * a render offset, large errors snap. The thresholds live in constants.ts.
 */
import type { Rect } from '@pokentara/game-core';
import { INPUT_STEP_SECONDS, RECONCILE_SNAP_THRESHOLD_PX } from './constants';
import {
  stepPlayerMovement,
  type MovementIntent,
  type MovementSpeeds,
  type PlayerMovementState,
} from './movement';

export interface PendingInput {
  seq: number;
  intent: MovementIntent;
}

export interface ReconcileResult {
  /** Authoritative state after replaying unacknowledged inputs. */
  state: PlayerMovementState;
  /** Distance between the previous prediction and the replayed truth. */
  correctionDistance: number;
  /** True when the error exceeded the snap threshold (no smoothing). */
  snapped: boolean;
}

export class LocalPredictor {
  private pending: PendingInput[] = [];
  private nextSeq: number;
  private state: PlayerMovementState;

  /**
   * `startSeq` continues an existing connection's sequence: sequences are
   * per-CONNECTION (server contract), so a predictor rebuilt mid-connection
   * — a map-transition scene restart — must NOT restart at 1 or the server
   * will drop every subsequent input as stale.
   */
  constructor(
    initial: PlayerMovementState,
    private colliders: readonly Rect[],
    private bounds: Rect,
    private readonly speeds: MovementSpeeds,
    startSeq = 1,
  ) {
    this.state = { ...initial };
    this.nextSeq = startSeq;
  }

  get current(): PlayerMovementState {
    return this.state;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get lastSentSeq(): number {
    return this.nextSeq - 1;
  }

  /**
   * Apply one input step locally (immediate prediction) and register it
   * for the wire. Returns the sequence number to send.
   */
  applyLocalInput(intent: MovementIntent): { seq: number; state: PlayerMovementState } {
    const seq = this.nextSeq;
    this.nextSeq += 1;
    const result = stepPlayerMovement(
      this.state,
      intent,
      INPUT_STEP_SECONDS,
      this.colliders,
      this.bounds,
      this.speeds,
    );
    this.state = { x: result.x, y: result.y, facing: result.facing };
    this.pending.push({ seq, intent });
    // A stuck acknowledgment must not grow the buffer without bound.
    if (this.pending.length > 120) this.pending.shift();
    return { seq, state: this.state };
  }

  /**
   * Server acknowledgment: rewind to the authoritative state and replay
   * everything the server has not processed yet.
   */
  reconcile(serverState: PlayerMovementState, lastProcessedSeq: number): ReconcileResult {
    this.pending = this.pending.filter((input) => input.seq > lastProcessedSeq);
    let replayed: PlayerMovementState = { ...serverState };
    for (const input of this.pending) {
      const result = stepPlayerMovement(
        replayed,
        input.intent,
        INPUT_STEP_SECONDS,
        this.colliders,
        this.bounds,
        this.speeds,
      );
      replayed = { x: result.x, y: result.y, facing: result.facing };
    }
    const correctionDistance = Math.hypot(replayed.x - this.state.x, replayed.y - this.state.y);
    this.state = replayed;
    return {
      state: replayed,
      correctionDistance,
      snapped: correctionDistance > RECONCILE_SNAP_THRESHOLD_PX,
    };
  }

  /**
   * Hard reset — map transition, channel switch or reconnect. Pending
   * inputs from the old context must never replay in the new one.
   * `resetSequence` restarts at 1 for a brand-new connection (the server
   * tracks sequences per connection).
   */
  reset(
    state: PlayerMovementState,
    world?: { colliders: readonly Rect[]; bounds: Rect },
    resetSequence = false,
  ): void {
    this.state = { ...state };
    this.pending = [];
    if (world) {
      this.colliders = world.colliders;
      this.bounds = world.bounds;
    }
    if (resetSequence) this.nextSeq = 1;
  }
}
