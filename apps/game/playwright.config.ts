import { defineConfig } from '@playwright/test';

/**
 * Responsive/integration tests run against the Vite dev server so the
 * dev-only debug hook (window.__pokentara) is available for state assertions.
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
  webServer: {
    command: 'pnpm exec vite --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
