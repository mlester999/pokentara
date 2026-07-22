import { describe, expect, it } from 'vitest';
import { mintRealtimeTicket, verifyRealtimeTicket } from '../ticket';

const SECRET = 'test-realtime-ticket-secret-0123456789abcdef';

const appearance = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
} as const;

function mint(overrides: Partial<Parameters<typeof mintRealtimeTicket>[0]> = {}) {
  return mintRealtimeTicket(
    {
      accountId: 'acct-1',
      publicId: 'pub-1',
      username: 'Marky',
      appearance,
      env: 'fake',
      ttlSeconds: 45,
      nowMs: 1_000_000,
      ...overrides,
    },
    SECRET,
  );
}

describe('realtime tickets', () => {
  it('mints a ticket that verifies inside its TTL', () => {
    const { ticket, jti, expiresAtMs } = mint();
    expect(expiresAtMs).toBe(1_000_000 + 45_000);
    const result = verifyRealtimeTicket(ticket, SECRET, 'fake', 1_030_000);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.jti).toBe(jti);
      expect(result.payload.accountId).toBe('acct-1');
      expect(result.payload.publicId).toBe('pub-1');
      expect(result.payload.username).toBe('Marky');
      expect(result.payload.appearance).toEqual(appearance);
    }
  });

  it('generates a unique jti per ticket', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      seen.add(mint().jti);
    }
    expect(seen.size).toBe(50);
  });

  it('rejects an expired ticket', () => {
    const { ticket } = mint();
    const result = verifyRealtimeTicket(ticket, SECRET, 'fake', 1_000_000 + 45_000);
    expect(result).toEqual({ ok: false, problem: 'expired' });
  });

  it('rejects a ticket signed with a different secret', () => {
    const { ticket } = mint();
    const result = verifyRealtimeTicket(ticket, 'another-secret-that-is-long-enough-000', 'fake');
    expect(result).toEqual({ ok: false, problem: 'bad-signature' });
  });

  it('rejects a tampered payload', () => {
    const { ticket } = mint();
    const [payloadB64, signature] = ticket.split('.') as [string, string];
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    payload.username = 'Admin';
    const forged = `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${signature}`;
    expect(verifyRealtimeTicket(forged, SECRET, 'fake', 1_010_000)).toEqual({
      ok: false,
      problem: 'bad-signature',
    });
  });

  it('rejects a ticket for the wrong environment', () => {
    const { ticket } = mint({ env: 'fake' });
    expect(verifyRealtimeTicket(ticket, SECRET, 'hosted', 1_010_000)).toEqual({
      ok: false,
      problem: 'wrong-environment',
    });
  });

  it('rejects structurally invalid tokens', () => {
    for (const bad of ['', 'no-dot-here', 'a.b.c', 'not-base64!!.sig', 'x'.repeat(5000)]) {
      const result = verifyRealtimeTicket(bad, SECRET, 'fake');
      expect(result.ok).toBe(false);
    }
  });
});
