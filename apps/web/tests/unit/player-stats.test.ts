import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPlayerStats, parsePlayerStats } from '../../lib/player-stats';

const NOW = Date.parse('2026-07-15T12:00:00.000Z');

function payload(overrides: Record<string, unknown> = {}) {
  return {
    onlinePlayers: 12,
    dailyActivePlayers: 80,
    generatedAt: '2026-07-15T11:59:30.000Z',
    ...overrides,
  };
}

describe('parsePlayerStats', () => {
  it('accepts a valid, fresh payload', () => {
    expect(parsePlayerStats(payload(), NOW)).toEqual(payload());
  });

  it('rejects negative values', () => {
    expect(parsePlayerStats(payload({ onlinePlayers: -1 }), NOW)).toBeNull();
    expect(parsePlayerStats(payload({ dailyActivePlayers: -5 }), NOW)).toBeNull();
  });

  it('rejects non-integer values', () => {
    expect(parsePlayerStats(payload({ onlinePlayers: 3.7 }), NOW)).toBeNull();
    expect(parsePlayerStats(payload({ onlinePlayers: '12' }), NOW)).toBeNull();
  });

  it('rejects missing fields and non-objects', () => {
    expect(parsePlayerStats({}, NOW)).toBeNull();
    expect(parsePlayerStats(null, NOW)).toBeNull();
    expect(parsePlayerStats('12 players', NOW)).toBeNull();
  });

  it('rejects malformed timestamps', () => {
    expect(parsePlayerStats(payload({ generatedAt: 'yesterday' }), NOW)).toBeNull();
  });

  it('rejects stale data beyond the freshness window', () => {
    expect(parsePlayerStats(payload({ generatedAt: '2026-07-15T11:00:00.000Z' }), NOW)).toBeNull();
  });
});

describe('fetchPlayerStats', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('resolves parsed stats for a valid response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify(payload({ generatedAt: new Date().toISOString() }))),
      ),
    );
    const stats = await fetchPlayerStats('https://api.example.com/stats');
    expect(stats?.onlinePlayers).toBe(12);
  });

  it('resolves null on non-200 responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    expect(await fetchPlayerStats('https://api.example.com/stats')).toBeNull();
  });

  it('resolves null on malformed bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"onlinePlayers": "many"}')),
    );
    expect(await fetchPlayerStats('https://api.example.com/stats')).toBeNull();
  });

  it('resolves null on network errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );
    expect(await fetchPlayerStats('https://api.example.com/stats')).toBeNull();
  });
});
