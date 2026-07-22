/**
 * Single-use enforcement for realtime connection tickets.
 *
 * The HMAC signature, expiry, audience and environment binding are checked
 * by verifyRealtimeTicket (@pokentara/realtime-protocol/ticket); this
 * registry adds the single-use guarantee: a jti can be consumed exactly
 * once, and replays inside the TTL window are rejected. Entries evict
 * themselves once their ticket has expired anyway (a jti past its exp can
 * never verify again, so remembering it longer buys nothing).
 */
export class ConsumedTicketRegistry {
  private readonly consumed = new Map<string, number>();

  /** True when the jti was fresh (and is now consumed); false on replay. */
  consume(jti: string, expiresAtMs: number, nowMs: number = Date.now()): boolean {
    this.sweep(nowMs);
    if (this.consumed.has(jti)) return false;
    this.consumed.set(jti, expiresAtMs);
    return true;
  }

  get size(): number {
    return this.consumed.size;
  }

  sweep(nowMs: number = Date.now()): void {
    for (const [jti, exp] of this.consumed) {
      if (exp <= nowMs) this.consumed.delete(jti);
    }
  }
}
