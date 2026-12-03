// The Ranking section against the fixture vault (tests/browser/fixtures.ts):
// gamma implemented the day before the fixture's today, so 1 day, and beta
// retired on it, so 0 days; the rest catalogued, with no days. Every node of the graph route is a
// row; each column sorts both ways from the mouse and the keyboard and is
// announced; a row focuses its node from a click and from the keyboard; the
// section survives a reload.
import { expect, test, type Page } from '@playwright/test';
import { auditWithAlfa, expectKeyboardReachesEverything, field } from './jarvis';

function ranking(page: Page) {
  return page.locator('[data-ranking]');
}

/** The ids of the rows, top to bottom. */
async function rowIds(page: Page): Promise<string[]> {
  await expect(ranking(page).locator('tbody tr').first()).toBeVisible();
  return ranking(page).locator('tbody tr').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-row') ?? ''));
}

/** The text of one column, top to bottom. */
function column(page: Page, key: string): Promise<string[]> {
  return ranking(page).locator(`tbody td[data-col="${key}"]`).allTextContents();
}

function header(page: Page, name: string) {
  return ranking(page).getByRole('columnheader', { name });
}

const numbers = (texts: string[]) => texts.map(Number);
const isSorted = (values: number[], dir: 'asc' | 'desc') => values.every((v, i) => i === 0 || (dir === 'asc' ? values[i - 1]! <= v : values[i - 1]! >= v));

test('the table holds every node of the graph route, with days empty for a catalogued tool', async ({ page, request }) => {
  await page.goto('/?section=ranking');
  const graph = await (await request.get('/api/graph')).json();
  expect((await rowIds(page)).sort()).toEqual(graph.nodes.map((n: { id: string }) => n.id).sort());

  for (const name of ['Name', 'Kind', 'Tier', 'Cluster', 'Status', 'Degree', 'Authority', 'Betweenness', 'Days since last move']) {
    await expect(header(page, name)).toBeVisible();
  }
  const row = (id: string) => ranking(page).locator(`tbody tr[data-row="${id}"]`);
  await expect(row('gamma').locator('td[data-col="status"]')).toHaveText('implemented');
  await expect(row('gamma').locator('td[data-col="days"]')).toHaveText('1');
  await expect(row('beta').locator('td[data-col="status"]')).toHaveText('retired');
  await expect(row('beta').locator('td[data-col="days"]')).toHaveText('0');
  for (const id of ['alpha', 'delta', 'epsilon']) {
    await expect(row(id).locator('td[data-col="status"]')).toHaveText('catalogued');
    await expect(row(id).locator('td[data-col="days"]')).toHaveText('');
  }
  await expect(row('alpha').locator('td[data-col="kind"]')).toHaveText('Tool');
  await expect(row('alpha').locator('td[data-col="tier"]')).toHaveText('T0');
  await expect(row('alpha').locator('td[data-col="cluster"]')).toHaveText('0A');
  // delta has no cross-reference.
  await expect(row('delta').locator('td[data-col="degree"]')).toHaveText('0');
});

test('sorting by authority: the most central first, then the other way from the mouse and back from the keyboard, announced each time', async ({ page, request }) => {
  await page.goto('/?section=ranking');
  const graph = await (await request.get('/api/graph')).json();
  const authority = new Map<string, number>(graph.nodes.map((n: { id: string; authority: number }) => [n.id, n.authority]));
  const status = ranking(page).getByRole('status');

  await expect(header(page, 'Authority')).toHaveAttribute('aria-sort', 'descending');
  expect(isSorted((await rowIds(page)).map((id) => authority.get(id)!), 'desc')).toBe(true);
  expect(isSorted(numbers(await column(page, 'authority')), 'desc')).toBe(true);
  await expect(status).toContainText('Sorted by Authority, highest first.');

  await header(page, 'Authority').getByRole('button').click();
  await expect(header(page, 'Authority')).toHaveAttribute('aria-sort', 'ascending');
  await expect(header(page, 'Degree')).toHaveAttribute('aria-sort', 'none');
  await expect(status).toHaveText('Sorted by Authority, lowest first.');
  expect(isSorted((await rowIds(page)).map((id) => authority.get(id)!), 'asc')).toBe(true);

  await header(page, 'Authority').getByRole('button').focus();
  await page.keyboard.press('Enter');
  await expect(header(page, 'Authority')).toHaveAttribute('aria-sort', 'descending');
  await expect(status).toHaveText('Sorted by Authority, highest first.');
  expect(isSorted((await rowIds(page)).map((id) => authority.get(id)!), 'desc')).toBe(true);
});

