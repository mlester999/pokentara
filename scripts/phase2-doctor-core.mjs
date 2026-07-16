/**
 * Phase 2 hosted-readiness doctor — CORE (pure, unit-tested).
 *
 * Strictly read-only: takes an environment snapshot and a filesystem
 * adapter, returns a report. It never executes remote commands, never
 * mutates anything and never includes secret VALUES — secret variables are
 * reported only as set/missing.
 */

import {
  SIGNING_KEY_DIR,
  SIGNING_KEY_FILES,
  checkConfiguredKeyAgainstImportJwk,
  classifyPrivateKeyPem,
} from './signing-key-core.mjs';

export const SECRET_KEYS = [
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_DATABASE_URL',
  'POKENTARA_JWT_PRIVATE_KEY',
  // Legacy: no longer used anywhere, but still guarded against leaking.
  'SUPABASE_JWT_SECRET',
];

/** Legacy secrets: never expected, rendered only when (wrongly) still set. */
const LEGACY_SECRET_KEYS = ['SUPABASE_JWT_SECRET'];

const GROUP_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'POKENTARA_JWT_PRIVATE_KEY',
  'POKENTARA_JWT_KEY_ID',
  'WEB_ORIGIN',
  'GAME_ORIGIN',
];

const SIGNING_KEY_PROBLEMS = {
  malformed: 'POKENTARA_JWT_PRIVATE_KEY is not a parseable PKCS#8 PEM or base64-encoded PEM',
  'not-private': 'POKENTARA_JWT_PRIVATE_KEY holds a PUBLIC key — the API needs the PRIVATE key',
  'wrong-type': 'POKENTARA_JWT_PRIVATE_KEY is not an elliptic-curve key (ES256 requires EC P-256)',
  'wrong-curve': 'POKENTARA_JWT_PRIVATE_KEY is not P-256 (ES256 requires prime256v1)',
};

const AUTH_MODES = ['hosted', 'fake', 'disabled'];

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ exists(path: string): boolean; readdir(path: string): string[]; readFile?(path: string): string | null }} fs
 * @returns {{ checks: Array<{ status: 'PASS'|'WARNING'|'BLOCKED', name: string, detail: string }>, summary: 'PASS'|'WARNING'|'BLOCKED' }}
 */
