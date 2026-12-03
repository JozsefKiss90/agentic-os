// The Network section and the focus panel against the fixture vault
// (tests/browser/fixtures.ts): gamma implemented, beta retired, the rest
// catalogued, one free note. What the galaxy draws, what a click on each kind
// of node puts in the focus panel, the section and focus kept in the address,
// and every node reachable from the keyboard.
import { expect, test } from '@playwright/test';
import { auditWithAlfa, field, focusPanel, galaxy, node, nodeIds, reachGalaxyByTab } from './jarvis';

test('every node of the graph route is drawn: a wedge per tier, a ninth for free notes, and each kind with its own shape', async ({ page, request }) => {
  await page.goto('/');
  const graph = await (await request.get('/api/graph')).json();
  const ids = graph.nodes.map((n: { id: string }) => n.id).sort();
  expect((await nodeIds(page)).sort()).toEqual(ids);

  await expect(galaxy(page).locator('[data-wedge]')).toHaveCount(3);
  await expect(galaxy(page).locator('[data-wedge="notes"]')).toHaveCount(1);
  for (const tier of ['T0', 'T1']) await expect(galaxy(page).locator(`[data-wedge="${tier}"]`)).toHaveCount(1);

  // One shape per kind, and the five shapes differ, so the drawing reads without colour. A tier's shape is its
  // wedge; every other node's is the mark drawn inside it. Each is a path, read by its outline's commands.
  const outlines = new Map<string, Set<string>>();
  for (const n of graph.nodes as { id: string; kind: string }[]) {
    const drawn = n.kind === 'tier' ? galaxy(page).locator(`[data-wedge="${n.id}"]`) : node(page, n.id).locator('[data-shape]');
    await expect(drawn).toHaveCount(1);
    const outline = await drawn.evaluate((el) => `${el.tagName}:${el.getAttribute('data-shape')}:${(el.getAttribute('d') ?? '').replace(/[^A-Za-z]/g, '')}`);
    outlines.set(n.kind, (outlines.get(n.kind) ?? new Set()).add(outline));
  }
  expect([...outlines.keys()].sort()).toEqual(['cluster', 'need', 'note', 'tier', 'tool']);
  for (const set of outlines.values()) {
    expect(set.size).toBe(1);
    expect([...set][0]).toMatch(/^path:\w+:M[A-Za-z]+Z$/);
  }
  expect(new Set([...outlines.values()].map((set) => [...set][0])).size).toBe(5);
});

test('every tool is drawn whatever its status: catalogued faint, implemented and retired as marks over the star', async ({ page }) => {
  await page.goto('/');
  for (const id of ['alpha', 'delta', 'epsilon']) {
    await expect(node(page, id)).toHaveAttribute('data-status', 'catalogued');
    await expect(node(page, id).locator('[data-mark]')).toHaveCount(0);
  }
  await expect(node(page, 'gamma').locator('[data-mark="implemented"]')).toHaveCount(1);
  await expect(node(page, 'beta').locator('[data-mark="retired"]')).toHaveCount(1);

  const opacity = (id: string) => node(page, id).locator('[data-star]').evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(await opacity('alpha')).toBeLessThan(0.6);
  expect(await opacity('gamma')).toBe(1);
  // Authority sets size: alpha leans on more of the catalogue than delta, which has no cross-reference.
  const size = (id: string) => node(page, id).locator('[data-star]').evaluate((el) => (el as SVGGraphicsElement).getBBox().width);
  expect(await size('alpha')).toBeGreaterThan(await size('delta'));
  // A catalogued star is small as well as faint: alpha has more authority than gamma, implemented, yet is drawn smaller.
  const graph = await (await page.request.get('/api/graph')).json();
  const authority = (id: string) => graph.nodes.find((n: { id: string }) => n.id === id).authority;
  expect(authority('alpha')).toBeGreaterThan(authority('gamma'));
  expect(await size('alpha')).toBeLessThan(await size('gamma'));
});

test('needs sit in their home cluster, hollow when uncovered and filled when covered, and ribbons join clusters that share cross-references', async ({ page }) => {
  await page.goto('/');
  await expect(node(page, 'N01')).toHaveAttribute('data-covered', 'false'); // alpha catalogued, beta retired
  await expect(node(page, 'N02')).toHaveAttribute('data-covered', 'true'); // gamma implemented
  await expect(node(page, 'N01')).toHaveAttribute('data-cluster', '1A');
  // alpha (0A) overlaps gamma (1A); N02 is homed in 0B and served from 1A.
  await expect(galaxy(page).locator('[data-ribbon="0A 1A"]')).toHaveCount(1);
  await expect(galaxy(page).locator('[data-ribbon="0B 1A"]')).toHaveCount(1);
});

