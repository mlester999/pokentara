/**
 * Load `services/game-server/.env` into process.env when present, matching
 * the services/api convention. Existing process.env values always win
 * (same as Node's --env-file).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadDotEnv(cwd: string = process.cwd()): void {
  const envPath = resolve(cwd, '.env');
  if (!existsSync(envPath)) return;
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}
