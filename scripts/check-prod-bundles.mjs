#!/usr/bin/env node
/**
 * Production-bundle credential scan (read-only).
 *
 * Proves that the built production artifacts contain none of the fake
 * development-harness credentials or fixtures. Run AFTER `pnpm build`:
 *
 *   pnpm verify:prod-bundles
 *
 * Scans every text artifact under the production output directories for
 * the fake-harness markers. Exits 1 listing file and marker (never the
 * surrounding content) on any hit; exits 2 when an expected output
 * directory is missing (build first).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Markers that identify the fake harness and its wallet-seed fixtures. */
const MARKERS = [
  'pokentara-fake-wallet', // fake-wallet seed derivation tag (fake-wallets.ts)
  'fake-anon-key-local-harness-only',
  'fake-service-key-local-harness-only',
  'fake.supabase.local',
  // Committed test-only ES256 signing key (testing/test-signing-key.ts):
  // the module label plus distinctive slices of the private key in BOTH its
  // PEM body (base64, `/`) and JWK `d` (base64url, `_`) encodings.
  'pokentara-test-signing-key',
  'jil6GtsL/5hvMqu4',
  'jil6GtsL_5hvMqu4',
  // Local signing-key artifact names/paths: none of the generator's output
  // (or code referencing it) may ever reach a production bundle.
  'pokentara-jwt-es256.import.jwk',
  '.secrets/pokentara-jwt',
  // Phase 3: the committed fake realtime ticket secret lives in the
  // SERVER-ONLY ticket module (realtime-protocol/ticket). Browser bundles
  // treat tickets as opaque strings and must never contain this module.
  'pokentara-fake-realtime-ticket-secret-dev-only',
];

/** Production build outputs. `.next/cache` holds only local build caches. */
const TARGETS = [
  { name: 'apps/web', dir: 'apps/web/.next', skip: ['cache'] },
  { name: 'apps/game', dir: 'apps/game/dist', skip: [] },
  { name: 'services/api', dir: 'services/api/dist', skip: [] },
];

const TEXT_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.json',
  '.txt',
  '.map',
  '.rsc',
  '.body',
]);

function* walk(dir, skip) {
  for (const entry of readdirSync(dir)) {
    if (skip.includes(entry)) continue;
    const full = path.join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) yield* walk(full, skip);
    else yield full;
  }
}

let scanned = 0;
const hits = [];
let missing = false;

for (const target of TARGETS) {
  const dir = path.join(repoRoot, target.dir);
  if (!existsSync(dir)) {
    console.error(`MISSING ${target.dir} — run pnpm build first.`);
    missing = true;
    continue;
  }
  for (const file of walk(dir, target.skip)) {
    const extension = path.extname(file);
    if (!TEXT_EXTENSIONS.has(extension) && extension !== '') continue;
    let content;
    try {
      content = readFileSync(file, 'utf8');
    } catch {
      continue; // binary or unreadable — not a text bundle artifact
    }
    scanned += 1;
    for (const marker of MARKERS) {
      if (content.includes(marker)) {
        hits.push({ file: path.relative(repoRoot, file), marker });
      }
    }
  }
  console.log(`scanned ${target.name} (${target.dir})`);
}

if (missing) process.exit(2);
if (hits.length > 0) {
  console.error('\nFAKE-CREDENTIAL MARKERS FOUND IN PRODUCTION ARTIFACTS:');
  for (const hit of hits) console.error(`  ${hit.file}: contains "${hit.marker}"`);
  process.exit(1);
}
console.log(`\nOK: ${scanned} text artifacts scanned, no fake-credential markers present.`);
