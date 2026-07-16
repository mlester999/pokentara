import { defineConfig } from '@playwright/test';

/**
 * Landing-page responsive/integration tests plus the Phase 2 account flows.
 * The dev server runs on a dedicated port with representative public
 * configuration: a Play URL, social links and a valid KENS mint so every
 * configured row can be asserted. Wallet stays hidden (no Reown project id)
 * and player stats stay disabled — their UI states are covered by mocked
 * component tests.
 *
 * The account flows run against the REAL API server backed by the
 * in-memory fake gateway (services/api/src/testing/fake-server.ts): real
 * cross-origin requests, real CSRF headers, real HttpOnly cookies — only
 * hosted Supabase is substituted.
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3105',
  },
  webServer: [
    {
      command: 'pnpm --filter @pokentara/service-api exec tsx src/testing/fake-server.ts',
      url: 'http://localhost:4103/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        API_PORT: '4103',
        WEB_ORIGIN: 'http://localhost:3105',
        GAME_ORIGIN: 'http://localhost:5173',
      },
    },
    {
      command: 'pnpm exec next dev --port 3105',
      url: 'http://localhost:3105',
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
      env: {
        NEXT_PUBLIC_POKENTARA_AUTH_MODE: 'fake',
        NEXT_PUBLIC_GAME_URL: 'http://localhost:5173',
        NEXT_PUBLIC_DISCORD_URL: 'https://discord.gg/example',
        NEXT_PUBLIC_X_URL: 'https://x.com/example',
        NEXT_PUBLIC_SHOW_KENS_MINT: 'true',
        NEXT_PUBLIC_KENS_MINT_ADDRESS: 'So11111111111111111111111111111111111111112',
        NEXT_PUBLIC_SPECTATE_ENABLED: 'false',
        NEXT_PUBLIC_SHOW_PLAYER_STATS: 'false',
        NEXT_PUBLIC_WALLET_CONNECT_ENABLED: 'true',
        NEXT_PUBLIC_API_URL: 'http://localhost:4103',
      },
    },
  ],
});