test('the empty focus panel says what to click', async ({ page }) => {
  await page.goto('/');
  await expect(focusPanel(page)).toContainText('Click a star, a need, a cluster mark or a tier label');
});

test('a click on a star fills the focus panel, shows its two-hop neighbourhood, and the focus survives a reload', async ({ page }) => {
  await page.goto('/');
  await expect(galaxy(page).locator('[data-node]').first()).toBeVisible();
  await expect(galaxy(page).locator('[data-edge]')).toHaveCount(0); // the overview draws ribbons, not edges
  await node(page, 'alpha').click();
  await expect(page).toHaveURL(/[?&]focus=alpha(&|$)/);
  const expected = {
    Kind: 'Tool', Name: 'Alpha', Id: 'alpha', Tier: 'T0', Cluster: '0A', Status: 'catalogued', Presence: 'triggered',
    'Best fit': 'yes', 'Decision class': 'Core v1', 'Days since the last move': 'none, catalogued', Active: 'not checked', Health: 'not checked',
  };
  for (const [label, value] of Object.entries(expected)) await expect(field(page, label)).toHaveText(value);

  // One hop: gamma (overlap), N01 (serves), 0B (implements), Idea (link). Two hops: beta through N01.
  for (const id of ['gamma', 'N01', '0B', 'Idea']) await expect(node(page, id)).toHaveAttribute('data-hop', '1');
  await expect(node(page, 'beta')).toHaveAttribute('data-hop', '2');
  await expect(node(page, 'alpha')).toHaveAttribute('data-hop', '0');
  // delta has no cross-reference, so it is outside the neighbourhood and dimmed; the neighbourhood's edges are drawn.
  await expect(node(page, 'delta')).not.toHaveAttribute('data-hop', /.*/);
  expect(Number(await node(page, 'delta').getAttribute('opacity'))).toBeLessThan(0.5);
  expect(Number(await node(page, 'gamma').getAttribute('opacity'))).toBe(1);
  for (const edge of ['overlaps alpha gamma', 'serves alpha N01', 'implements alpha 0B', 'serves beta N01']) {
    await expect(galaxy(page).locator(`[data-edge="${edge}"]`)).toHaveCount(1);
  }

  await page.reload();
  await expect(field(page, 'Name')).toHaveText('Alpha');
  await expect(node(page, 'alpha')).toHaveAttribute('data-focused', 'true');
});

test('a tool reads its status, and no attention, active or idle mark is drawn', async ({ page }) => {
  await page.goto('/?focus=gamma');
  await expect(field(page, 'Status')).toHaveText('implemented');
  // Promoted the day before the fixture's today.
  await expect(field(page, 'Days since the last move')).toHaveText('1');
  await expect(field(page, 'Active')).toHaveText('not checked');
  await expect(field(page, 'Health')).toHaveText('not checked');
  await expect(galaxy(page).locator('[data-reading]')).toHaveCount(0);
});

test('a need lists its serving tools with the best fit marked, and a serving tool can be focused from there', async ({ page }) => {
  await page.goto('/');
  await node(page, 'N02').click();
  await expect(field(page, 'Kind')).toHaveText('Need');
  await expect(field(page, 'Cluster')).toHaveText('0B');
  const serving = focusPanel(page).getByRole('list', { name: 'Serving tools' });
  await expect(serving.getByRole('listitem')).toHaveCount(2);
  await expect(serving.getByRole('listitem').filter({ hasText: 'Epsilon' })).toContainText('best fit');
  await expect(serving.getByRole('listitem').filter({ hasText: 'Gamma' })).not.toContainText('best fit');
  await serving.getByRole('button', { name: /Gamma/ }).click();
  await expect(page).toHaveURL(/focus=gamma/);
  await expect(field(page, 'Name')).toHaveText('Gamma');
});

test('a cluster mark and a tier label fill the focus panel with their counts', async ({ page }) => {
  await page.goto('/');
  await node(page, '0A').click();
  await expect(field(page, 'Kind')).toHaveText('Cluster');
  await expect(field(page, 'Tier')).toHaveText('T0');
  await expect(field(page, 'Catalogued')).toHaveText('1');
  await expect(field(page, 'Implemented')).toHaveText('0');
  await expect(field(page, 'Retired')).toHaveText('1');

  await node(page, 'T1').click();
  await expect(field(page, 'Kind')).toHaveText('Tier');
  await expect(field(page, 'Name')).toHaveText('Upper');
  await expect(field(page, 'Catalogued')).toHaveText('1');
  await expect(field(page, 'Implemented')).toHaveText('1');
  await expect(field(page, 'Retired')).toHaveText('0');
});

