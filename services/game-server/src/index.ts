/**
 * Pokentara game-server — Phase 1 shell.
 *
 * Authoritative multiplayer rooms (Colyseus) are a Phase 3 deliverable.
 * Phase 1 ships only this process shell with a health endpoint so the
 * monorepo topology, env validation and deployment shape are proven early.
 * No room, socket or world-state code exists yet by design.
 */
import { createServer } from 'node:http';
import { z } from 'zod';
import { gameBrand, gameConfig } from '@pokentara/config';
import { createLogger, validateEnv } from '@pokentara/observability';

const env = validateEnv(
  z.object({
    GAME_SERVER_PORT: z.coerce.number().int().min(1).max(65535).default(4002),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  }),
  process.env,
);

const logger = createLogger({ service: 'game-server', level: env.LOG_LEVEL });
const startedAt = Date.now();

const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        service: 'game-server',
        game: gameBrand.name,
        phase: gameConfig.build.phase,
        version: gameConfig.build.version,
        multiplayer: 'not-implemented (Phase 3)',
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'not_found', message: 'Unknown route.' }));
});

server.listen(env.GAME_SERVER_PORT, () => {
  logger.info('game-server shell listening', { port: env.GAME_SERVER_PORT });
});

function shutdown(signal: string) {
  logger.info('shutting down', { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
