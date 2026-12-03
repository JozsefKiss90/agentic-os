// The top strip and the tier cards on day one (tests/browser/fixtures.ts),
// run by the day-one project: every tool catalogued, every need uncovered and
// attention not checked, and the cards say the same.
import { expect, test } from '@playwright/test';
import { auditWithAlfa, expectStripMatchesRoutes, stripStat, tierCardCount } from './jarvis';

test('every tool catalogued, every need uncovered, attention not checked, and the cards say the same', async ({ page }) => {
  await page.goto('/');
  const summary = await expectStripMatchesRoutes(page);
  expect(summary.counts).toEqual({ catalogued: 5, implemented: 0, retired: 0 });
  await expect(stripStat(page, 'Uncovered needs')).toHaveText('2');
  await expect(stripStat(page, 'In attention')).toHaveText('not checked');
  await expect(tierCardCount(page, 'T0', 'catalogued')).toHaveText('3');
  await expect(tierCardCount(page, 'T1', 'catalogued')).toHaveText('2');
  for (const tier of ['T0', 'T1']) {
    await expect(tierCardCount(page, tier, 'implemented')).toHaveText('0');
    await expect(tierCardCount(page, tier, 'retired')).toHaveText('0');
  }
  await expect(page.locator('[data-region="tiers"] [data-attention]')).toHaveCount(0);
});

test('Siteimprove Alfa passes on day one with the strip and the cards filled', async ({ page }) => {
  await page.goto('/');
  await expect(stripStat(page, 'Catalogued')).toHaveText('5');
  await expect(page.locator('svg[data-galaxy] [data-node]').first()).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
