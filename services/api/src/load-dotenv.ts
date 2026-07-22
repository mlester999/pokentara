/**
 * Load `services/api/.env` into process.env when present.
 *
 * Vite/Next load their own env files automatically; the API process does not.
 * Without this, a fully configured services/api/.env is ignored, auth stays
 * "disabled", account routes return 503 without CORS, and the game client
 * surfaces a misleading "could not reach Pokentara services" network error.
 *
 * Existing process.env values always win (same as Node's --env-file).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadDotEnv(cwd: string = process.cwd()): void {
  const envPath = resolve(cwd, '.env');
  if (!existsSync(envPath)) return;
  // Node 20.12+ / 22 (engines: >=22). Prefer the built-in loader over a
  // third-party dependency so production start and local tsx share one path.
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}
