// What the browser specs share: finding the galaxy, a node and a focus panel
// field the way a partner reads them, the top strip, the tier cards and the
// stack findings read against their routes, the keyboard walk over every
// control, and the Siteimprove Alfa audit.
import { expect, type Locator, type Page } from '@playwright/test';
import { Audit, Outcome } from '@siteimprove/alfa-act';
import { Playwright } from '@siteimprove/alfa-playwright';
import rules from '@siteimprove/alfa-rules';

export function focusPanel(page: Page): Locator {
  return page.getByRole('region', { name: 'Focus', exact: true });
}

/** The Network section's drawing. */
export function galaxy(page: Page): Locator {
  return page.locator('svg[data-galaxy]');
}

/** A node of the galaxy by its id, as the graph route gives it. */
export function node(page: Page, id: string): Locator {
  return galaxy(page).locator(`[data-node="${id}"]`);
}

/** The ids of every node the galaxy draws, once it has drawn. */
export async function nodeIds(page: Page): Promise<string[]> {
  await expect(galaxy(page).locator('[data-node]').first()).toBeVisible();
  return galaxy(page).locator('[data-node]').evaluateAll((els) => els.map((el) => el.getAttribute('data-node') ?? ''));
}

/**
 * Presses Tab from the start of the page until the keyboard reaches a node of
 * the galaxy, and says whether it did; one press reaches it once.
 */
export async function reachGalaxyByTab(page: Page): Promise<boolean> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.hasAttribute('data-node') ?? false)) return true;
  }
  return false;
}

/** The value the focus panel gives for a label. */
export function field(page: Page, label: string): Locator {
  return focusPanel(page).locator('.g-kv-row').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
}

/** The top strip. */
export function strip(page: Page): Locator {
  return page.getByRole('region', { name: 'Jarvis', exact: true });
}

