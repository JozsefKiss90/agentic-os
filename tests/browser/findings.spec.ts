// The stack findings (the Jarvis spec, "Stack findings"): the top five in the
// upper-right panel and every finding in the Stack findings section, against
// the fixture vault and the day-one vault (tests/browser/fixtures.ts). What
// each shows is read against the graph route's own answer; a target focuses
// from a click and from the keyboard, and the section survives a reload.
import { expect, test, type Page } from '@playwright/test';
import { auditWithAlfa, field, focusPanel } from './jarvis';

type Finding = { rule: string; severity: string; targets: { ids: string[]; evidence: string }[]; fix: string };
type Graph = { nodes: { id: string; kind: string }[]; stackFindings: Finding[] };

const LABELS: Record<string, string> = {
  'uncovered-need': 'Uncovered need',
  'single-tool-need': 'Single-tool need',
  'running-duplicates': 'Running duplicates',
  bridge: 'Bridge',
  'possible-overlap': 'Possible overlap',
};

// The day-one server runs beside the vault's for every spec (playwright.config.ts); these checks reach it by its port.
const port = process.env.JARVIS_TEST_PORT ?? '3124';
const DAY_ONE = `http://127.0.0.1:${process.env.JARVIS_TEST_DAY_ONE_PORT ?? String(Number(port) + 1000)}`;

const panel = (page: Page) => page.getByRole('region', { name: 'Stack findings', exact: true });
const centre = (page: Page) => page.getByRole('region', { name: 'Centre', exact: true });

async function graphOf(page: Page, base = ''): Promise<Graph> {
  return (await page.request.get(`${base}/api/graph`)).json();
}

/** The panel shows the route's findings in its order, at most five, each with its severity, rule and target count. */
async function expectPanelMatches(page: Page, graph: Graph): Promise<void> {
  expect(graph.stackFindings.length).toBeGreaterThan(0);
  const items = panel(page).getByRole('list', { name: 'Top stack findings' }).getByRole('listitem');
  const top = graph.stackFindings.slice(0, 5);
  await expect(items).toHaveCount(top.length);
  for (const [i, finding] of top.entries()) {
    const item = items.nth(i);
    await expect(item).toHaveAttribute('data-finding', finding.rule);
    await expect(item).toContainText(finding.severity);
    await expect(item).toContainText(LABELS[finding.rule] ?? finding.rule);
    await expect(item.locator('[data-count]')).toHaveText(new RegExp(`^${finding.targets.length} `));
  }
}

/** The section lists every finding with every target and its fix, and none asks for a note. */
async function expectSectionMatches(page: Page, graph: Graph): Promise<void> {
  const sections = centre(page).locator('[data-finding]');
  await expect(sections).toHaveCount(graph.stackFindings.length);
  for (const [i, finding] of graph.stackFindings.entries()) {
    const section = sections.nth(i);
    await expect(section).toHaveAttribute('data-finding', finding.rule);
    await expect(section.getByRole('heading', { level: 3 })).toHaveText(LABELS[finding.rule] ?? finding.rule);
    await expect(section.locator('[data-fix]')).toContainText(finding.fix);
    await expect(section.locator('[data-fix]')).not.toContainText(/note/i);
    const targets = section.getByRole('list', { name: `Targets: ${LABELS[finding.rule]}` }).getByRole('listitem');
    await expect(targets).toHaveCount(finding.targets.length);
    for (const [j, target] of finding.targets.entries()) {
      await expect(targets.nth(j)).toContainText(target.evidence);
      for (const id of target.ids) await expect(targets.nth(j).locator(`[data-focus-id="${id}"]`)).toHaveCount(1);
    }
  }
}

