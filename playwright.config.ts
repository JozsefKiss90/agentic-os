// The browser checks of Jarvis (the Jarvis spec's testing seam 2): Playwright
// drives the built app, served against a fixture vault, and Siteimprove Alfa
// audits the page. Run with `npm run test:browser`, which builds first. Kept
// apart from Vitest: these are *.spec.ts under tests/browser, and Vitest runs
// only tests/**/*.test.ts.
import { defineConfig, devices } from '@playwright/test';

const port = process.env.JARVIS_TEST_PORT ?? '3124';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/browser',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL,
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'tsx tests/browser/serve-fixture.ts',
    url: baseURL,
    env: { JARVIS_TEST_PORT: port },
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
  },
});
