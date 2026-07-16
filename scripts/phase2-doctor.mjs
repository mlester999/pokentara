#!/usr/bin/env node
/**
 * Phase 2 hosted-readiness doctor — CLI wrapper.
 *
 * READ-ONLY by design: it inspects local environment variables, local .env
 * files and repository artifacts. It never links a project, never pushes
 * migrations, never touches remote configuration, never creates users and
 * never prints a secret value.
 *
 * Usage: pnpm phase2:doctor
 * Exit code: 0 (PASS/WARNING) or 1 (BLOCKED).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderReport, runDoctor } from './phase2-doctor-core.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Minimal KEY=VALUE .env parser (no expansion; quotes trimmed). */
function parseEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || line.trim().startsWith('#')) continue;
    out[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

// What the services would see: local .env files, with real env winning.
const env = {
  ...parseEnvFile(path.join(repoRoot, '.env')),
  ...parseEnvFile(path.join(repoRoot, 'services/api/.env')),
  ...process.env,
};

const fsAdapter = {
  exists: (p) => existsSync(path.join(repoRoot, p)),
  readdir: (p) => readdirSync(path.join(repoRoot, p)),
  readFile: (p) => {
    try {
      return readFileSync(path.join(repoRoot, p), 'utf8');
    } catch {
      return null;
    }
  },
};

const report = runDoctor(env, fsAdapter);
console.log(renderReport(report, env));
process.exit(report.summary === 'BLOCKED' ? 1 : 0);
