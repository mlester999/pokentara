#!/usr/bin/env node
/**
 * Remote-write safety gate for hosted Supabase migrations.
 *
 * `pnpm db:push` refuses to touch the hosted database unless the owner has
 * explicitly set SUPABASE_REMOTE_WRITES_APPROVED=true in the environment.
 * A missing or false value stops before any remote mutation, as required by
 * the Phase 2 policy. Migration files can always be written and reviewed
 * locally regardless of this gate.
 */
import { spawnSync } from 'node:child_process';

const approved = process.env.SUPABASE_REMOTE_WRITES_APPROVED === 'true';

if (!approved) {
  console.error(
    [
      'Refusing to push migrations to the hosted Supabase project.',
      '',
      'SUPABASE_REMOTE_WRITES_APPROVED is not "true". This gate exists so',
      'no automated process can mutate the hosted database without the',
      'owner explicitly approving remote writes for this invocation:',
      '',
      '  SUPABASE_REMOTE_WRITES_APPROVED=true pnpm db:push',
      '',
      'The project must also be linked first (see README → Owner setup).',
    ].join('\n'),
  );
  process.exit(1);
}

const result = spawnSync('pnpm', ['exec', 'supabase', 'db', 'push', '--linked'], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
