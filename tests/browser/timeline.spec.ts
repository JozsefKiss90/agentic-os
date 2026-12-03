// The Timeline section against the fixture vault (tests/browser/fixtures.ts):
// beta promoted in October 2026, gamma promoted and beta retired in December,
// so the chart has moves in both tiers and an empty month between. The bars
// match the timeline route, the table holds the same counts, and the section
// survives a reload. The empty log is checked on day one
// (timeline-day-one.spec.ts).
import { expect, test, type Page } from '@playwright/test';
import { auditWithAlfa } from './jarvis';

function chart(page: Page) {
  return page.locator('svg[data-timeline-chart]');
}

function segment(page: Page, month: string, tier: string) {
  return chart(page).locator(`[data-month="${month}"] [data-tier="${tier}"]`);
}

test('the chart has a bar per month from the first move to the last, stacked by tier, as the timeline route counts them', async ({ page, request }) => {
  await page.goto('/?section=timeline');
  await expect(chart(page)).toBeVisible();
  const timeline = await (await request.get('/api/timeline')).json();
  expect(timeline.moves).toBe(3);

  await expect(chart(page).locator('[data-month]')).toHaveCount(3);
  expect(await chart(page).locator('[data-month]').evaluateAll((els) => els.map((el) => el.getAttribute('data-month')))).toEqual(['2026-10', '2026-11', '2026-12']);
  await expect(segment(page, '2026-10', 'T0')).toHaveAttribute('data-count', '1');
  await expect(segment(page, '2026-10', 'T1')).toHaveCount(0);
  await expect(chart(page).locator('[data-month="2026-11"] [data-tier]')).toHaveCount(0);
  await expect(segment(page, '2026-12', 'T0')).toHaveAttribute('data-count', '1');
  await expect(segment(page, '2026-12', 'T1')).toHaveAttribute('data-count', '1');
  // Stacked: T1 sits on top of T0 in the same bar.
  const box = (tier: string) => segment(page, '2026-12', tier).evaluate((el) => {
    const b = (el as SVGGraphicsElement).getBBox();
    return { x: b.x, y: b.y, height: b.height };
  });
  const [lower, upper] = [await box('T0'), await box('T1')];
  expect(upper.x).toBe(lower.x);
  expect(upper.y + upper.height).toBeCloseTo(lower.y, 3);

  const legend = page.getByRole('list', { name: 'Tiers' });
  await expect(legend.getByRole('listitem')).toHaveText(['T0 Lower', 'T1 Upper']);

  const table = page.getByRole('table', { name: 'Moves per month by tier' });
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'T0 Lower', 'T1 Upper', 'Total']);
  await expect(table.locator('tbody tr')).toHaveText([/Oct 2026\s*1\s*0\s*1/, /Nov 2026\s*0\s*0\s*0/, /Dec 2026\s*1\s*1\s*2/]);
  await expect(page.getByText('3 moves, Oct 2026 to Dec 2026, stacked by tier.')).toBeVisible();
});

test('the Timeline tab puts section=timeline in the address, and the section survives a reload', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByRole('tablist', { name: 'Sections' });
  await tabs.getByRole('tab', { name: 'Timeline' }).click();
  await expect(page).toHaveURL(/[?&]section=timeline(&|$)/);
  await expect(chart(page)).toBeVisible();
  await page.reload();
  await expect(tabs.getByRole('tab', { name: 'Timeline' })).toHaveAttribute('aria-selected', 'true');
  await expect(chart(page)).toBeVisible();
});

test('Siteimprove Alfa passes on the Timeline section', async ({ page }) => {
  await page.goto('/?section=timeline');
  await expect(chart(page)).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
