#!/usr/bin/env node
/**
 * Signing-key consistency verification — CLI wrapper.
 *
 * LOCAL AND READ-ONLY: reads the generated key artifacts (default:
 * .secrets/pokentara-jwt/) plus the configured POKENTARA_JWT_KEY_ID from
 * local .env files, and checks that everything belongs to ONE ES256 P-256
 * keypair with one consistent kid. It performs no remote action and never
 * prints private material.
 *
 * Usage: pnpm phase2:verify-signing-key [-- <artifact-dir>]
 * Exit code: 0 (PASS/WARNING) or 1 (BLOCKED).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SIGNING_KEY_DIR,
  SIGNING_KEY_FILES,
  renderSigningKeyReport,
  verifySigningKeyArtifacts,
} from './signing-key-core.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(repoRoot, process.argv[2] ?? SIGNING_KEY_DIR);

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

const env = {
  ...parseEnvFile(path.join(repoRoot, '.env')),
  ...parseEnvFile(path.join(repoRoot, 'services/api/.env')),
  ...process.env,
};

const read = (name) => {
  const file = path.join(dir, name);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};

const privatePem = read(SIGNING_KEY_FILES.privatePem);
const importJwkJson = read(SIGNING_KEY_FILES.importJwk);

const report = verifySigningKeyArtifacts({
  privatePem,
  importJwkJson,
  publicPem: read(SIGNING_KEY_FILES.publicPem),
  publicJwkJson: read(SIGNING_KEY_FILES.publicJwk),
  metadataJson: read(SIGNING_KEY_FILES.metadata),
  expectedKid: env.POKENTARA_JWT_KEY_ID ?? null,
});

console.log(`Artifact directory: ${dir}`);
console.log(renderSigningKeyReport(report, { privatePem, importJwkJson }));
process.exit(report.summary === 'BLOCKED' ? 1 : 0);