export function runDoctor(env, fs) {
  /** @type {Array<{ status: 'PASS'|'WARNING'|'BLOCKED', name: string, detail: string }>} */
  const checks = [];
  const add = (status, name, detail) => checks.push({ status, name, detail });

  // 1. Supabase CLI (pinned through the repo; no command is executed).
  add(
    fs.exists('node_modules/.bin/supabase') ? 'PASS' : 'BLOCKED',
    'supabase-cli',
    fs.exists('node_modules/.bin/supabase')
      ? 'pinned CLI installed (node_modules/.bin/supabase)'
      : 'supabase CLI missing — run pnpm install',
  );

  // 2. Server authentication mode.
  const mode = (env.POKENTARA_AUTH_MODE ?? '').trim().toLowerCase();
  if (mode === 'hosted') {
    add('PASS', 'auth-mode', 'POKENTARA_AUTH_MODE=hosted');
  } else if (mode === 'fake' || mode === 'disabled') {
    add('WARNING', 'auth-mode', `POKENTARA_AUTH_MODE=${mode} — development only, never production`);
  } else if (mode === '') {
    add('WARNING', 'auth-mode', 'POKENTARA_AUTH_MODE not set (development default: disabled)');
  } else {
    add('BLOCKED', 'auth-mode', `POKENTARA_AUTH_MODE is invalid (must be ${AUTH_MODES.join('/')})`);
  }

  // 3. Supabase group (presence only — never values).
  const present = GROUP_KEYS.filter((key) => (env[key] ?? '') !== '');
  const missing = GROUP_KEYS.filter((key) => (env[key] ?? '') === '');
  if (present.length === GROUP_KEYS.length) {
    add('PASS', 'supabase-group', 'all required Supabase variables are set');
  } else if (present.length === 0) {
    add('BLOCKED', 'supabase-group', `owner configuration missing: ${missing.join(', ')}`);
  } else {
    add('BLOCKED', 'supabase-group', `partial Supabase group — missing: ${missing.join(', ')}`);
  }

  // 3b. Pokentara-owned ES256 signing key — format checks only, never values.
  const privateKey = env.POKENTARA_JWT_PRIVATE_KEY ?? '';
  let privateKeyParses = false;
  if (privateKey !== '') {
    const problem = classifyPrivateKeyPem(privateKey);
    privateKeyParses = problem === 'ok';
    add(
      problem === 'ok' ? 'PASS' : 'BLOCKED',
      'signing-key',
      problem === 'ok'
        ? 'POKENTARA_JWT_PRIVATE_KEY parses as a PRIVATE EC P-256 (ES256) key'
        : SIGNING_KEY_PROBLEMS[problem],
    );
  }
  const keyId = env.POKENTARA_JWT_KEY_ID ?? '';
  if (keyId !== '') {
    add(
      /^[A-Za-z0-9_.-]{1,128}$/.test(keyId) ? 'PASS' : 'BLOCKED',
      'signing-key',
      /^[A-Za-z0-9_.-]{1,128}$/.test(keyId)
        ? 'POKENTARA_JWT_KEY_ID format is valid'
        : 'POKENTARA_JWT_KEY_ID must be 1-128 chars of A-Z a-z 0-9 _ . -',
    );
  }
  const algorithm = env.POKENTARA_JWT_ALGORITHM ?? '';
  if (algorithm !== '' && algorithm !== 'ES256') {
    add('BLOCKED', 'signing-key', 'POKENTARA_JWT_ALGORITHM must be ES256');
  }
  for (const [key, fallback] of [
    ['POKENTARA_JWT_ISSUER', 'pokentara-api'],
    ['POKENTARA_JWT_AUDIENCE', 'authenticated'],
  ]) {
    const value = env[key] ?? '';
    if (value === '') {
      add('PASS', 'signing-key', `${key} not set — the API defaults it to "${fallback}"`);
    } else {
      add(
        value.length <= 256 ? 'PASS' : 'BLOCKED',
        'signing-key',
        value.length <= 256 ? `${key} is set` : `${key} exceeds 256 characters`,
      );
    }
  }

  // 3c. The legacy shared Supabase JWT secret is no longer a signer anywhere;
  // a set value means stale configuration the API will refuse at startup.
  if ((env.SUPABASE_JWT_SECRET ?? '') !== '') {
    add(
      'BLOCKED',
      'legacy-jwt-secret',
      'SUPABASE_JWT_SECRET is set but no longer used — remove it. Wallet JWTs are ' +
        'ES256-signed with POKENTARA_JWT_PRIVATE_KEY; Supabase verifies them through ' +
        'its imported JWT signing key (JWKS).',
    );
  }

  // 3d. Supabase signing-key import + activation readiness. The supported
  // Supabase workflow imports the PRIVATE JWK into the project's JWT
  // Signing Keys dashboard, where it starts on standby and must then be
  // ACTIVATED; Supabase exposes only the public portion via JWKS. The
  // doctor cannot see remote configuration, so the owner acknowledges each
  // step explicitly — acknowledgments are honest bookkeeping, not proof;
  // real acceptance is the hosted JWT/RLS validation after link and push.
  if ((env.POKENTARA_JWT_PUBLIC_KEY_IMPORTED ?? '') !== '') {
    add(
      'BLOCKED',
      'signing-key-import',
      'POKENTARA_JWT_PUBLIC_KEY_IMPORTED is obsolete — the Supabase workflow imports the ' +
        'PRIVATE JWK, not a public PEM. Remove it and use ' +
        'POKENTARA_JWT_SIGNING_KEY_IMPORTED / POKENTARA_JWT_SIGNING_KEY_ACTIVATED.',
    );
  }
  const jwkImported = (env.POKENTARA_JWT_SIGNING_KEY_IMPORTED ?? '').toLowerCase() === 'true';
  const jwkActivated = (env.POKENTARA_JWT_SIGNING_KEY_ACTIVATED ?? '').toLowerCase() === 'true';
  if (mode === 'hosted') {
    add(
      jwkImported ? 'PASS' : 'BLOCKED',
      'signing-key-import',
      jwkImported
        ? 'owner acknowledged the private JWK is imported into Supabase (JWT Signing Keys)'
        : `import ${SIGNING_KEY_FILES.importJwk} into Supabase (JWT Signing Keys), then set ` +
            'POKENTARA_JWT_SIGNING_KEY_IMPORTED=true (see docs/phase2-owner-setup.md)',
    );
    add(
      jwkActivated ? 'PASS' : 'BLOCKED',
      'signing-key-activation',
      jwkActivated
        ? 'owner acknowledged the imported key is ACTIVATED (in use)'
        : 'activate the imported key in the Supabase dashboard (standby → in use), then set ' +
            'POKENTARA_JWT_SIGNING_KEY_ACTIVATED=true',
    );
    if (jwkImported && jwkActivated) {
      add(
        'WARNING',
        'jwks-verification',
        'import/activation acknowledged — real acceptance still pending: after linking and ' +
          "pushing, confirm the project's JWKS endpoint lists the kid and run the hosted " +
          'player-JWT/RLS validation',
      );
    }
  } else if (privateKey !== '' && (!jwkImported || !jwkActivated)) {
    add(
      'WARNING',
      'signing-key-import',
      'signing key configured but the Supabase private-JWK import/activation is not ' +
        'acknowledged (POKENTARA_JWT_SIGNING_KEY_IMPORTED/_ACTIVATED) — required before ' +
        'hosted mode',
    );
  }

  // 3e. Local import-JWK artifact + consistency with the configured key.
  const importJwkPath = `${SIGNING_KEY_DIR}/${SIGNING_KEY_FILES.importJwk}`;
  if (mode === 'hosted' || privateKey !== '') {
    if (!fs.exists(importJwkPath)) {
      add(
        'WARNING',
        'signing-key-artifacts',
        `${importJwkPath} not found locally — generate with ` +
          'node scripts/generate-jwt-signing-key.mjs (or keep artifacts elsewhere; then ' +
          'consistency cannot be checked here). Run pnpm phase2:verify-signing-key.',
      );
    } else if (privateKeyParses && (env.POKENTARA_JWT_KEY_ID ?? '') !== '' && fs.readFile) {
      const content = fs.readFile(importJwkPath);
      if (content === null) {
        add('WARNING', 'signing-key-artifacts', `${importJwkPath} exists but is unreadable`);
      } else {
        const result = checkConfiguredKeyAgainstImportJwk(
          privateKey,
          content,
          env.POKENTARA_JWT_KEY_ID ?? '',
        );
        add(result.ok ? 'PASS' : 'BLOCKED', 'signing-key-artifacts', result.detail);
      }
    }
  }

  // 4. Project URL / ref formats.
  if ((env.SUPABASE_URL ?? '') !== '') {
    add(
      /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(env.SUPABASE_URL) ? 'PASS' : 'WARNING',
      'supabase-url',
      /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(env.SUPABASE_URL)
        ? 'SUPABASE_URL has the expected hosted format'
        : 'SUPABASE_URL does not look like https://<project-ref>.supabase.co',
    );
  }
  if ((env.SUPABASE_PROJECT_REF ?? '') !== '') {
    add(
      /^[a-z0-9]{20}$/.test(env.SUPABASE_PROJECT_REF) ? 'PASS' : 'BLOCKED',
      'project-ref',
      /^[a-z0-9]{20}$/.test(env.SUPABASE_PROJECT_REF)
        ? 'SUPABASE_PROJECT_REF format is valid'
        : 'SUPABASE_PROJECT_REF must be 20 lowercase alphanumerics',
    );
  } else {
    add('WARNING', 'project-ref', 'SUPABASE_PROJECT_REF not set (needed to link)');
  }

  // 5. Origins.
  for (const key of ['WEB_ORIGIN', 'GAME_ORIGIN', 'API_ORIGIN']) {
    const value = env[key] ?? '';
    if (value === '') {
      if (key !== 'API_ORIGIN') add('WARNING', 'origins', `${key} not set`);
      continue;
    }
    add(
      isHttpUrl(value) ? 'PASS' : 'BLOCKED',
      'origins',
      isHttpUrl(value) ? `${key} is a valid origin` : `${key} is not a valid http(s) URL`,
    );
  }
  const cors = env.CORS_ALLOWED_ORIGINS ?? '';
  if (cors.includes('*')) {
    add('BLOCKED', 'cors', 'CORS_ALLOWED_ORIGINS contains a wildcard — forbidden with credentials');
  } else if (cors !== '') {
    const bad = cors
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '' && !isHttpUrl(s));
    add(
      bad.length === 0 ? 'PASS' : 'BLOCKED',
      'cors',
      bad.length === 0
        ? 'CORS allowlist parses cleanly'
        : 'CORS allowlist contains invalid origins',
    );
  }

  // 6. Cookie configuration.
  const sameSite = (env.AUTH_COOKIE_SAME_SITE ?? '').toLowerCase();
  if (sameSite !== '' && !['lax', 'strict', 'none'].includes(sameSite)) {
    add('BLOCKED', 'cookies', 'AUTH_COOKIE_SAME_SITE must be lax, strict or none');
  } else if (sameSite === 'none' && env.AUTH_COOKIE_SECURE === 'false') {
    add('BLOCKED', 'cookies', 'SameSite=None requires Secure');
  } else if (env.AUTH_COOKIE_SECURE === 'false') {
    add('WARNING', 'cookies', 'AUTH_COOKIE_SECURE=false — never allowed in production');
  } else {
    add('PASS', 'cookies', 'cookie configuration is valid');
  }
  const domain = env.AUTH_COOKIE_DOMAIN ?? '';
  if (domain !== '' && (domain.includes('://') || domain.includes('/'))) {
    add('BLOCKED', 'cookies', 'AUTH_COOKIE_DOMAIN must be a bare domain (e.g. .pokentara.example)');
  }

  // 7. Safety gates — both must be closed outside an approved owner action.
  for (const [key, action] of [
    ['SUPABASE_REMOTE_WRITES_APPROVED', 'remote writes (db push)'],
    ['RUN_HOSTED_SUPABASE_TESTS', 'hosted database tests'],
  ]) {
    const value = (env[key] ?? '').toLowerCase();
    if (value === 'true') {
      add('WARNING', 'gates', `${key}=true — ${action} are ENABLED; set back to false after use`);
    } else {
      add('PASS', 'gates', `${key} is closed (${action} blocked)`);
    }
  }

  // 8. Repository artifacts.
  const migrationsDir = 'supabase/migrations';
  if (!fs.exists(migrationsDir)) {
    add('BLOCKED', 'migrations', 'supabase/migrations directory missing');
  } else {
    const files = fs.readdir(migrationsDir).filter((f) => f.endsWith('.sql'));
    if (files.length === 0) {
      add('BLOCKED', 'migrations', 'no migration files found');
    } else {
      const timestamps = files.map((f) => f.slice(0, 14));
      const wellFormed = timestamps.every((t) => /^\d{14}$/.test(t));
      const ordered = [...files].sort().join(',') === files.slice().sort().join(',');
      add(
        wellFormed && ordered ? 'PASS' : 'BLOCKED',
        'migrations',
        wellFormed && ordered
          ? `${files.length} migration(s), timestamp-ordered`
          : 'migration filenames must start with a 14-digit timestamp',
      );
    }
  }
  add(
    fs.exists('supabase/tests/database') ? 'PASS' : 'WARNING',
    'pgtap-suite',
    fs.exists('supabase/tests/database')
      ? 'hosted pgTAP suite present'
      : 'hosted pgTAP suite missing',
  );
  add(
    fs.exists('supabase/config.toml') ? 'PASS' : 'WARNING',
    'supabase-config',
    fs.exists('supabase/config.toml')
      ? 'supabase/config.toml present'
      : 'supabase/config.toml missing',
  );
  add(
    fs.exists('docs/phase2-owner-setup.md') ? 'PASS' : 'WARNING',
    'owner-docs',
    fs.exists('docs/phase2-owner-setup.md')
      ? 'owner setup guide present'
      : 'docs/phase2-owner-setup.md missing',
  );

  // 9. Link state (read-only marker written by `supabase link`).
  add(
    fs.exists('supabase/.temp/project-ref') ? 'PASS' : 'WARNING',
    'project-link',
    fs.exists('supabase/.temp/project-ref')
      ? 'a Supabase project is linked'
      : 'no project linked yet (owner action: pnpm exec supabase link)',
  );

  const summary = checks.some((c) => c.status === 'BLOCKED')
    ? 'BLOCKED'
    : checks.some((c) => c.status === 'WARNING')
      ? 'WARNING'
      : 'PASS';
  return { checks, summary };
}