test('the section tabs show Network live, and the section survives a reload', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByRole('tablist', { name: 'Sections' });
  for (const name of ['Network', 'Matrix', 'Timeline', 'Ranking', 'Stack findings']) await expect(tabs.getByRole('tab', { name, exact: true })).toBeVisible();
  await expect(tabs.getByRole('tab', { name: 'Network' })).toHaveAttribute('aria-selected', 'true');

  await tabs.getByRole('tab', { name: 'Matrix' }).click();
  await expect(page).toHaveURL(/section=matrix/);
  await expect(galaxy(page)).toHaveCount(0);
  await page.reload();
  await expect(tabs.getByRole('tab', { name: 'Matrix' })).toHaveAttribute('aria-selected', 'true');

  await tabs.getByRole('tab', { name: 'Network' }).click();
  await expect(galaxy(page)).toBeVisible();
});

test('an unknown section falls back to Network, and an unknown focus is dropped with a "not found" message', async ({ page }) => {
  await page.goto('/?section=galaxy&focus=nowhere');
  await expect(page.getByRole('tab', { name: 'Network' })).toHaveAttribute('aria-selected', 'true');
  await expect(galaxy(page)).toBeVisible();
  await expect(focusPanel(page)).toContainText('Not found: nothing in the graph has the id "nowhere".');
  await expect(page).not.toHaveURL(/focus=/);
  await expect(page).not.toHaveURL(/section=/);
});

test('the "not found" message goes once the page state moves on: another section, or back to a focus that is found', async ({ page }) => {
  await page.goto('/?focus=nowhere');
  await expect(focusPanel(page)).toContainText('Not found');
  await page.getByRole('tab', { name: 'Matrix' }).click();
  await expect(focusPanel(page)).not.toContainText('Not found');

  await page.goto('/');
  await node(page, 'alpha').click();
  await expect(field(page, 'Name')).toHaveText('Alpha');
  // An entry naming a focus that is not in the graph, reached without a click: as a shared link would arrive.
  await page.evaluate(() => {
    window.history.pushState(null, '', '/?focus=nowhere');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(focusPanel(page)).toContainText('Not found');
  await page.goBack();
  await expect(page).toHaveURL(/focus=alpha/);
  await expect(field(page, 'Name')).toHaveText('Alpha');
  await expect(focusPanel(page)).not.toContainText('Not found');
});

test('a refresh of the graph that fails keeps the galaxy drawn and says quietly that it may be out of date', async ({ page }) => {
  await page.goto('/?focus=alpha');
  await expect(field(page, 'Name')).toHaveText('Alpha');
  await page.route('**/api/graph', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"the snapshot cannot be read"}' }));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('region', { name: 'Centre' })).toContainText('could not be refreshed');
  await expect(node(page, 'alpha')).toBeVisible();
  await expect(field(page, 'Name')).toHaveText('Alpha');
  await expect(page.getByRole('region', { name: 'Centre' }).getByRole('alert')).toHaveCount(0);
});

test("the browser's back button steps back through the focus", async ({ page }) => {
  await page.goto('/');
  await node(page, 'alpha').click();
  await expect(field(page, 'Name')).toHaveText('Alpha');
  await node(page, 'gamma').click();
  await expect(field(page, 'Name')).toHaveText('Gamma');
  await page.goBack();
  await expect(page).toHaveURL(/focus=alpha/);
  await expect(field(page, 'Name')).toHaveText('Alpha');
});

test('every node can be focused from the keyboard: one stop in the tab order, the arrows move between nodes, Enter focuses', async ({ page }) => {
  await page.goto('/');
  const ids = await nodeIds(page);
  expect(await reachGalaxyByTab(page)).toBe(true);
  const reached: string[] = [];
  for (let i = 0; i < ids.length; i += 1) {
    const id = await page.evaluate(() => document.activeElement?.getAttribute('data-node') ?? null);
    if (id === null) break;
    reached.push(id);
    const visible = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as Element);
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
    });
    expect(visible, `focus is not visible on ${id}`).toBe(true);
    await page.keyboard.press('ArrowRight');
  }
  expect(reached.sort()).toEqual([...ids].sort());

  // One tab stop: Tab from a node leaves the galaxy.
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-node') ?? null)).toBeNull();

  // Enter focuses each kind a click focuses.
  const kinds: [string, string][] = [['delta', 'Tool'], ['N02', 'Need'], ['0A', 'Cluster'], ['T1', 'Tier']];
  for (const [id, kind] of kinds) {
    await node(page, id).focus();
    await page.keyboard.press('Enter');
    await expect(field(page, 'Kind')).toHaveText(kind);
    await expect(field(page, 'Id')).toHaveText(id);
    await expect(page).toHaveURL(new RegExp(`focus=${id}`));
  }
});

test('Siteimprove Alfa passes with a node focused', async ({ page }) => {
  await page.goto('/?focus=N02');
  await expect(field(page, 'Name')).toHaveText('Deploy');
  expect(await auditWithAlfa(page)).toEqual([]);
});
