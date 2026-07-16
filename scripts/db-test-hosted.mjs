#!/usr/bin/env node
/**
 * Hosted database-test safety gate.
 *
 * Running the pgTAP suite against the HOSTED project is an owner action.
 * This wrapper refuses to execute unless every safety condition holds:
 *
 *  - RUN_HOSTED_SUPABASE_TESTS=true      (the hosted-test gate)
 *  - SUPABASE_REMOTE_WRITES_APPROVED=true (tests create temp data)
 *  - a project is linked                  (supabase/.temp/project-ref)
 *
 * The suite itself runs in one rolled-back transaction with synthetic
 * accounts only — but never point it at a database holding real players.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const refuse = (lines) => {
  console.error(['Refusing to run hosted database tests.', '', ...lines].join('\n'));
  process.exit(1);
};

if (process.env.RUN_HOSTED_SUPABASE_TESTS !== 'true') {
  refuse([
    'RUN_HOSTED_SUPABASE_TESTS is not "true". This gate exists so hosted',
    'tests only ever run as an explicit owner action:',
    '',
    '  RUN_HOSTED_SUPABASE_TESTS=true SUPABASE_REMOTE_WRITES_APPROVED=true pnpm db:test:hosted',
  ]);
}
if (process.env.SUPABASE_REMOTE_WRITES_APPROVED !== 'true') {
  refuse([
    'SUPABASE_REMOTE_WRITES_APPROVED is not "true". The pgTAP suite writes',
    'temporary rows (rolled back), so the remote-write gate must also be',
    'open for the same invocation.',
  ]);
}

const refFile = path.join(repoRoot, 'supabase/.temp/project-ref');
if (!existsSync(refFile)) {
  refuse([
    'No Supabase project is linked (supabase/.temp/project-ref missing).',
    'Link the intended project first: pnpm exec supabase link --project-ref <project-ref>',
  ]);
}

const projectRef = readFileSync(refFile, 'utf8').trim();
console.log(`Target project (linked): ${projectRef}`);
console.log('Running the hosted pgTAP suite (single rolled-back transaction)…');

const result = spawnSync('pnpm', ['exec', 'supabase', 'test', 'db', '--linked'], {
  stdio: 'inherit',
  cwd: repoRoot,
});
process.exit(result.status ?? 1);
