// The Network section on day one (tests/browser/fixtures.ts): every tool
// catalogued, every need uncovered, no free notes. The galaxy is the whole
// catalogue, dimmed, and the focus panel works on it.
import { expect, test } from '@playwright/test';
import { auditWithAlfa, field, galaxy, node, nodeIds, reachGalaxyByTab } from './jarvis';

test('the galaxy is the whole catalogue, dimmed: every tool drawn catalogued, every need hollow, the ninth wedge empty', async ({ page, request }) => {
  await page.goto('/');
  const graph = await (await request.get('/api/graph')).json();
  const tools = graph.nodes.filter((n: { kind: string }) => n.kind === 'tool');
  const needs = graph.nodes.filter((n: { kind: string }) => n.kind === 'need');
  expect(tools.length).toBeGreaterThan(0);

  const stars = galaxy(page).locator('[data-kind="tool"]');
  await expect(stars).toHaveCount(tools.length);
  await expect(galaxy(page).locator('[data-kind="tool"][data-status="catalogued"]')).toHaveCount(tools.length);
  await expect(galaxy(page).locator('[data-mark]')).toHaveCount(0);
  for (const opacity of await stars.locator('[data-star]').evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)))) {
    expect(opacity).toBeLessThan(0.6);
  }
  await expect(galaxy(page).locator('[data-kind="need"][data-covered="false"]')).toHaveCount(needs.length);
  await expect(galaxy(page).locator('[data-wedge="notes"]')).toHaveCount(1);
  await expect(galaxy(page).locator('[data-kind="note"]')).toHaveCount(0);
});

test('a click on a star fills the focus panel, and the focus survives a reload', async ({ page }) => {
  await page.goto('/');
  await node(page, 'gamma').click();
  await expect(field(page, 'Name')).toHaveText('Gamma');
  await expect(field(page, 'Status')).toHaveText('catalogued');
  await expect(field(page, 'Presence')).toHaveText('not known');
  await expect(field(page, 'Health')).toHaveText('not checked');
  await page.reload();
  await expect(field(page, 'Name')).toHaveText('Gamma');
});

test('every node can be reached from the keyboard on day one, and Enter focuses it', async ({ page }) => {
  await page.goto('/');
  const ids = await nodeIds(page);
  expect(await reachGalaxyByTab(page)).toBe(true);
  const reached = new Set<string>();
  for (let i = 0; i < ids.length; i += 1) {
    reached.add((await page.evaluate(() => document.activeElement?.getAttribute('data-node'))) ?? '');
    await page.keyboard.press('ArrowRight');
  }
  expect([...reached].sort()).toEqual([...ids].sort());
  await node(page, 'N01').focus();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Kind')).toHaveText('Need');
  await expect(field(page, 'Covered')).toHaveText('no: no implemented tool serves it');
});

test('Siteimprove Alfa passes on day one', async ({ page }) => {
  await page.goto('/');
  await expect(galaxy(page).locator('[data-node]').first()).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