/** The strip's value for a label, as a partner reads it. */
export function stripStat(page: Page, label: string): Locator {
  return strip(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
}

/** A tier card by its tier id. */
export function tierCard(page: Page, tier: string): Locator {
  return page.locator(`[data-region="tiers"] [data-tier="${tier}"]`);
}

/** A tier card's count for a status. */
export function tierCardCount(page: Page, tier: string, status: string): Locator {
  return tierCard(page, tier).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${status}$`) }) }).locator('dd');
}

type Counts = { catalogued: number; implemented: number; retired: number };
export type Summary = { matrixCommit: string; counts: Counts; tiers: { id: string; counts: Counts }[]; lint: { errors: number; findings: number; toDo: number } };

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const lintLine = (lint: Summary['lint']): string => `${plural(lint.errors, 'error', 'errors')} · ${plural(lint.findings, 'finding', 'findings')} · ${plural(lint.toDo, 'to-do', 'to-dos')}`;

/** Checks the strip's counts, lint grade and matrix commit against the summary route, and returns its answer. */
export async function expectStripMatchesRoutes(page: Page): Promise<Summary> {
  const summary = (await (await page.request.get('/api/summary')).json()) as Summary;
  await expect(stripStat(page, 'Catalogued')).toHaveText(String(summary.counts.catalogued));
  await expect(stripStat(page, 'Implemented')).toHaveText(String(summary.counts.implemented));
  await expect(stripStat(page, 'Retired')).toHaveText(String(summary.counts.retired));
  await expect(stripStat(page, 'Lint')).toHaveText(lintLine(summary.lint));
  await expect(stripStat(page, 'Matrix commit')).toHaveText(summary.matrixCommit.slice(0, 7));
  await expect(stripStat(page, 'Matrix commit').locator('[data-commit]')).toHaveAttribute('data-commit', summary.matrixCommit);
  const graph = (await (await page.request.get('/api/graph')).json()) as Graph;
  // The strip counts the targets of the route's own uncovered-need finding.
  const uncovered = graph.stackFindings.find((f) => f.rule === 'uncovered-need')?.targets.length ?? 0;
  await expect(stripStat(page, 'Uncovered needs')).toHaveText(String(uncovered));
  return summary;
}

type Finding = { rule: string; severity: string; targets: { ids: string[]; evidence: string }[]; fix: string };
export type Graph = { nodes: { id: string; kind: string }[]; stackFindings: Finding[] };

/** Each stack finding rule as the page names it. */
export const FINDING_LABELS: Record<string, string> = {
  'uncovered-need': 'Uncovered need',
  'single-tool-need': 'Single-tool need',
  'running-duplicates': 'Running duplicates',
  bridge: 'Bridge',
  'possible-overlap': 'Possible overlap',
};

/** The upper-right stack findings panel. */
export const findingsPanel = (page: Page): Locator => page.getByRole('region', { name: 'Stack findings', exact: true });

/** The centre, which holds the current section. */
export const centre = (page: Page): Locator => page.getByRole('region', { name: 'Centre', exact: true });

/** The graph route's answer, from the server the page was served by. */
export async function graphOf(page: Page): Promise<Graph> {
  return (await page.request.get('/api/graph')).json();
}

/** The panel shows the route's findings in its order, at most five, each with its severity, rule and target count. */
export async function expectFindingsPanelMatches(page: Page, graph: Graph): Promise<void> {
  expect(graph.stackFindings.length).toBeGreaterThan(0);
  const items = findingsPanel(page).getByRole('list', { name: 'Top stack findings' }).getByRole('listitem');
  const top = graph.stackFindings.slice(0, 5);
  await expect(items).toHaveCount(top.length);
  for (const [i, finding] of top.entries()) {
    const item = items.nth(i);
    await expect(item).toHaveAttribute('data-finding', finding.rule);
    await expect(item).toContainText(finding.severity);
    await expect(item).toContainText(FINDING_LABELS[finding.rule] ?? finding.rule);
    await expect(item.locator('[data-count]')).toHaveText(new RegExp(`^${finding.targets.length} `));
  }
}

/** The section lists every finding with every target and its fix, and none asks for a note. */
export async function expectFindingsSectionMatches(page: Page, graph: Graph): Promise<void> {
  const sections = centre(page).locator('[data-finding]');
  await expect(sections).toHaveCount(graph.stackFindings.length);
  for (const [i, finding] of graph.stackFindings.entries()) {
    const section = sections.nth(i);
    await expect(section).toHaveAttribute('data-finding', finding.rule);
    await expect(section.getByRole('heading', { level: 3 })).toHaveText(FINDING_LABELS[finding.rule] ?? finding.rule);
    await expect(section.locator('[data-fix]')).toContainText(finding.fix);
    await expect(section.locator('[data-fix]')).not.toContainText(/note/i);
    const targets = section.getByRole('list', { name: `Targets: ${FINDING_LABELS[finding.rule]}` }).getByRole('listitem');
    await expect(targets).toHaveCount(finding.targets.length);
    for (const [j, target] of finding.targets.entries()) {
      await expect(targets.nth(j)).toContainText(target.evidence);
      for (const id of target.ids) await expect(targets.nth(j).locator(`[data-focus-id="${id}"]`)).toHaveCount(1);
    }
  }
}

/**
 * Alfa's DOM reader (@siteimprove/alfa-dom 0.120.0) has no case for
 * CSSContainerRule: it throws on the first @container rule and drops the whole
 * stylesheet, so every rule would then be audited against default black on
 * white. The kit's CSS has six @container rules, and none applies to this page
 * at 1440 or 1024 px (the three-col GPage layout, containers under 760 px, and .g-stat
 * and .g-seg-opt, which the page does not have). So they are deleted from the
 * live page before Alfa reads it, and the audit checks it found exactly those.
 * Remove this when Alfa reads container rules.
 */
async function withoutContainerRules(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const removed: string[] = [];
    for (const sheet of document.styleSheets) {
      for (let i = sheet.cssRules.length - 1; i >= 0; i -= 1) {
        const rule = sheet.cssRules[i];
        if (rule instanceof CSSContainerRule) {
          removed.push(rule.conditionText);
          sheet.deleteRule(i);
        }
      }
    }
    return removed.sort();
  });
}

/** A rule's requirement, read for its WCAG level when it is a success criterion. */
type Requirement = { level?: Iterable<[string, unknown]> };

/**
 * Whether every requirement a rule checks is a WCAG success criterion of level
 * AAA. Jarvis is held to WCAG 2.2 A and AA: the AAA criteria Alfa checks
 * include 2.5.5's 44 px target for every control, which a galaxy of hundreds
 * of stars cannot meet, and 1.4.6's 7:1 contrast. A rule that also checks an A
 * or AA criterion, or a best practice with no level, is kept.
 */
function onlyAAA(rule: { requirements: Iterable<unknown> }): boolean {
  const requirements = [...rule.requirements] as Requirement[];
  return requirements.length > 0 && requirements.every((r) => r.level !== undefined && [...r.level].every(([level]) => level === 'AAA'));
}

/** The rules the audit runs: every Alfa rule but those that check only AAA criteria. */
export const AUDITED_RULES = [...rules].filter((rule) => !onlyAAA(rule as unknown as { requirements: Iterable<unknown> }));

/** The rules left out, by URI, for the specs to check the cut is the one intended. */
export const AAA_ONLY_RULES = [...rules].filter((rule) => onlyAAA(rule as unknown as { requirements: Iterable<unknown> })).map((rule) => rule.uri);

/** Runs the audited Alfa rules on the page as it stands and returns the failures, one line each. */
export async function auditWithAlfa(page: Page): Promise<string[]> {
  expect(await withoutContainerRules(page)).toEqual([
    '(max-width: 260px)',
    '(max-width: 559px)',
    '(max-width: 759px)',
    'g-page (max-width: 759px)',
    'g-page (min-width: 1100px)',
    'g-page (min-width: 760px)',
  ]);
  const document = await page.evaluateHandle(() => window.document);
  const alfaPage = await Playwright.toPage(document);
  // Alfa read the kit's stylesheet, not only the palette's one rule.
  const read = [...alfaPage.document.style].reduce((n, sheet) => n + [...sheet.children()].length, 0);
  expect(read).toBeGreaterThan(100);
  const outcomes = await Audit.of(alfaPage, AUDITED_RULES).evaluate();
  return [...outcomes]
    .filter((outcome) => Outcome.isFailed(outcome))
    .map((outcome) => {
      const json = outcome.toJSON() as { rule: { uri: string }; target?: unknown };
      return `${json.rule.uri}: ${JSON.stringify(json.target).slice(0, 200)}`;
    });
}

/** Every element the page lets the keyboard reach, in DOM order. */
export async function tabbable(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const selector = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0)
      .map((el) => el.outerHTML.slice(0, 120));
  });
}

/** Tabs through the page from the top and checks every control is reached, each with focus visible. */
export async function expectKeyboardReachesEverything(page: Page): Promise<void> {
  const expected = await tabbable(page);
  const reached: string[] = [];
  for (let i = 0; i <= expected.length; i += 1) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (el === null || el === document.body) return null;
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      const ring = style.boxShadow !== 'none';
      return { html: el.outerHTML.slice(0, 120), visible: outline || ring };
    });
    if (focused === null) break; // focus has left the page: the walk is done
    expect(focused.visible, `focus is not visible on ${focused.html}`).toBe(true);
    if (reached.includes(focused.html)) break;
    reached.push(focused.html);
  }
  expect(reached.sort()).toEqual([...expected].sort());
}
