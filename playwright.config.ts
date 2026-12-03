// The browser checks of Jarvis (the Jarvis spec's testing seam 2): Playwright
// drives the built app, served against a fixture vault, and Siteimprove Alfa
// audits the page. Run with `npm run test:browser`, which builds first. Kept
// apart from Vitest: these are *.spec.ts under tests/browser, and Vitest runs
// only tests/**/*.test.ts.
//
// Two servers run from the one build, one per fixture (tests/browser/fixtures.ts):
// the fixture vault on JARVIS_TEST_PORT (3124 by default) and the day-one vault
// on JARVIS_TEST_DAY_ONE_PORT (that port plus 1000 by default). The `vault`
// project runs every spec but the *day-one.spec.ts ones; the `day-one` project runs those.
import { defineConfig, devices } from '@playwright/test';

const port = process.env.JARVIS_TEST_PORT ?? '3124';
const dayOnePort = process.env.JARVIS_TEST_DAY_ONE_PORT ?? String(Number(port) + 1000);
const url = (p: string): string => `http://127.0.0.1:${p}`;

function server(fixture: string, p: string) {
  return {
    command: 'tsx tests/browser/serve-fixture.ts',
    url: url(p),
    env: { JARVIS_TEST_PORT: p, JARVIS_TEST_FIXTURE: fixture },
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5_000 },
  };
}

export default defineConfig({
  testDir: 'tests/browser',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    // The galaxy's camera leans toward the cursor; reduced motion holds it
    // still, so a click lands where the node was found.
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'vault', testIgnore: '*day-one.spec.ts', use: { baseURL: url(port) } },
    { name: 'day-one', testMatch: '*day-one.spec.ts', use: { baseURL: url(dayOnePort) } },
  ],
  webServer: [server('vault', port), server('day-one', dayOnePort)],
});
