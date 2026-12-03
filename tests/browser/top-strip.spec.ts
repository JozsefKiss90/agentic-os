// The top strip and the tier cards (ticket 29) against both fixtures
// (tests/browser/fixtures.ts): the counts, the lint grade, uncovered needs,
// unlinked tools and the matrix commit from the summary and graph routes, "not
// checked" in the in-attention slot, eight tier cards with their counts, a
// card focusing its tier by click and by keyboard, the numbers changing on the
// next poll, and nothing on the page that acts.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { auditWithAlfa, field } from './jarvis';

function strip(page: Page): Locator {
  return page.getByRole('region', { name: 'Jarvis', exact: true });
}

/** The strip's value for a label, as a partner reads it. */
function stat(page: Page, label: string): Locator {
  return strip(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
}

function card(page: Page, tier: string): Locator {
  return page.locator(`[data-region="tiers"] [data-tier="${tier}"]`);
}

/** A card's count for a status. */
function cardCount(page: Page, tier: string, status: string): Locator {
  return card(page, tier).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${status}$`) }) }).locator('dd');
}

type Counts = { catalogued: number; implemented: number; retired: number };
type Summary = { matrixCommit: string; counts: Counts; tiers: { id: string; counts: Counts }[]; lint: { errors: number; findings: number; toDo: number } };

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const lintLine = (lint: Summary['lint']): string => `${plural(lint.errors, 'error', 'errors')} · ${plural(lint.findings, 'finding', 'findings')} · ${plural(lint.toDo, 'to-do', 'to-dos')}`;

async function expectStripMatchesRoutes(page: Page): Promise<Summary> {
  const summary = (await (await page.request.get('/api/summary')).json()) as Summary;
  await expect(stat(page, 'Catalogued')).toHaveText(String(summary.counts.catalogued));
  await expect(stat(page, 'Implemented')).toHaveText(String(summary.counts.implemented));
  await expect(stat(page, 'Retired')).toHaveText(String(summary.counts.retired));
  await expect(stat(page, 'Lint')).toHaveText(lintLine(summary.lint));
  await expect(stat(page, 'Matrix commit')).toHaveText(summary.matrixCommit.slice(0, 7));
  await expect(stat(page, 'Matrix commit').locator('[data-commit]')).toHaveAttribute('data-commit', summary.matrixCommit);
  return summary;
}

test.describe('on the fixture vault', () => {
  test('the strip shows the counts, the lint grade, uncovered needs, unlinked tools and the matrix commit, and attention is not checked', async ({ page }) => {
    await page.goto('/');
    const summary = await expectStripMatchesRoutes(page);
    // gamma implemented, beta retired, alpha, delta and epsilon catalogued.
    expect(summary.counts).toEqual({ catalogued: 3, implemented: 1, retired: 1 });
    await expect(stat(page, 'Catalogued')).toHaveText('3');
    // N01 is served by alpha (catalogued) and beta (retired); N02 by gamma (implemented).
    await expect(stat(page, 'Uncovered needs')).toHaveText('1');
    const graph = await (await page.request.get('/api/graph')).json();
    await expect(stat(page, 'Unlinked tools')).toHaveText(String(graph.unlinked));
    await expect(stat(page, 'In attention')).toHaveText('not checked');
  });

  test('eight tier cards, T0 to T7, each with its counts, and no attention mark', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('[data-region="tiers"] [data-tier]');
    await expect(cards).toHaveCount(8);
    for (let i = 0; i < 8; i += 1) await expect(cards.nth(i)).toHaveAttribute('data-tier', `T${i}`);
    const expected: Record<string, [number, number, number]> = { T0: [2, 0, 1], T1: [1, 1, 0], T2: [0, 0, 0], T7: [0, 0, 0] };
    for (const [tier, [catalogued, implemented, retired]] of Object.entries(expected)) {
      await expect(cardCount(page, tier, 'catalogued')).toHaveText(String(catalogued));
      await expect(cardCount(page, tier, 'implemented')).toHaveText(String(implemented));
      await expect(cardCount(page, tier, 'retired')).toHaveText(String(retired));
    }
    await expect(page.locator('[data-region="tiers"] [data-attention]')).toHaveCount(0);
    await expect(page.locator('[data-region="tiers"]')).not.toContainText('In attention');
  });

  test('a click anywhere on a card focuses its tier; a tier the snapshot lacks offers nothing to click', async ({ page }) => {
    await page.goto('/');
    await expect(cardCount(page, 'T1', 'implemented')).toHaveText('1');
    // Near the card's lower right corner, over its counts, not its heading.
    const box = await card(page, 'T1').boundingBox();
    if (box === null) throw new Error('the card has no box');
    await card(page, 'T1').click({ position: { x: box.width - 12, y: box.height - 12 } });
    await expect(page).toHaveURL(/[?&]focus=T1(&|$)/);
    await expect(field(page, 'Kind')).toHaveText('Tier');
    await expect(card(page, 'T1')).toHaveAttribute('data-focused', 'true');
    await expect(card(page, 'T1').getByRole('button', { name: 'T1', exact: true })).toHaveAttribute('aria-current', 'true');
    await expect(card(page, 'T5').getByRole('button')).toHaveCount(0);
  });

  test('a tier card focuses its tier from the keyboard', async ({ page }) => {
    await page.goto('/');
    const button = card(page, 'T0').getByRole('button', { name: 'T0', exact: true });
    await expect(button).toBeVisible();
    let reached = false;
    for (let i = 0; i < 60 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await button.evaluate((el) => el === document.activeElement);
    }
    expect(reached).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/[?&]focus=T0(&|$)/);
    await expect(field(page, 'Name')).toHaveText('Lower');
    await card(page, 'T1').getByRole('button').focus();
    await page.keyboard.press(' ');
    await expect(page).toHaveURL(/[?&]focus=T1(&|$)/);
  });

  test('a changed answer shows when the window regains focus and on the slow interval, with no file watcher or push', async ({ page }) => {
    await page.clock.install();
    let implemented: number | null = null;
    await page.route('/api/summary', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as Summary;
      if (implemented !== null) {
        body.counts.implemented = implemented;
        const t1 = body.tiers.find((t) => t.id === 'T1');
        if (t1) t1.counts.implemented = implemented;
      }
      await route.fulfill({ response, json: body });
    });
    await page.goto('/');
    await expect(stat(page, 'Implemented')).toHaveText('1');

    // As if a promote had landed: the next read on focus shows it.
    implemented = 2;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(stat(page, 'Implemented')).toHaveText('2');
    await expect(cardCount(page, 'T1', 'implemented')).toHaveText('2');

    // And on the slow interval, with the window left alone.
    implemented = 3;
    await page.clock.runFor(60_000);
    await expect(stat(page, 'Implemented')).toHaveText('3');
  });

  test('the page reads only with GET: nothing on it writes, runs a command or calls anything that acts', async ({ page }) => {
    const methods = new Set<string>();
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) methods.add(request.method());
    });
    await page.goto('/');
    await expect(stat(page, 'Catalogued')).toHaveText('3');
    await card(page, 'T0').click();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(field(page, 'Kind')).toHaveText('Tier');
    expect([...methods]).toEqual(['GET']);
    expect(await page.locator('form, input, textarea, select').count()).toBe(0);
  });

  test('Siteimprove Alfa passes with the strip and the cards filled', async ({ page }) => {
    await page.goto('/');
    await expect(stat(page, 'Catalogued')).toHaveText('3');
    await expect(page.locator('svg[data-galaxy] [data-node]').first()).toBeVisible();
    expect(await auditWithAlfa(page)).toEqual([]);
  });
});

// The day-one server, as playwright.config.ts starts it.
const port = process.env.JARVIS_TEST_PORT ?? '3124';
const dayOnePort = process.env.JARVIS_TEST_DAY_ONE_PORT ?? String(Number(port) + 1000);

test.describe('on the day-one fixture', () => {
  test.use({ baseURL: `http://127.0.0.1:${dayOnePort}` });

  test('every tool catalogued, every need uncovered, attention not checked, and the cards say the same', async ({ page }) => {
    await page.goto('/');
    const summary = await expectStripMatchesRoutes(page);
    expect(summary.counts).toEqual({ catalogued: 5, implemented: 0, retired: 0 });
    await expect(stat(page, 'Uncovered needs')).toHaveText('2');
    await expect(stat(page, 'In attention')).toHaveText('not checked');
    await expect(cardCount(page, 'T0', 'catalogued')).toHaveText('3');
    await expect(cardCount(page, 'T1', 'catalogued')).toHaveText('2');
    for (const tier of ['T0', 'T1']) {
      await expect(cardCount(page, tier, 'implemented')).toHaveText('0');
      await expect(cardCount(page, tier, 'retired')).toHaveText('0');
    }
    await expect(page.locator('[data-region="tiers"] [data-attention]')).toHaveCount(0);
  });

  test('Siteimprove Alfa passes on day one with the strip and the cards filled', async ({ page }) => {
    await page.goto('/');
    await expect(stat(page, 'Catalogued')).toHaveText('5');
    await expect(page.locator('svg[data-galaxy] [data-node]').first()).toBeVisible();
    expect(await auditWithAlfa(page)).toEqual([]);
  });
});
