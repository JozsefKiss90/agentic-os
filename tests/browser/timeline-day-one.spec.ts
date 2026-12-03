// The Timeline section on day one (tests/browser/fixtures.ts): the move log is
// empty, so the section says plainly that there are no moves yet and draws no
// chart, an empty chart never being mistaken for a fault.
import { expect, test } from '@playwright/test';
import { auditWithAlfa } from './jarvis';

test('the Timeline says there are no moves yet and draws no chart, and says so again after a reload', async ({ page, request }) => {
  const timeline = await (await request.get('/api/timeline')).json();
  expect(timeline).toMatchObject({ months: [], moves: 0 });

  await page.goto('/?section=timeline');
  const empty = page.locator('[data-timeline-empty]');
  await expect(empty).toContainText('No moves yet');
  await expect(empty).toContainText('The move log is empty');
  await expect(page.locator('svg[data-timeline-chart]')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');
  await expect(empty).toContainText('No moves yet');
});

test('Siteimprove Alfa passes on the empty Timeline', async ({ page }) => {
  await page.goto('/?section=timeline');
  await expect(page.locator('[data-timeline-empty]')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
