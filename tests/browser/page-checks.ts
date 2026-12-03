// Checks the browser specs share: the keyboard walk over every control, and
// Siteimprove Alfa over the page as it stands.
import { expect, type Page } from '@playwright/test';
import { Audit, Outcome } from '@siteimprove/alfa-act';
import { Playwright } from '@siteimprove/alfa-playwright';
import rules from '@siteimprove/alfa-rules';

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

/**
 * Alfa cannot read CSS @container rules and drops a stylesheet that has one
 * (see jarvis-grid.spec.ts), so the kit's six are deleted from the live page
 * first; none applies at 1440 px.
 */
async function withoutContainerRules(page: Page): Promise<number> {
  return page.evaluate(() => {
    let removed = 0;
    for (const sheet of document.styleSheets) {
      for (let i = sheet.cssRules.length - 1; i >= 0; i -= 1) {
        if (sheet.cssRules[i] instanceof CSSContainerRule) {
          sheet.deleteRule(i);
          removed += 1;
        }
      }
    }
    return removed;
  });
}

/** The Alfa rules the page fails, each with its target; empty when it passes. */
export async function alfaFailures(page: Page): Promise<string[]> {
  expect(await withoutContainerRules(page)).toBe(6);
  const document = await page.evaluateHandle(() => window.document);
  const alfaPage = await Playwright.toPage(document);
  const outcomes = await Audit.of(alfaPage, rules).evaluate();
  return [...outcomes]
    .filter((outcome) => Outcome.isFailed(outcome))
    .map((outcome) => {
      const json = outcome.toJSON() as { rule: { uri: string }; target?: unknown };
      return `${json.rule.uri}: ${JSON.stringify(json.target).slice(0, 200)}`;
    });
}