/** Render the report; guarantees no secret VALUES can appear. */
export function renderReport(report, env) {
  const lines = ['Pokentara Phase 2 hosted-readiness doctor (read-only)', ''];
  for (const check of report.checks) {
    lines.push(`  [${check.status.padEnd(7)}] ${check.name}: ${check.detail}`);
  }
  lines.push('');
  for (const key of SECRET_KEYS) {
    const set = (env[key] ?? '') !== '';
    if (LEGACY_SECRET_KEYS.includes(key)) {
      // Legacy secrets are never expected: absence is the healthy state and
      // is not worth a line; presence is called out for removal.
      if (set) lines.push(`  secret ${key}: set (value hidden) — legacy, remove it`);
      continue;
    }
    lines.push(`  secret ${key}: ${set ? 'set (value hidden)' : 'missing'}`);
  }
  lines.push('');
  lines.push(`Overall: ${report.summary}`);
  if (report.summary === 'BLOCKED') {
    lines.push('Owner configuration or repository artifacts are missing — see BLOCKED lines.');
  } else if (report.summary === 'WARNING') {
    lines.push('Locally ready with caveats. Remote actions stay blocked until the owner');
    lines.push('links the project and explicitly opens the safety gates.');
  } else {
    lines.push('Ready. Remote actions still require the owner to open the safety gates.');
  }
  const text = lines.join('\n');
  for (const key of SECRET_KEYS) {
    const value = env[key];
    if (value && value.length > 3 && text.includes(value)) {
      throw new Error(`doctor rendering leaked the value of ${key}`);
    }
  }
  return text;
}
