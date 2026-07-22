import { createLogger } from '@pokentara/observability';
import type { CharacterAppearance } from '@pokentara/account-core';
import {
  mintRealtimeTicket,
  type RealtimeTicketPayload,
} from '@pokentara/realtime-protocol/ticket';
import { FAKE_REALTIME_TICKET_SECRET } from '../env';
import type { SocketLike } from '../world/world';

export const testAppearance: CharacterAppearance = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
};

export const silentLogger = createLogger({ service: 'test', level: 'error', sink: () => {} });

/** Records every frame; lets tests assert on what the server sent. */
export class FakeSocket implements SocketLike {
  frames: Array<{ type: string; data: unknown }> = [];
  closed: { code: number; reason?: string } | null = null;

  send(frame: string): void {
    const parsed = JSON.parse(frame) as { type: string; data: unknown };
    this.frames.push({ type: parsed.type, data: parsed.data });
  }

  close(code: number, reason?: string): void {
    this.closed = { code, reason };
  }

  framesOfType(type: string): Array<{ type: string; data: unknown }> {
    return this.frames.filter((f) => f.type === type);
  }

  lastOfType(type: string): { type: string; data: unknown } | undefined {
    return this.framesOfType(type).at(-1);
  }
}

let accountCounter = 0;

export function ticketPayload(
  overrides: Partial<RealtimeTicketPayload> = {},
): RealtimeTicketPayload {
  accountCounter += 1;
  const n = accountCounter;
  return {
    jti: `test-jti-${n}-${Math.random().toString(36).slice(2)}`,
    aud: 'pokentara-game-server',
    env: 'fake',
    accountId: `acct-${n}`,
    publicId: `pub-${n}`,
    username: `Player${n}`,
    appearance: testAppearance,
    iat: Date.now(),
    exp: Date.now() + 45_000,
    ...overrides,
  };
}

export function mintTestTicket(
  overrides: Partial<Parameters<typeof mintRealtimeTicket>[0]> = {},
): ReturnType<typeof mintRealtimeTicket> {
  accountCounter += 1;
  const n = accountCounter;
  return mintRealtimeTicket(
    {
      accountId: `acct-${n}`,
      publicId: `pub-${n}`,
      username: `Player${n}`,
      appearance: testAppearance,
      env: 'fake',
      ttlSeconds: 45,
      ...overrides,
    },
    FAKE_REALTIME_TICKET_SECRET,
  );
}

export const baseWorldConfig = {
  channelCapacity: 40,
  maxChannels: 20,
  channelSwitchCooldownMs: 10_000,
  channelEmptyTtlMs: 60_000,
  reconnectGraceMs: 15_000,
  inputRatePerSecond: 25,
  chatRateLimitCount: 5,
  chatRateLimitWindowMs: 10_000,
  chatNearbyRadius: 96,
};
