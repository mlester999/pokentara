#!/usr/bin/env node
/**
 * Generate the Pokentara ES256 (EC P-256) JWT signing key — LOCAL ONLY.
 *
 * One execution creates ONE keypair and every artifact both sides need,
 * in a gitignored directory (default: .secrets/pokentara-jwt/):
 *
 *   pokentara-jwt-es256.private.pem      (0600) PKCS#8 private key — the
 *                                        API's POKENTARA_JWT_PRIVATE_KEY
 *   pokentara-jwt-es256.import.jwk.json  (0600) import-ready PRIVATE JWK
 *                                        (includes `d`) for the Supabase
 *                                        JWT Signing Keys dashboard import;
 *                                        field set matches the official
 *                                        `supabase gen signing-key` output
 *   pokentara-jwt-es256.public.pem       (0644) SPKI public key — local
 *                                        verification only
 *   pokentara-jwt-es256.public.jwk.json  (0644) public JWK (no `d`)
 *   pokentara-jwt-es256.metadata.json    (0644) kid, algorithm, curve,
 *                                        created-at, public fingerprint,
 *                                        filenames — no secret material
 *   pokentara-jwt-es256.env              (0600) ready-to-copy
 *                                        services/api/.env lines
 *
 * The terminal output never contains private material (no private PEM, no
 * private JWK, no `d`, no env-ready key value). Supabase keeps the imported
 * private JWK and will NOT let you extract it afterward — the files above
 * are your only copy; store them securely.
 *
 * Usage: node scripts/generate-jwt-signing-key.mjs [out-dir] [--force]
 */
import { createHash, createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const force = args.includes('--force');
const outDir = path.resolve(
  repoRoot,
  args.find((a) => !a.startsWith('--')) ?? '.secrets/pokentara-jwt',
);

const names = {
  privatePem: 'pokentara-jwt-es256.private.pem',
  importJwk: 'pokentara-jwt-es256.import.jwk.json',
  publicPem: 'pokentara-jwt-es256.public.pem',
  publicJwk: 'pokentara-jwt-es256.public.jwk.json',
  metadata: 'pokentara-jwt-es256.metadata.json',
  envFile: 'pokentara-jwt-es256.env',
};
const filePath = (name) => path.join(outDir, name);

const existing = Object.values(names).filter((name) => existsSync(filePath(name)));
if (existing.length > 0 && !force) {
  console.error('Refusing to overwrite existing key material in:');
  console.error(`  ${outDir}`);
  for (const name of existing) console.error(`    ${name}`);
  console.error('Re-run with --force only if you intend to REPLACE these keys.');
  process.exit(1);
}

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
const privateJwk = privateKey.export({ format: 'jwk' });
const kid = randomUUID();

// Import-ready PRIVATE JWK: the exact field set the official
// `supabase gen signing-key --algorithm ES256` emits for dashboard import.
const importJwk = {
  kty: privateJwk.kty,
  kid,
  use: 'sig',
  key_ops: ['sign', 'verify'],
  alg: 'ES256',
  ext: true,
  d: privateJwk.d,
  crv: privateJwk.crv,
  x: privateJwk.x,
  y: privateJwk.y,
};
const publicJwk = {
  kty: privateJwk.kty,
  kid,
  use: 'sig',
  key_ops: ['verify'],
  alg: 'ES256',
  ext: true,
  crv: privateJwk.crv,
  x: privateJwk.x,
  y: privateJwk.y,
};

const spkiDer = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
const fingerprint = `sha256:${createHash('sha256').update(spkiDer).digest('hex')}`;

const metadata = {
  kid,
  algorithm: 'ES256',
  curve: 'P-256',
  createdAt: new Date().toISOString(),
  publicKeyFingerprint: fingerprint,
  files: names,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(filePath(names.privatePem), privatePem, { mode: 0o600 });
writeFileSync(filePath(names.importJwk), `${JSON.stringify(importJwk, null, 2)}\n`, {
  mode: 0o600,
});
writeFileSync(filePath(names.publicPem), publicPem, { mode: 0o644 });
writeFileSync(filePath(names.publicJwk), `${JSON.stringify(publicJwk, null, 2)}\n`, {
  mode: 0o644,
});
writeFileSync(filePath(names.metadata), `${JSON.stringify(metadata, null, 2)}\n`, { mode: 0o644 });
writeFileSync(
  filePath(names.envFile),
  [
    '# services/api/.env values — copy these two lines. Keep this file ONLY',
    '# inside the gitignored key directory (or delete it after copying).',
    `POKENTARA_JWT_PRIVATE_KEY=${Buffer.from(privatePem).toString('base64')}`,
    `POKENTARA_JWT_KEY_ID=${kid}`,
    '',
  ].join('\n'),
  { mode: 0o600 },
);

console.log('Generated the Pokentara ES256 (EC P-256) signing key.');
console.log('');
console.log(`  directory          : ${outDir}`);
console.log(`  key id (kid)       : ${kid}`);
console.log(`  public fingerprint : ${fingerprint}`);
console.log('  files              :');
for (const name of Object.values(names)) console.log(`    ${name}`);
console.log('');
console.log('Private-key handling: the .private.pem, .import.jwk.json and .env files');
console.log('contain the PRIVATE key. Never share, commit, screenshot or paste them');
console.log('anywhere except the two supported destinations below. Supabase will not');
console.log('let you extract the key again after import — keep a secure backup.');
console.log('');
console.log('Next steps (docs/phase2-owner-setup.md):');
console.log(`  1. Supabase dashboard → JWT Signing Keys → import ${names.importJwk}.`);
console.log(`  2. Confirm the displayed kid is exactly: ${kid}`);
console.log('  3. Activate the imported key (standby → in use) per the dashboard flow.');
console.log(`  4. Copy the two lines from ${names.envFile} into services/api/.env.`);
console.log('  5. Set POKENTARA_JWT_SIGNING_KEY_IMPORTED=true and, after activation,');
console.log('     POKENTARA_JWT_SIGNING_KEY_ACTIVATED=true in the root .env.');
console.log('  6. Run: pnpm phase2:verify-signing-key && pnpm phase2:doctor');