test('sorting by days: the moved tools in order of their days both ways, a catalogued tool and every other kind last', async ({ page }) => {
  await page.goto('/?section=ranking');
  const days = header(page, 'Days since last move');
  await days.getByRole('button').click();
  await expect(days).toHaveAttribute('aria-sort', 'descending');
  await expect(ranking(page).getByRole('status')).toHaveText('Sorted by Days since last move, highest first.');
  // gamma moved a day before beta: 1 day, then 0.
  expect((await rowIds(page)).slice(0, 2)).toEqual(['gamma', 'beta']);
  let texts = await column(page, 'days');
  expect(texts.slice(0, 2)).toEqual(['1', '0']);
  expect(texts.slice(2).every((text) => text === '')).toBe(true);
  // The catalogued tools, whose days are empty, come after both.
  let ids = await rowIds(page);
  for (const id of ['alpha', 'delta', 'epsilon']) expect(ids.indexOf(id)).toBeGreaterThan(1);

  await days.getByRole('button').focus();
  await page.keyboard.press('Space');
  await expect(days).toHaveAttribute('aria-sort', 'ascending');
  await expect(ranking(page).getByRole('status')).toHaveText('Sorted by Days since last move, lowest first.');
  expect((await rowIds(page)).slice(0, 2)).toEqual(['beta', 'gamma']);
  texts = await column(page, 'days');
  expect(texts.slice(0, 2)).toEqual(['0', '1']);
  // An empty value stays last whichever way.
  expect(texts.slice(2).every((text) => text === '')).toBe(true);
  ids = await rowIds(page);
  for (const id of ['alpha', 'delta', 'epsilon']) expect(ids.indexOf(id)).toBeGreaterThan(1);

  // A text column starts A to Z.
  await header(page, 'Name').getByRole('button').click();
  await expect(header(page, 'Name')).toHaveAttribute('aria-sort', 'ascending');
  const names = await column(page, 'label');
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })));
});

test('a click on a row focuses its node, and the focus panel shows it', async ({ page }) => {
  await page.goto('/?section=ranking');
  await ranking(page).locator('tbody tr[data-row="N02"] td[data-col="kind"]').click();
  await expect(page).toHaveURL(/focus=N02/);
  await expect(page).toHaveURL(/section=ranking/);
  await expect(field(page, 'Kind')).toHaveText('Need');
  await expect(field(page, 'Id')).toHaveText('N02');
  await expect(ranking(page).locator('tbody tr[data-row="N02"]')).toHaveAttribute('data-selected', '');

  await ranking(page).getByRole('button', { name: 'Delta', exact: true }).click();
  await expect(page).toHaveURL(/focus=delta/);
  await expect(field(page, 'Name')).toHaveText('Delta');
});

test('the rows are one tab stop: the arrows move between them and Enter focuses the node', async ({ page }) => {
  await page.goto('/?section=ranking');
  const ids = await rowIds(page);
  await expect(page.locator('[data-ranking-row][tabindex="0"]')).toHaveCount(1);

  // Tab from the last column heading reaches the first row.
  await header(page, 'Days since last move').getByRole('button').focus();
  await page.keyboard.press('Tab');
  const active = () => page.evaluate(() => document.activeElement?.getAttribute('data-ranking-row') ?? null);
  expect(await active()).toBe(ids[0]);
  const visible = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  });
  expect(visible).toBe(true);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  expect(await active()).toBe(ids[2]);
  await page.keyboard.press('ArrowUp');
  expect(await active()).toBe(ids[1]);
  await page.keyboard.press('End');
  expect(await active()).toBe(ids[ids.length - 1]);
  await page.keyboard.press('Home');
  expect(await active()).toBe(ids[0]);
  await page.keyboard.press('ArrowDown');

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`focus=${ids[1]}`));
  await expect(field(page, 'Id')).toHaveText(ids[1]!);

  // One tab stop: Tab from a row leaves the table.
  await page.keyboard.press('Tab');
  expect(await active()).toBeNull();
});

test('section=ranking survives a reload, from the tab and from the address', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByRole('tablist', { name: 'Sections' });
  await tabs.getByRole('tab', { name: 'Ranking' }).click();
  await expect(page).toHaveURL(/section=ranking/);
  await expect(ranking(page)).toBeVisible();
  await page.reload();
  await expect(tabs.getByRole('tab', { name: 'Ranking' })).toHaveAttribute('aria-selected', 'true');
  await expect(ranking(page)).toBeVisible();

  await page.goto('/?section=ranking&focus=gamma');
  await page.reload();
  await expect(tabs.getByRole('tab', { name: 'Ranking' })).toHaveAttribute('aria-selected', 'true');
  await expect(field(page, 'Name')).toHaveText('Gamma');
  await expect(ranking(page).locator('tbody tr[data-row="gamma"]')).toHaveAttribute('data-selected', '');
});

test('every control of the page is reachable by keyboard with the Ranking open, with focus visible', async ({ page }) => {
  await page.goto('/?section=ranking');
  await expect(ranking(page).locator('tbody tr').first()).toBeVisible();
  await expectKeyboardReachesEverything(page);
});

test('Siteimprove Alfa passes on the Ranking with a node focused', async ({ page }) => {
  await page.goto('/?section=ranking&focus=alpha');
  await expect(field(page, 'Name')).toHaveText('Alpha');
  await expect(ranking(page).locator('tbody tr').first()).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
