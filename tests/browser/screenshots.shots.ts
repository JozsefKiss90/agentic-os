// The screenshot script, moved from the roadmap repo's
// framework-map/scripts/screenshots.mjs and adapted to Jarvis: it opens every
// named view (tests/browser/screenshot-states.ts) on the built app, served
// against the browser fixtures as the browser checks serve it, at each
// viewport with reduced motion, waits until the page has read its routes and
// drawn, and saves a full-page screenshot to JARVIS_SCREENSHOTS_DIR
// (screenshots/jarvis/ by default). It fails if a view logs a console error or
// throws, or if the page is wider than the window. It does not compare
// pixels: a pass record compares by eye and by the browser checks' measured
// boxes.
//
// Run with `npm run screenshots`, which builds first and uses
// playwright.screenshots.config.ts.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { VIEWPORTS, VIEWS, shotName } from './screenshot-states';

const outputDir = path.resolve(process.env.JARVIS_SCREENSHOTS_DIR ?? path.join(__dirname, '..', '..', 'screenshots', 'jarvis'));

test.beforeAll(() => {
  fs.mkdirSync(outputDir, { recursive: true });
});

for (const view of VIEWS) {
  for (const viewport of VIEWPORTS) {
    test(`${view.name} at ${viewport.width}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== view.fixture, `served by the ${view.fixture} fixture`);
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));

      await page.setViewportSize(viewport);
      await page.goto(view.query === '' ? '/' : `/?${view.query}`);
      await page.waitForLoadState('networkidle');
      if (!/section=|note=/.test(view.query)) await expect(page.locator('svg[data-galaxy] [data-node]').first()).toBeVisible();
      await expect(page.getByText(/^Reading the /)).toHaveCount(0);
      await page.mouse.move(0, 0);

      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const file = path.join(outputDir, shotName(view, viewport));
      await page.screenshot({ path: file, fullPage: true });

      expect(errors, 'console errors').toEqual([]);
      expect(sideways, 'the page is wider than the window').toBeLessThanOrEqual(0);
    });
  }
}
