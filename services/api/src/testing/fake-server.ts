/**
 * DEVELOPMENT/TEST HARNESS ONLY — never a production entry point.
 *
 * Runs the real API server (real routes, CSRF, cookies, rate limits, REAL
 * ed25519 signature verification) against the in-memory FakeGateway
 * instead of hosted Supabase, so the web and game clients can exercise the
 * whole wallet-authentication journey end-to-end without credentials,
 * Docker or network access. Playwright uses this as its API webServer.
 *
 * Seeded state (all fake, deterministic, reset on restart):
 *  - fake wallet "onboarded" → fully onboarded (username Marky, code Q29SZ4S)
 *  - fake wallet "buddy"     → fully onboarded (username Scout; second
 *                              player for multi-client multiplayer tests)
 *  - fake wallet "fresh"     → account exists, no character yet
 *  - fake wallet "third"     → never registered (first-login path)
 *
 * GET /testing/fake-wallet?label=… returns the fixture address + seed so
 * the web fake wallet provider can produce REAL signatures in the browser.
 * This route exists only in this harness — the production entry point never
 * registers it.
 */
import { createLogger } from '@pokentara/observability';
import type { CharacterAppearance } from '@pokentara/account-core';
import { loadEnv } from '../env';
import { buildServer } from '../server';
import { FakeGateway, testAppearance } from './fake-gateway';
import { FAKE_WALLETS, fakeWallet } from './fake-wallets';
import { checkFakeHarnessAllowed } from './harness-guard';
import { TEST_JWT_KEY_ID, TEST_JWT_PRIVATE_KEY_BASE64 } from './test-signing-key';

const guard = checkFakeHarnessAllowed(process.env);
if (!guard.allowed) {
  console.error(`[fake-api] refusing to start: ${guard.reason}`);
  process.exit(1);
}

const port = process.env.API_PORT ?? '4101';
const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3105';
const gameOrigin = process.env.GAME_ORIGIN ?? 'http://localhost:4173';
const extraOrigins = process.env.EXTRA_ORIGINS ?? 'http://localhost:3005,http://localhost:5173';

const env = loadEnv({
  API_PORT: port,
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  POKENTARA_AUTH_MODE: 'fake',
  // Overridable so Playwright can point tickets at its own game server.
  GAME_SERVER_PUBLIC_URL: process.env.GAME_SERVER_PUBLIC_URL,
  SUPABASE_URL: 'https://fake.supabase.local',
  SUPABASE_ANON_KEY: 'fake-anon-key-local-harness-only',
  SUPABASE_SERVICE_ROLE_KEY: 'fake-service-key-local-harness-only',
  // Committed, clearly test-only ES256 keypair — never production material.
  POKENTARA_JWT_PRIVATE_KEY: TEST_JWT_PRIVATE_KEY_BASE64,
  POKENTARA_JWT_KEY_ID: TEST_JWT_KEY_ID,
  SOLANA_NETWORK: 'devnet',
  AUTH_RATE_LIMIT_MULTIPLIER: '20',
  WEB_ORIGIN: webOrigin,
  GAME_ORIGIN: gameOrigin,
  CORS_ALLOWED_ORIGINS: [webOrigin, gameOrigin, ...extraOrigins.split(',')].join(','),
});

const fake = new FakeGateway();

// Fully onboarded player behind the "onboarded" fake wallet.
const onboarded = fake.addAccount({
  onboardingStatus: 'complete',
  username: 'Marky',
  appearance: testAppearance,
  wallet: {
    address: fakeWallet('onboarded').address,
    network: 'devnet',
    verifiedAt: new Date().toISOString(),
    lastAuthenticatedAt: new Date().toISOString(),
  },
});
fake.referralCodes.set('Q29SZ4S', onboarded.id);

// Second fully onboarded player for multi-client multiplayer testing.
const buddyAppearance: CharacterAppearance = {
  ...testAppearance,
  outfitPalette: 'outfit-rust',
  hairStyle: 'tied',
  hairColor: 'hair-copper',
};
fake.addAccount({
  onboardingStatus: 'complete',
  username: 'Scout',
  appearance: buddyAppearance,
  wallet: {
    address: fakeWallet('buddy').address,
    network: 'devnet',
    verifiedAt: new Date().toISOString(),
    lastAuthenticatedAt: new Date().toISOString(),
  },
});

// Signed in before, never onboarded.
fake.addAccount({
  wallet: {
    address: fakeWallet('fresh').address,
    network: 'devnet',
    verifiedAt: new Date().toISOString(),
    lastAuthenticatedAt: new Date().toISOString(),
  },
});

// The fake "database": the account functions actually mutate records so the
// whole journey (connect → sign → onboard → play) works in-browser.
fake.rpcHandler = (fn, args, accountId) => {
  const account = fake.accounts.get(accountId);
  if (!account) return { status: 'domain-error', code: 'account_missing' };
  if (fn === 'complete_onboarding') {
    if (account.onboardingStatus === 'complete') {
      return { status: 'ok', data: { status: 'already-complete', referralCode: 'Q29SZ4S' } };
    }
    const username = String(args.p_username ?? '');
    for (const other of fake.accounts.values()) {
      if (other.username && other.username.toLowerCase() === username.toLowerCase()) {
        return { status: 'domain-error', code: 'username_taken' };
      }
    }
    account.username = username;
    account.appearance = (args.p_appearance ?? testAppearance) as CharacterAppearance;
    account.onboardingStatus = 'complete';
    const code = `DEV${String(fake.accounts.size).padStart(4, '0')}`;
    fake.referralCodes.set(code, accountId);
    return { status: 'ok', data: { status: 'complete', referralCode: code } };
  }
  if (fn === 'update_character_appearance') {
    if (!account.appearance) return { status: 'domain-error', code: 'character_missing' };
    account.appearance = (args.p_appearance ?? account.appearance) as CharacterAppearance;
    return { status: 'ok', data: { status: 'updated' } };
  }
  if (fn === 'change_username') {
    account.username = String(args.p_new_username ?? account.username);
    account.usernameChangedAt = new Date().toISOString();
    return { status: 'ok', data: { status: 'changed' } };
  }
  if (fn === 'change_referral_code') {
    const next = String(args.p_new_code ?? '').toUpperCase();
    if (fake.referralCodes.has(next)) return { status: 'domain-error', code: 'referral_taken' };
    fake.referralCodes.set(next, accountId);
    return { status: 'ok', data: { status: 'changed', referralCode: next } };
  }
  if (fn === 'get_referral_overview') {
    let code: string | null = null;
    for (const [candidate, owner] of fake.referralCodes) {
      if (owner === accountId) code = candidate;
    }
    return { status: 'ok', data: { referralCode: code, referralCount: 0, codeChangedAt: null } };
  }
  return { status: 'ok', data: {} };
};

const logger = createLogger({ service: 'api-fake', level: 'warn' });
const app = await buildServer({ env, gateway: fake, logger });

// Harness-only fixture endpoint (never part of the real server).
app.get('/testing/fake-wallet', async (request, reply) => {
  const label = (request.query as { label?: string }).label ?? 'onboarded';
  const wallet = FAKE_WALLETS.find((entry) => entry.label === label);
  if (!wallet) return reply.status(404).send({ error: 'unknown-fake-wallet' });
  return reply.send(wallet);
});

await app.listen({ port: env.port, host: '127.0.0.1' });
console.log(`[fake-api] listening on http://localhost:${env.port} (wallet auth, devnet)`);
for (const wallet of FAKE_WALLETS) {
  console.log(`[fake-api] fake wallet "${wallet.label}": ${wallet.address}`);
}
