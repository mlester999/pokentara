import { describe, expect, it } from 'vitest';
import { FAKE_REALTIME_TICKET_SECRET, loadGameServerEnv } from '../env';

const hostedSource = {
  NODE_ENV: 'production',
  POKENTARA_AUTH_MODE: 'hosted',
  REALTIME_TICKET_SECRET: 'a-strong-production-secret-0123456789abcdef',
  GAME_SERVER_ALLOWED_ORIGINS: 'https://play.pokentara.example',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-value-long-enough',
};

describe('loadGameServerEnv', () => {
  it('defaults to the disabled health-only shell in development', () => {
    const env = loadGameServerEnv({});
    expect(env.authMode).toBe('disabled');
    expect(env.realtime).toBeNull();
    expect(env.port).toBe(4002);
  });

  it('fake mode works with zero configuration (committed dev secret)', () => {
    const env = loadGameServerEnv({ POKENTARA_AUTH_MODE: 'fake' });
    expect(env.authMode).toBe('fake');
    expect(env.realtime?.ticketSecret).toBe(FAKE_REALTIME_TICKET_SECRET);
    expect(env.realtime?.channelCapacity).toBe(40);
    expect(env.realtime?.tickRate).toBe(20);
    expect(env.realtime?.snapshotRate).toBe(10);
    expect(env.realtime?.supabase).toBeNull();
  });

  it('hosted mode loads the full validated group', () => {
    const env = loadGameServerEnv({ ...hostedSource });
    expect(env.authMode).toBe('hosted');
    expect(env.production).toBe(true);
    expect(env.realtime?.allowedOrigins).toEqual(['https://play.pokentara.example']);
    expect(env.realtime?.supabase?.url).toBe('https://project.supabase.co');
  });

  it('production refuses anything but hosted mode (fail closed)', () => {
    expect(() => loadGameServerEnv({ NODE_ENV: 'production' })).toThrow(/POKENTARA_AUTH_MODE/);
    expect(() =>
      loadGameServerEnv({ NODE_ENV: 'production', POKENTARA_AUTH_MODE: 'fake' }),
    ).toThrow(/hosted/);
    expect(() =>
      loadGameServerEnv({ NODE_ENV: 'production', POKENTARA_AUTH_MODE: 'disabled' }),
    ).toThrow(/hosted/);
  });

  it('hosted mode requires the ticket secret, origins and Supabase group', () => {
    const { REALTIME_TICKET_SECRET: _s, ...noSecret } = hostedSource;
    expect(() => loadGameServerEnv(noSecret)).toThrow(/REALTIME_TICKET_SECRET/);
    const { GAME_SERVER_ALLOWED_ORIGINS: _o, ...noOrigins } = hostedSource;
    expect(() => loadGameServerEnv(noOrigins)).toThrow(/GAME_SERVER_ALLOWED_ORIGINS/);
    const { SUPABASE_URL: _u, ...noSupabase } = hostedSource;
    expect(() => loadGameServerEnv(noSupabase)).toThrow(/SUPABASE_URL/);
  });

  it('hosted mode rejects the committed fake secret', () => {
    expect(() =>
      loadGameServerEnv({ ...hostedSource, REALTIME_TICKET_SECRET: FAKE_REALTIME_TICKET_SECRET }),
    ).toThrow(/fake/);
  });

  it('rejects capacity outside the validated safe range', () => {
    expect(() =>
      loadGameServerEnv({ POKENTARA_AUTH_MODE: 'fake', CHANNEL_CAPACITY: '0' }),
    ).toThrow();
    expect(() =>
      loadGameServerEnv({ POKENTARA_AUTH_MODE: 'fake', CHANNEL_CAPACITY: '9999' }),
    ).toThrow();
    const env = loadGameServerEnv({ POKENTARA_AUTH_MODE: 'fake', CHANNEL_CAPACITY: '40' });
    expect(env.realtime?.channelCapacity).toBe(40);
  });

  it('rejects a snapshot rate above the tick rate', () => {
    expect(() =>
      loadGameServerEnv({ POKENTARA_AUTH_MODE: 'fake', GAME_TICK_RATE: '20', SNAPSHOT_RATE: '30' }),
    ).toThrow(/SNAPSHOT_RATE/);
  });

  it('rejects malformed origins and unknown modes', () => {
    expect(() =>
      loadGameServerEnv({ POKENTARA_AUTH_MODE: 'fake', GAME_SERVER_ALLOWED_ORIGINS: 'not a url' }),
    ).toThrow(/GAME_SERVER_ALLOWED_ORIGINS/);
    expect(() => loadGameServerEnv({ POKENTARA_AUTH_MODE: 'wat' })).toThrow(/POKENTARA_AUTH_MODE/);
  });

  it('treats blank entries as unset (owner .env templates)', () => {
    const env = loadGameServerEnv({
      POKENTARA_AUTH_MODE: 'fake',
      REALTIME_TICKET_SECRET: '',
      GAME_SERVER_ALLOWED_ORIGINS: '',
      CHANNEL_CAPACITY: '',
    });
    expect(env.realtime?.ticketSecret).toBe(FAKE_REALTIME_TICKET_SECRET);
    expect(env.realtime?.channelCapacity).toBe(40);
  });
});
