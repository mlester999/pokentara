/**
 * Pokentara game-server entry point — the authoritative realtime world
 * server (Phase 3): authenticated WebSocket connections, world channels
 * with a server-enforced 40-player capacity, fixed-tick movement
 * simulation, presence, chat and durable world-state persistence.
 *
 * Authentication mode mirrors services/api: hosted (production, Supabase
 * persistence required), fake (local dev harness, in-memory persistence)
 * or disabled (health-only shell). Production fails closed on anything
 * but a fully configured hosted mode.
 */
import { createLogger } from '@pokentara/observability';
import { loadGameServerEnv } from './env';
import { loadDotEnv } from './load-dotenv';
import { startGameServer } from './server';
import { MemoryPersistence, SupabasePersistence } from './world/persistence';
import type { WorldPersistence } from './world/persistence';

loadDotEnv();

const env = loadGameServerEnv(process.env);
const logger = createLogger({ service: 'game-server', level: env.logLevel });

let persistence: WorldPersistence;
if (env.realtime?.supabase) {
  const { createClient } = await import('@supabase/supabase-js');
  // The persistence seam only needs the narrow query surface it declares;
  // the full supabase-js generic expansion is irrelevant here.
  const client = createClient(env.realtime.supabase.url, env.realtime.supabase.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as ConstructorParameters<typeof SupabasePersistence>[0];
  persistence = new SupabasePersistence(client, logger);
  logger.info('persistence: supabase (service role, server-only)');
} else {
  persistence = new MemoryPersistence();
  if (env.authMode !== 'disabled') {
    logger.info('persistence: in-memory (fake/dev mode — nothing durable)');
  }
}

const running = await startGameServer({ env, logger, persistence });

if (env.authMode === 'disabled') {
  logger.info('realtime disabled (health-only shell); set POKENTARA_AUTH_MODE to enable');
}

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutting down', { signal });
  const forceExit = setTimeout(() => process.exit(1), 5000);
  forceExit.unref();
  await running.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
