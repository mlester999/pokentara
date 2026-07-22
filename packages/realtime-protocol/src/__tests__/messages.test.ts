import { describe, expect, it } from 'vitest';
import {
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  encodeClientMessage,
  encodeServerMessage,
  parseClientMessage,
  parseServerMessage,
} from '../index';

const validInput = {
  seq: 1,
  up: true,
  down: false,
  left: false,
  right: false,
  run: false,
};

describe('client message parsing', () => {
  it('round-trips every encoded client message', () => {
    const frames = [
      encodeClientMessage('authenticate', { ticket: 'x'.repeat(32) }),
      encodeClientMessage('client_ready', {}),
      encodeClientMessage('input', validInput),
      encodeClientMessage('chat_send', { scope: 'world', text: 'hello there' }),
      encodeClientMessage('channel_switch_request', { channelId: 2 }),
      encodeClientMessage('map_transition_request', { transitionId: 'dawnroot-lodge-entry' }),
      encodeClientMessage('ping', { t: 123 }),
    ];
    for (const frame of frames) {
      const parsed = parseClientMessage(frame);
      expect(parsed.ok, frame).toBe(true);
    }
  });

  it('rejects non-string frames', () => {
    for (const raw of [null, undefined, 42, Buffer.from('x'), {}]) {
      expect(parseClientMessage(raw)).toEqual({ ok: false, error: 'malformed-message' });
    }
  });

  it('rejects malformed JSON and non-envelope JSON', () => {
    expect(parseClientMessage('{not json')).toEqual({ ok: false, error: 'malformed-message' });
    expect(parseClientMessage('"just a string"')).toEqual({
      ok: false,
      error: 'malformed-message',
    });
    expect(parseClientMessage(JSON.stringify({ type: 'ping' }))).toEqual({
      ok: false,
      error: 'malformed-message',
    });
  });

  it('rejects a protocol version mismatch explicitly', () => {
    const frame = JSON.stringify({ v: PROTOCOL_VERSION + 1, type: 'ping', data: { t: 1 } });
    expect(parseClientMessage(frame)).toEqual({
      ok: false,
      error: 'protocol-version-mismatch',
    });
  });

  it('rejects unknown message types', () => {
    const frame = JSON.stringify({ v: PROTOCOL_VERSION, type: 'grant_admin', data: {} });
    expect(parseClientMessage(frame)).toEqual({ ok: false, error: 'unknown-message' });
  });

  it('rejects prototype-pollution style type names', () => {
    for (const type of ['__proto__', 'constructor', 'toString']) {
      const frame = JSON.stringify({ v: PROTOCOL_VERSION, type, data: {} });
      expect(parseClientMessage(frame)).toEqual({ ok: false, error: 'unknown-message' });
    }
  });

  it('rejects malformed payloads for known types', () => {
    const bad = [
      { type: 'input', data: { ...validInput, seq: -1 } },
      { type: 'input', data: { ...validInput, seq: 1.5 } },
      { type: 'input', data: { ...validInput, up: 'yes' } },
      { type: 'input', data: {} },
      { type: 'chat_send', data: { scope: 'global', text: 'hi' } },
      { type: 'chat_send', data: { scope: 'world' } },
      { type: 'channel_switch_request', data: { channelId: 0 } },
      { type: 'authenticate', data: { ticket: 'short' } },
    ];
    for (const message of bad) {
      const frame = JSON.stringify({ v: PROTOCOL_VERSION, ...message });
      expect(parseClientMessage(frame), frame).toEqual({
        ok: false,
        error: 'malformed-message',
      });
    }
  });

  it('rejects oversized frames before JSON parsing', () => {
    const huge = JSON.stringify({
      v: PROTOCOL_VERSION,
      type: 'chat_send',
      data: { scope: 'world', text: 'a'.repeat(MAX_MESSAGE_BYTES * 2) },
    });
    expect(parseClientMessage(huge)).toEqual({ ok: false, error: 'message-too-large' });
  });

  it('strips unknown extra fields instead of keeping them', () => {
    const frame = JSON.stringify({
      v: PROTOCOL_VERSION,
      type: 'ping',
      data: { t: 5, walletAddress: 'nope' },
    });
    const parsed = parseClientMessage(frame);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.message.data).toEqual({ t: 5 });
    }
  });
});

describe('server message parsing', () => {
  it('round-trips core server messages', () => {
    const frames = [
      encodeServerMessage('authenticated', {
        protocolVersion: PROTOCOL_VERSION,
        publicId: 'pub-1',
        username: 'Marky',
      }),
      encodeServerMessage('pong', { t: 9 }),
      encodeServerMessage('protocol_error', { code: 'rate-limited', fatal: false }),
      encodeServerMessage('player_left', { publicId: 'pub-2', reason: 'timeout' }),
      encodeServerMessage('channel_state', {
        channels: [{ id: 1, population: 3, capacity: 40 }],
        currentChannelId: 1,
        switchCooldownMs: 0,
      }),
    ];
    for (const frame of frames) {
      expect(parseServerMessage(frame).ok, frame).toBe(true);
    }
  });

  it('rejects unknown server message types', () => {
    const frame = JSON.stringify({ v: PROTOCOL_VERSION, type: 'balance_update', data: {} });
    expect(parseServerMessage(frame)).toEqual({ ok: false, error: 'unknown-message' });
  });
});
