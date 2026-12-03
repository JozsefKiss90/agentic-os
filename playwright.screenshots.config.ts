// The screenshot script's Playwright config (tests/browser/screenshots.shots.ts):
// the browser checks' config, with the same two fixture servers and ports
// (JARVIS_TEST_PORT, JARVIS_TEST_DAY_ONE_PORT), running only the screenshot
// script, in the two 1440 px projects so a view is served by the fixture it
// names (the script sets each viewport itself, so the 1024 px projects are left out).
import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: 'screenshots.shots.ts',
  projects: (base.projects ?? []).filter((project) => !project.name?.endsWith('-1024')).map((project) => ({ ...project, testMatch: 'screenshots.shots.ts', testIgnore: undefined })),
});
