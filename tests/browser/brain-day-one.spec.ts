// The brain observatory with no store set: the day-one server leaves
// AGENTIC_OS_BRAIN_STORE empty (tests/browser/fixtures.ts), so the brain route
// answers that the store is not configured, and the panel says so plainly
// instead of drawing an empty radial. A missing store is checked at the route
// (tests/brain-route.test.ts).
import { expect, test } from '@playwright/test';
import { auditWithAlfa } from './jarvis';

test('with no store set, the panel says the brain store is not configured and names the setting', async ({ page, request }) => {
  const brain = await (await request.get('/api/brain')).json();
  expect(brain).toEqual({ state: 'not-configured', setting: 'AGENTIC_OS_BRAIN_STORE' });

  await page.goto('/');
  const panel = page.getByRole('region', { name: 'Brain observatory', exact: true });
  await expect(panel.locator('[data-brain="not-configured"]')).toContainText('Not configured');
  await expect(panel).toContainText('AGENTIC_OS_BRAIN_STORE');
  await expect(panel.locator('svg[data-brain-radial]')).toHaveCount(0);
});

test('Siteimprove Alfa passes on the unconfigured brain observatory', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-brain="not-configured"]')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
