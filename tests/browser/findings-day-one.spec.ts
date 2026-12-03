// The stack findings on day one (tests/browser/fixtures.ts), run by the
// day-one project: no tool is implemented, so the first finding lists every
// need as uncovered, in the panel and in the section.
import { expect, test } from '@playwright/test';
import { auditWithAlfa, centre, expectFindingsPanelMatches, expectFindingsSectionMatches, field, findingsPanel, focusPanel, graphOf } from './jarvis';

test('the first finding lists every need as uncovered, in the panel and in the section', async ({ page }) => {
  await page.goto('/?section=findings');
  const graph = await graphOf(page);
  const needs = graph.nodes.filter((n) => n.kind === 'need').map((n) => n.id).sort();
  expect(needs.length).toBeGreaterThan(0);
  expect(graph.stackFindings[0]?.rule).toBe('uncovered-need');

  await expectFindingsPanelMatches(page, graph);
  await expect(findingsPanel(page).getByRole('listitem').first()).toContainText(`${needs.length} needs`);
  await expectFindingsSectionMatches(page, graph);
  const first = centre(page).locator('[data-finding]').first();
  await expect(first).toHaveAttribute('data-finding', 'uncovered-need');
  const listed = await first.locator('[data-focus-id]').evaluateAll((els) => els.map((el) => el.getAttribute('data-focus-id') ?? ''));
  expect(listed.sort()).toEqual(needs);
});

test('a target focuses on day one too', async ({ page }) => {
  await page.goto('/?section=findings');
  await centre(page).locator('[data-finding="uncovered-need"] [data-focus-id="N01"]').click();
  await expect(field(page, 'Covered')).toHaveText('no: no implemented tool serves it');
  await expect(focusPanel(page)).toContainText('N01');
});

test('Siteimprove Alfa passes on the Stack findings section on day one', async ({ page }) => {
  await page.goto('/?section=findings');
  await expect(centre(page).locator('[data-finding]').first()).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
