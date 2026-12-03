// Jarvis's root page at 1440 px against a fixture vault: the seven regions of
// the reference grid, placed as the Jarvis spec's layout table says, every
// control reachable by keyboard with focus visible, and Siteimprove Alfa
// passing on the page.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Audit, Outcome } from '@siteimprove/alfa-act';
import { Playwright } from '@siteimprove/alfa-playwright';
import rules from '@siteimprove/alfa-rules';

type Box = { x: number; y: number; width: number; height: number };

async function box(locator: Locator): Promise<Box> {
  await expect(locator).toBeVisible();
  const found = await locator.boundingBox();
  if (found === null) throw new Error('the region has no box');
  return found;
}

const right = (b: Box): number => b.x + b.width;
const bottom = (b: Box): number => b.y + b.height;

/** A region by its landmark role and visible label. */
function region(page: Page, role: 'region' | 'navigation', name: string): Locator {
  return page.getByRole(role, { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the G kit is styled under data-ui="glados" with the Obelisk palette', async ({ page }) => {
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-ui', 'glados');
  await expect(html).toHaveAttribute('data-accent', 'obelisk');
  // The ground is the Obelisk stage, #0D0D0E, painted through the kit's --g-bg.
  expect(await html.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(13, 13, 14)');
  // A kit card wears plate-top, #1A1B20, with square corners.
  const card = page.locator('[data-region="focus"]');
  expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(26, 27, 32)');
  expect(await card.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('0px');
});

test('the seven regions are present, labelled and placed as the layout table says', async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');

  const strip = await box(region(page, 'region', 'Jarvis'));
  const tabs = await box(region(page, 'navigation', 'Sections'));
  const focus = await box(region(page, 'region', 'Focus'));
  const centre = await box(region(page, 'region', 'Centre'));
  const findings = await box(region(page, 'region', 'Stack findings'));
  const usage = await box(region(page, 'region', 'Usage'));
  const skills = await box(region(page, 'region', 'Skills catalogue'));
  const brain = await box(region(page, 'region', 'Brain observatory'));
  const tiers = await box(region(page, 'region', 'Tiers'));

  // Top strip: full width; section tabs: full width, under the strip.
  for (const full of [strip, tabs, tiers]) {
    expect(full.x).toBeLessThan(24);
    expect(right(full)).toBeGreaterThan(viewport.width - 24);
  }
  expect(tabs.y).toBeGreaterThanOrEqual(bottom(strip));

  // Focus upper left, centre, stack findings upper right, side by side under the tabs.
  for (const column of [focus, centre, findings]) {
    expect(column.y).toBeGreaterThanOrEqual(bottom(tabs));
    expect(column.y).toBeCloseTo(focus.y, 0);
  }
  expect(focus.x).toBeLessThan(24);
  expect(right(focus)).toBeLessThanOrEqual(centre.x);
  expect(right(centre)).toBeLessThanOrEqual(findings.x);
  expect(right(findings)).toBeGreaterThan(viewport.width - 24);
  // About 300 px either side; the centre the largest.
  for (const side of [focus, findings]) expect(Math.abs(side.width - 300)).toBeLessThanOrEqual(20);
  for (const other of [focus, findings, usage, skills, brain]) {
    expect(centre.width * centre.height).toBeGreaterThan(other.width * other.height);
  }

  // The lower row: Usage, skills catalogue, brain observatory, side by side under the three columns.
  for (const panel of [usage, skills, brain]) {
    expect(panel.y).toBeGreaterThanOrEqual(Math.max(bottom(focus), bottom(centre), bottom(findings)));
    expect(panel.y).toBeCloseTo(usage.y, 0);
  }
  expect(right(usage)).toBeLessThanOrEqual(skills.x);
  expect(right(skills)).toBeLessThanOrEqual(brain.x);
  expect(usage.x).toBeCloseTo(focus.x, 0);
  expect(brain.x).toBeCloseTo(findings.x, 0);

  // The tier cards: the bottom row, T0 to T7 left to right.
  expect(tiers.y).toBeGreaterThanOrEqual(bottom(usage));
  const cards = page.locator('[data-region="tiers"] [data-tier]');
  await expect(cards).toHaveCount(8);
  const boxes: Box[] = [];
  for (let i = 0; i < 8; i += 1) {
    const card = cards.nth(i);
    await expect(card).toHaveAttribute('data-tier', `T${i}`);
    await expect(card.getByRole('heading', { name: `T${i}`, exact: true })).toBeVisible();
    boxes.push(await box(card));
  }
  for (let i = 1; i < 8; i += 1) {
    expect(boxes[i]?.x).toBeGreaterThanOrEqual(right(boxes[i - 1] as Box));
    expect(boxes[i]?.y).toBeCloseTo(boxes[0]?.y ?? 0, 0);
  }

  // Each region is labelled and, for now, empty.
  for (const name of ['Focus', 'Centre', 'Stack findings', 'Usage', 'Skills catalogue', 'Brain observatory']) {
    await expect(region(page, 'region', name).getByText('Not built yet')).toBeVisible();
  }
});

test('at 1440 by 900 the page scrolls a little: the lower row and the tier cards sit below the first screen', async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeGreaterThan(viewport.height);
  expect(height).toBeLessThan(viewport.height * 1.75); // a little: well under two screens
  // The three columns are on the first screen, the lower row does not fit on
  // it, and the tier cards are wholly below it.
  for (const name of ['Focus', 'Centre', 'Stack findings']) expect(bottom(await box(region(page, 'region', name)))).toBeLessThanOrEqual(viewport.height);
  for (const name of ['Usage', 'Skills catalogue', 'Brain observatory']) expect(bottom(await box(region(page, 'region', name)))).toBeGreaterThan(viewport.height);
  expect((await box(region(page, 'region', 'Tiers'))).y).toBeGreaterThanOrEqual(viewport.height);
});

/** Every element the page lets the keyboard reach, in DOM order. */
async function tabbable(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const selector = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0)
      .map((el) => el.outerHTML.slice(0, 120));
  });
}

test('every control is reachable by keyboard, with focus visible', async ({ page }) => {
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
});

/**
 * Alfa's DOM reader (@siteimprove/alfa-dom 0.120.0) has no case for
 * CSSContainerRule: it throws on the first @container rule and drops the whole
 * stylesheet, so every rule would then be audited against default black on
 * white. The kit's CSS has six @container rules, and none applies to this page
 * at 1440 px (the three-col GPage layout, containers under 760 px, and .g-stat
 * and .g-seg-opt, which the page does not have). So they are deleted from the
 * live page before Alfa reads it, and the test checks it found exactly those.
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

test('Siteimprove Alfa passes on the page', async ({ page }) => {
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
  const outcomes = await Audit.of(alfaPage, rules).evaluate();
  const failed = [...outcomes]
    .filter((outcome) => Outcome.isFailed(outcome))
    .map((outcome) => {
      const json = outcome.toJSON() as { rule: { uri: string }; target?: unknown };
      return `${json.rule.uri}: ${JSON.stringify(json.target).slice(0, 200)}`;
    });
  expect(failed).toEqual([]);
});
