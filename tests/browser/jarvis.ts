// What the browser specs share: finding the galaxy, a node and a focus panel
// field the way a partner reads them, the keyboard walk over every control,
// and the Siteimprove Alfa audit.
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

/**
 * Alfa's DOM reader (@siteimprove/alfa-dom 0.120.0) has no case for
 * CSSContainerRule: it throws on the first @container rule and drops the whole
 * stylesheet, so every rule would then be audited against default black on
 * white. The kit's CSS has six @container rules, and none applies to this page
 * at 1440 px (the three-col GPage layout, containers under 760 px, and .g-stat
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
