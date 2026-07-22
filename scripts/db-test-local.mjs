#!/usr/bin/env node
/**
 * Docker-free local database verification.
 *
 * Boots a THROWAWAY PostgreSQL cluster in a temp directory, applies the
 * Supabase shim (roles + auth schema stand-ins), applies EVERY migration
 * in timestamp order, runs the behavioral test suites and tears
 * everything down.
 * Nothing touches any real database; no network, no Docker, no Supabase
 * credentials involved.
 *
 * Requires local PostgreSQL 15+ binaries. Search order:
 *   1. PG_BIN environment variable (path to the bin directory)
 *   2. initdb on PATH
 *   3. common install locations (Homebrew, EDB installer)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function findPgBin() {
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(process.env.PG_BIN);
  const which = spawnSync('which', ['initdb'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) {
    candidates.push(path.dirname(which.stdout.trim()));
  }
  for (const version of [18, 17, 16, 15]) {
    candidates.push(`/Library/PostgreSQL/${version}/bin`);
    candidates.push(`/opt/homebrew/opt/postgresql@${version}/bin`);
    candidates.push(`/usr/lib/postgresql/${version}/bin`);
  }
  return candidates.find((dir) => existsSync(path.join(dir, 'initdb')));
}

const pgBin = findPgBin();
if (!pgBin) {
  console.error(
    'No local PostgreSQL binaries found (need 15+). Set PG_BIN to the bin\n' +
      'directory of a PostgreSQL installation, or install PostgreSQL.\n' +
      'Database tests were NOT executed.',
  );
  process.exit(2);
}

const workDir = mkdtempSync(path.join(tmpdir(), 'pokentara-dbtest-'));
const dataDir = path.join(workDir, 'data');
const socketDir = path.join(workDir, 'socket');
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const run = (cmd, args, opts = {}) =>
  execFileSync(path.join(pgBin, cmd), args, { stdio: 'inherit', ...opts });

let started = false;
try {
  console.log(`Using PostgreSQL binaries at ${pgBin}`);
  execFileSync('mkdir', ['-p', socketDir]);
  run('initdb', ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--no-instructions'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  // Unix socket only — no TCP port, so no conflicts with anything running.
  run('pg_ctl', [
    '-D',
    dataDir,
    '-o',
    `-c listen_addresses='' -k ${socketDir}`,
    '-l',
    path.join(workDir, 'postgres.log'),
    'start',
  ]);
  started = true;

  const psqlBase = ['-v', 'ON_ERROR_STOP=1', '-h', socketDir, '-U', 'postgres'];
  run('psql', [...psqlBase, '-d', 'postgres', '-c', 'create database pokentara_test']);
  const psql = (file) =>
    run('psql', [...psqlBase, '-d', 'pokentara_test', '-q', '-f', path.join(repoRoot, file)]);

  const migrations = readdirSync(path.join(repoRoot, 'supabase/migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();

  console.log('Applying Supabase shim…');
  psql('supabase/tests/local/supabase-shim.sql');
  for (const migration of migrations) {
    console.log(`Applying migration ${migration}…`);
    psql(`supabase/migrations/${migration}`);
  }
  console.log('Running Phase 2 behavioral tests…');
  psql('supabase/tests/local/behavior-tests.sql');
  console.log('Running Phase 3 behavioral tests…');
  psql('supabase/tests/local/behavior-tests-phase3.sql');

  // Also EXECUTE the hosted pgTAP suite against a second clean database via
  // the minimal pgTAP shim (the real extension only exists on hosted
  // Supabase); the `create extension pgtap` line is dropped for the run.
  console.log('Validating the hosted pgTAP suite via the local shim…');
  run('psql', [...psqlBase, '-d', 'postgres', '-c', 'create database pokentara_pgtap']);
  const pgtapPsql = (args) => run('psql', [...psqlBase, '-d', 'pokentara_pgtap', '-q', ...args]);
  pgtapPsql(['-f', path.join(repoRoot, 'supabase/tests/local/supabase-shim.sql')]);
  for (const migration of migrations) {
    pgtapPsql(['-f', path.join(repoRoot, `supabase/migrations/${migration}`)]);
  }
  pgtapPsql(['-f', path.join(repoRoot, 'supabase/tests/local/pgtap-shim.sql')]);
  const pgtapSuites = readdirSync(path.join(repoRoot, 'supabase/tests/database'))
    .filter((name) => name.endsWith('.test.sql'))
    .sort();
  for (const suite of pgtapSuites) {
    console.log(`Validating hosted pgTAP suite ${suite}…`);
    const pgtapSuite = readFileSync(
      path.join(repoRoot, `supabase/tests/database/${suite}`),
      'utf8',
    ).replace(/^create extension if not exists pgtap.*$/m, '-- (pgtap shimmed locally)');
    const pgtapTemp = path.join(workDir, `pgtap-${suite}`);
    writeFileSync(pgtapTemp, pgtapSuite);
    run('psql', [...psqlBase, '-d', 'pokentara_pgtap', '-q', '-f', pgtapTemp]);
  }

  console.log('\nAll local database tests passed.');
} catch (error) {
  console.error('\nLocal database tests FAILED.');
  console.error(String(error?.message ?? error));
  process.exitCode = 1;
} finally {
  if (started) {
    try {
      run('pg_ctl', ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
    } catch {
      // best effort
    }
  }
  rmSync(workDir, { recursive: true, force: true });
}
