/**
 * Pokentara API service entry point.
 *
 * Phase 2: the trusted authentication and session gateway (see server.ts).
 * Without the Supabase environment group the service still starts, serves
 * /health and answers every account endpoint with 503 auth-not-configured,
 * so Phase 1 behavior and health checks keep working unchanged.
 */
import { createLogger } from '@pokentara/observability';
import { loadEnv } from './env';
import { createSupabaseGateway } from './gateway';
import { loadDotEnv } from './load-dotenv';
import { buildServer } from './server';

// services/api/.env is the documented owner config path — load it before
// validating env so hosted mode actually picks up Supabase + JWT settings.
loadDotEnv();

const env = loadEnv(process.env);
const logger = createLogger({ service: 'api', level: env.logLevel });

if (env.authMode === 'fake') {
  // The fake gateway lives in src/testing and is not part of this bundle;
  // the real service must never serve fake sessions.
  logger.error('POKENTARA_AUTH_MODE=fake is only valid for the development harness', {
    hint: 'run pnpm --filter @pokentara/service-api dev:fake instead',
  });
  process.exit(1);
}
if (env.authModeDefaulted) {
  logger.info('POKENTARA_AUTH_MODE not set; defaulting to "disabled" (development only)', {
    hint: 'account endpoints answer 503 until a mode is set',
  });
}

const gateway =
  env.authMode === 'hosted' && env.account ? createSupabaseGateway(env.account, logger) : null;
const app = await buildServer({ env, gateway, logger });

try {
  await app.listen({ port: env.port, host: '0.0.0.0' });
  logger.info('api service listening', {
    port: env.port,
    authMode: env.authMode,
    accountsConfigured: env.account !== null,
  });
} catch (error) {
  logger.error('api service failed to start', {
    message: error instanceof Error ? error.message : 'unknown',
  });
  process.exit(1);
}

function shutdown(signal: string) {
  logger.info('shutting down', { signal });
  void app.close().then(() => process.exit(0));
  // Force-exit if a connection refuses to drain.
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
