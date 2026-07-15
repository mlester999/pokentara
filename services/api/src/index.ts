/**
 * Pokentara API service — Phase 1 shell.
 *
 * Deliberately minimal: a health endpoint and nothing else. Business
 * endpoints (auth, economy, referrals, …) arrive in their own approved
 * phases; adding speculative routes now is prohibited by development policy.
 */
import { createServer } from 'node:http';
import { z } from 'zod';
import { gameBrand, gameConfig } from '@pokentara/config';
import { createLogger, validateEnv } from '@pokentara/observability';

const env = validateEnv(
  z.object({
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  }),
  process.env,
);

const logger = createLogger({ service: 'api', level: env.LOG_LEVEL });
const startedAt = Date.now();

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        service: 'api',
        game: gameBrand.name,
        phase: gameConfig.build.phase,
        version: gameConfig.build.version,
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'not_found', message: 'Unknown route.' }));
});

server.listen(env.API_PORT, () => {
  logger.info('api service listening', { port: env.API_PORT });
});

function shutdown(signal: string) {
  logger.info('shutting down', { signal });
  server.close(() => process.exit(0));
  // Force-exit if a connection refuses to drain.
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
