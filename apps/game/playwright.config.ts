import { defineConfig } from '@playwright/test';

/**
 * Responsive/integration tests run against the Vite dev server so the
 * dev-only debug hook (window.__pokentara) is available for state assertions.
 *
 * Four servers, one per authentication mode under test:
 *  - 4173: no auth environment → the documented development default
 *    (disabled → the accepted Phase 1 local Wanderer mode; every Phase 1
 *    suite runs here unchanged).
 *  - 4174: explicit hosted mode → the authenticated entry gate incl. its
 *    fail-closed behavior (account-gate.spec.ts mocks API responses).
 *  - 4175: explicit fake mode → test-mode labeling (auth-modes.spec.ts).
 *  - 4176: an INVALID mode value → the misconfigured fail-closed state
 *    (auth-modes.spec.ts); proves a bad mode never reaches Wanderer.
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: process.env.CI ? 2 : 0,
  // Single worker: wall-clock movement measurements are only deterministic
  // when browsers aren't competing for CPU (rAF throttling skews speed).
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
  },
  webServer: [
    {
      command: 'pnpm exec vite --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      // Pin the documented no-auth development default. Empty process env
      // values take precedence over any developer-local .env.development.local
      // (Vite never overrides existing process env), so the Phase 1 suite
      // stays deterministic on machines with hosted/fake dev config.
      env: {
        VITE_POKENTARA_AUTH_MODE: '',
        VITE_API_URL: '',
        VITE_WEB_URL: '',
      },
    },
    {
      command: 'pnpm exec vite --port 4174 --strictPort',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        VITE_POKENTARA_AUTH_MODE: 'hosted',
        VITE_API_URL: 'http://localhost:4177',
        VITE_WEB_URL: 'http://localhost:3106',
      },
    },
    {
      command: 'pnpm exec vite --port 4175 --strictPort',
      url: 'http://localhost:4175',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        VITE_POKENTARA_AUTH_MODE: 'fake',
        VITE_API_URL: 'http://localhost:4177',
        VITE_WEB_URL: 'http://localhost:3106',
      },
    },
    {
      command: 'pnpm exec vite --port 4176 --strictPort',
      url: 'http://localhost:4176',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        VITE_POKENTARA_AUTH_MODE: 'not-a-real-mode',
        VITE_API_URL: 'http://localhost:4177',
        VITE_WEB_URL: 'http://localhost:3106',
      },
    },
  ],
});
