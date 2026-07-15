/**
 * Pokentara worker — Phase 1 shell.
 *
 * Background jobs (reward settlement, cleanup, analytics) belong to later
 * phases. Phase 1 ships only a supervised process shell with a heartbeat so
 * process management and logging are proven. No job queue exists by design.
 */
import { z } from 'zod';
import { gameConfig } from '@pokentara/config';
import { createLogger, validateEnv } from '@pokentara/observability';

const env = validateEnv(
  z.object({
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(600000).default(30000),
  }),
  process.env,
);

const logger = createLogger({ service: 'worker', level: env.LOG_LEVEL });

logger.info('worker shell started', {
  phase: gameConfig.build.phase,
  version: gameConfig.build.version,
  jobs: 'none (later phases)',
});

const heartbeat = setInterval(() => {
  logger.debug('heartbeat', { uptimeSeconds: Math.round(process.uptime()) });
}, env.WORKER_HEARTBEAT_MS);

function shutdown(signal: string) {
  logger.info('shutting down', { signal });
  clearInterval(heartbeat);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