test.describe('the fixture vault', () => {
  test('the panel shows the top findings with their severity, rule and target count, worded apart from lint', async ({ page }) => {
    await page.goto('/');
    const graph = await graphOf(page);
    await expectPanelMatches(page, graph);
    // N01: alpha catalogued and beta retired, so no implemented tool serves it; N02 is served by gamma alone.
    await expect(panel(page).locator('[data-finding="uncovered-need"]')).toContainText('1 need');
    await expect(panel(page).locator('[data-finding="single-tool-need"]')).toContainText('1 need');
    await expect(panel(page)).toContainText('What the stack lacks or doubles up on');
    await expect(panel(page)).toContainText('Lint’s findings, where the vault disagrees with the matrix');
  });

  test('the panel links to the full section, which lists every finding with its targets and fix, and survives a reload', async ({ page }) => {
    await page.goto('/');
    const graph = await graphOf(page);
    await panel(page).getByRole('link', { name: 'All stack findings' }).click();
    await expect(page).toHaveURL(/[?&]section=findings(&|$)/);
    await expect(page.getByRole('tab', { name: 'Stack findings' })).toHaveAttribute('aria-selected', 'true');
    await expectSectionMatches(page, graph);
    await expect(centre(page).locator('[data-finding="uncovered-need"] [data-target]')).toHaveText([/Review \(N01\).*served by no implemented tool/]);

    await page.reload();
    await expect(page.getByRole('tab', { name: 'Stack findings' })).toHaveAttribute('aria-selected', 'true');
    await expectSectionMatches(page, graph);
  });

  test('a click on a target focuses it, and the focus and the section survive a reload', async ({ page }) => {
    await page.goto('/?section=findings');
    await centre(page).locator('[data-finding="single-tool-need"] [data-focus-id="N02"]').click();
    await expect(page).toHaveURL(/focus=N02/);
    await expect(page).toHaveURL(/section=findings/);
    await expect(field(page, 'Kind')).toHaveText('Need');
    await expect(field(page, 'Id')).toHaveText('N02');
    await page.reload();
    await expect(field(page, 'Id')).toHaveText('N02');
    await expect(centre(page).locator('[data-finding]').first()).toBeVisible();
  });

  test('a target focuses from the keyboard: Tab reaches it with focus visible, Enter focuses it', async ({ page }) => {
    await page.goto('/?section=findings');
    const target = centre(page).locator('[data-finding="uncovered-need"] [data-focus-id="N01"]');
    await expect(target).toBeVisible();
    let reached = false;
    for (let i = 0; i < 60 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => document.activeElement?.getAttribute('data-focus-id') === 'N01');
    }
    expect(reached).toBe(true);
    const visible = await target.evaluate((el) => {
      const style = getComputedStyle(el);
      return (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
    });
    expect(visible).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/focus=N01/);
    await expect(field(page, 'Name')).toHaveText('Review');
  });

  test('the panel link opens the section from the keyboard', async ({ page }) => {
    await page.goto('/');
    await expect(panel(page).getByRole('listitem').first()).toBeVisible();
    await panel(page).getByRole('link', { name: 'All stack findings' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/section=findings/);
    await expect(centre(page).locator('[data-finding]').first()).toBeVisible();
  });

  test('Siteimprove Alfa passes on the Stack findings section with a target focused', async ({ page }) => {
    await page.goto('/?section=findings&focus=N01');
    await expect(field(page, 'Name')).toHaveText('Review');
    await expect(centre(page).locator('[data-finding]').first()).toBeVisible();
    expect(await auditWithAlfa(page)).toEqual([]);
  });
});

test.describe('the day-one vault', () => {
  test.use({ baseURL: DAY_ONE });

  test('the first finding lists every need as uncovered, in the panel and in the section', async ({ page }) => {
    await page.goto('/?section=findings');
    const graph = await graphOf(page);
    const needs = graph.nodes.filter((n) => n.kind === 'need').map((n) => n.id).sort();
    expect(needs.length).toBeGreaterThan(0);
    expect(graph.stackFindings[0]?.rule).toBe('uncovered-need');

    await expectPanelMatches(page, graph);
    await expect(panel(page).getByRole('listitem').first()).toContainText(`${needs.length} needs`);
    await expectSectionMatches(page, graph);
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
});
