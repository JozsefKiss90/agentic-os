// Jarvis's root page against a fixture vault, at 1440 px and at 1024 px (the
// browser projects, playwright.config.ts): the seven regions of the reference
// grid, placed as the Jarvis spec's layout table says at 1440 and in two
// columns at 1024 as the design direction decided, every
// control reachable by keyboard with focus visible, and Siteimprove Alfa
// passing on the page.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { AAA_ONLY_RULES, auditWithAlfa, expectKeyboardReachesEverything } from './jarvis';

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
  // The centre draws once the graph route has answered.
  await expect(page.locator('svg[data-galaxy] [data-node]').first()).toBeVisible();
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

/** Every region's box, found by its landmark role and label. */
async function regions(page: Page) {
  return {
    strip: await box(region(page, 'region', 'Jarvis')),
    tabs: await box(region(page, 'navigation', 'Sections')),
    focus: await box(region(page, 'region', 'Focus')),
    centre: await box(region(page, 'region', 'Centre')),
    findings: await box(region(page, 'region', 'Stack findings')),
    usage: await box(region(page, 'region', 'Usage')),
    skills: await box(region(page, 'region', 'Skills catalogue')),
    brain: await box(region(page, 'region', 'Brain observatory')),
    tiers: await box(region(page, 'region', 'Tiers')),
  };
}

/** The wide layout (three columns) is drawn from 1280 px up; the two-column layout below it, down to 1024. */
const WIDE_FROM = 1280;

/** The tier cards: the bottom row, T0 to T7 left to right, under the lower row. */
async function expectTierCardsInARow(page: Page): Promise<void> {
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
}

test('the seven regions are present, labelled and placed as the layout table says', async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');
  const { strip, tabs, focus, centre, findings, usage, skills, brain, tiers } = await regions(page);

  // Top strip, section tabs and tier cards: full width at every width; the tabs under the strip.
  for (const full of [strip, tabs, tiers]) {
    expect(full.x).toBeLessThan(24);
    expect(right(full)).toBeGreaterThan(viewport.width - 24);
  }
  expect(tabs.y).toBeGreaterThanOrEqual(bottom(strip));
  // The centre is the largest region at every width.
  for (const other of [focus, findings, usage, skills, brain]) {
    expect(centre.width * centre.height).toBeGreaterThan(other.width * other.height);
  }

  if (viewport.width >= WIDE_FROM) {
    // Focus upper left, centre, stack findings upper right, side by side under the tabs.
    for (const column of [focus, centre, findings]) {
      expect(column.y).toBeGreaterThanOrEqual(bottom(tabs));
      expect(column.y).toBeCloseTo(focus.y, 0);
    }
    expect(focus.x).toBeLessThan(24);
    expect(right(focus)).toBeLessThanOrEqual(centre.x);
    expect(right(centre)).toBeLessThanOrEqual(findings.x);
    expect(right(findings)).toBeGreaterThan(viewport.width - 24);
    // About 300 px either side.
    for (const side of [focus, findings]) expect(Math.abs(side.width - 300)).toBeLessThanOrEqual(20);

    // The lower row: Usage, skills catalogue, brain observatory, side by side under the three columns.
    for (const panel of [usage, skills, brain]) {
      expect(panel.y).toBeGreaterThanOrEqual(Math.max(bottom(focus), bottom(centre), bottom(findings)));
      expect(panel.y).toBeCloseTo(usage.y, 0);
    }
    expect(right(usage)).toBeLessThanOrEqual(skills.x);
    expect(right(skills)).toBeLessThanOrEqual(brain.x);
    expect(usage.x).toBeCloseTo(focus.x, 0);
    expect(brain.x).toBeCloseTo(findings.x, 0);
  } else {
    // Two columns: focus above stack findings on the left, about 300 px wide,
    // the centre beside them on the right, filling the rest and their height.
    for (const side of [focus, findings]) {
      expect(side.x).toBeLessThan(24);
      expect(Math.abs(side.width - 300)).toBeLessThanOrEqual(20);
      expect(right(side)).toBeLessThanOrEqual(centre.x);
    }
    expect(focus.y).toBeGreaterThanOrEqual(bottom(tabs));
    expect(findings.y).toBeGreaterThanOrEqual(bottom(focus));
    expect(centre.y).toBeCloseTo(focus.y, 0);
    expect(bottom(centre)).toBeCloseTo(bottom(findings), 0);
    expect(right(centre)).toBeGreaterThan(viewport.width - 24);

    // The lower row, under both columns: Usage and the skills catalogue side by side,
    // then the brain observatory the width of both, under them.
    for (const panel of [usage, skills]) {
      expect(panel.y).toBeGreaterThanOrEqual(Math.max(bottom(findings), bottom(centre)));
      expect(panel.y).toBeCloseTo(usage.y, 0);
    }
    expect(usage.x).toBeCloseTo(focus.x, 0);
    expect(right(usage)).toBeLessThanOrEqual(skills.x);
    expect(right(skills)).toBeCloseTo(right(centre), 0);
    expect(brain.x).toBeCloseTo(usage.x, 0);
    expect(right(brain)).toBeCloseTo(right(skills), 0);
    expect(brain.y).toBeGreaterThanOrEqual(Math.max(bottom(usage), bottom(skills)));
    expect(bottom(brain)).toBeLessThanOrEqual(tiers.y);
  }

  expect(tiers.y).toBeGreaterThanOrEqual(Math.max(bottom(usage), bottom(skills), bottom(brain)));
  await expectTierCardsInARow(page);
});

