/**
 * DEVELOPMENT/TEST FIXTURE ONLY — a committed, publicly known ES256
 * keypair for the fake authentication harness and the automated test
 * suites. It exists so tests exercise the REAL ES256 signing and
 * verification paths without owner key material. It must never sign
 * anything outside development: the string "pokentara-test-signing-key"
 * and distinctive slices of the private key below (in both its PEM and
 * JWK-`d` encodings) are scanned for by scripts/check-prod-bundles.mjs,
 * so any production artifact containing this module fails the build.
 * Never import the real production key into this file and never use this
 * key with a hosted Supabase project.
 */

export const TEST_SIGNING_KEY_LABEL = 'pokentara-test-signing-key';

/** PKCS#8 PEM, EC P-256. Public, deterministic, dev-only. */
export const TEST_JWT_PRIVATE_KEY_PEM = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgjil6GtsL/5hvMqu4
jpn6koQPkeRm/h8Ig2A9vX6FpiyhRANCAASAvaHvg0fDaaG7R9CmBuqbIRfg4INH
xUAMX0/XxpHTzYk4QdETbNowqzm1vlGgJqsDn8sE+9kXlThljtBn6EkO
-----END PRIVATE KEY-----`;

/** The matching SPKI public key (local verification only). */
export const TEST_JWT_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEgL2h74NHw2mhu0fQpgbqmyEX4OCD
R8VADF9P18aR082JOEHRE2zaMKs5tb5RoCarA5/LBPvZF5U4ZY7QZ+hJDg==
-----END PUBLIC KEY-----`;

/** Env-format value (base64 of the PEM) as the harness supplies it. */
export const TEST_JWT_PRIVATE_KEY_BASE64 = Buffer.from(TEST_JWT_PRIVATE_KEY_PEM).toString('base64');

export const TEST_JWT_KEY_ID = 'pokentara-test-signing-key-01';