test('the page is never wider than the window', async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('at 1440 by 900 the page scrolls a little: the lower row and the tier cards sit below the first screen', async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');
  test.skip(viewport.width < WIDE_FROM, 'the wide layout only; the two-column layout has its own test');
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeGreaterThan(viewport.height);
  expect(height).toBeLessThan(viewport.height * 1.75); // a little: well under two screens
  // The three columns are on the first screen, the lower row does not fit on
  // it, and the tier cards are wholly below it.
  for (const name of ['Focus', 'Centre', 'Stack findings']) expect(bottom(await box(region(page, 'region', name)))).toBeLessThanOrEqual(viewport.height);
  for (const name of ['Usage', 'Skills catalogue']) expect(bottom(await box(region(page, 'region', name)))).toBeGreaterThan(viewport.height);
  expect((await box(region(page, 'region', 'Tiers'))).y).toBeGreaterThanOrEqual(viewport.height);
});

test('at 1024 by 768 the focus panel and the centre start on the first screen, and the page scrolls down, not across', async ({ page }) => {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');
  test.skip(viewport.width >= WIDE_FROM, 'the two-column layout only');
  // Most of the focus panel and the centre are on the first screen.
  for (const name of ['Focus', 'Centre']) {
    const b = await box(region(page, 'region', name));
    expect(viewport.height - b.y).toBeGreaterThan(Math.min(b.height, viewport.height) / 2);
  }
  // The lower row, three panels deep in two rows, and the tier cards below it: well under three screens.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThan(viewport.height * 2.5);
  expect((await box(region(page, 'region', 'Tiers'))).y).toBeGreaterThanOrEqual(viewport.height);
});

test('every control is reachable by keyboard, with focus visible', async ({ page }) => {
  await expectKeyboardReachesEverything(page);
});

test('Siteimprove Alfa passes on the page, at WCAG 2.2 A and AA', async ({ page }) => {
  // The rules left out check only AAA criteria: enhanced contrast and enhanced target size among them.
  expect(AAA_ONLY_RULES).toContain('https://alfa.siteimprove.com/rules/sia-r66');
  expect(AAA_ONLY_RULES).toContain('https://alfa.siteimprove.com/rules/sia-r111');
  expect(AAA_ONLY_RULES).not.toContain('https://alfa.siteimprove.com/rules/sia-r69'); // contrast at AA and AAA: kept
  expect(AAA_ONLY_RULES).not.toContain('https://alfa.siteimprove.com/rules/sia-r113'); // 24 px targets, AA: kept
  expect(await auditWithAlfa(page)).toEqual([]);
});
