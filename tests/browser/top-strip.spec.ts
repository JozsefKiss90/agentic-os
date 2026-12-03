// The top strip and the tier cards against the fixture vault
// (tests/browser/fixtures.ts; day one is in top-strip-day-one.spec.ts): the
// counts, the lint grade, uncovered needs, unlinked tools and the matrix
// commit from the summary and graph routes, "not checked" in the in-attention
// slot, eight tier cards with their counts, a card focusing its tier by click
// and by keyboard, the numbers changing on the next poll, and nothing on the
// page that acts.
import { expect, test } from '@playwright/test';
import { auditWithAlfa, expectStripMatchesRoutes, field, stripStat, tierCard, tierCardCount, type Summary } from './jarvis';

test.describe('on the fixture vault', () => {
  test('the strip shows the counts, the lint grade, uncovered needs, unlinked tools and the matrix commit, and attention is not checked', async ({ page }) => {
    await page.goto('/');
    const summary = await expectStripMatchesRoutes(page);
    // gamma implemented, beta retired, alpha, delta and epsilon catalogued.
    expect(summary.counts).toEqual({ catalogued: 3, implemented: 1, retired: 1 });
    await expect(stripStat(page, 'Catalogued')).toHaveText('3');
    // N01 is served by alpha (catalogued) and beta (retired); N02 by gamma (implemented).
    await expect(stripStat(page, 'Uncovered needs')).toHaveText('1');
    const graph = await (await page.request.get('/api/graph')).json();
    await expect(stripStat(page, 'Unlinked tools')).toHaveText(String(graph.unlinked));
    await expect(stripStat(page, 'In attention')).toHaveText('not checked');
  });

  test('eight tier cards, T0 to T7, each with its counts, and no attention mark', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('[data-region="tiers"] [data-tier]');
    await expect(cards).toHaveCount(8);
    for (let i = 0; i < 8; i += 1) await expect(cards.nth(i)).toHaveAttribute('data-tier', `T${i}`);
    const expected: Record<string, [number, number, number]> = { T0: [2, 0, 1], T1: [1, 1, 0], T2: [0, 0, 0], T7: [0, 0, 0] };
    for (const [tier, [catalogued, implemented, retired]] of Object.entries(expected)) {
      await expect(tierCardCount(page, tier, 'catalogued')).toHaveText(String(catalogued));
      await expect(tierCardCount(page, tier, 'implemented')).toHaveText(String(implemented));
      await expect(tierCardCount(page, tier, 'retired')).toHaveText(String(retired));
    }
    await expect(page.locator('[data-region="tiers"] [data-attention]')).toHaveCount(0);
    await expect(page.locator('[data-region="tiers"]')).not.toContainText('In attention');
  });

  test('a click anywhere on a card focuses its tier; a tier the snapshot lacks offers nothing to click', async ({ page }) => {
    await page.goto('/');
    await expect(tierCardCount(page, 'T1', 'implemented')).toHaveText('1');
    // Near the card's lower right corner, over its counts, not its heading.
    const box = await tierCard(page, 'T1').boundingBox();
    if (box === null) throw new Error('the card has no box');
    await tierCard(page, 'T1').click({ position: { x: box.width - 12, y: box.height - 12 } });
    await expect(page).toHaveURL(/[?&]focus=T1(&|$)/);
    await expect(field(page, 'Kind')).toHaveText('Tier');
    await expect(tierCard(page, 'T1')).toHaveAttribute('data-focused', 'true');
    await expect(tierCard(page, 'T1').getByRole('button', { name: 'T1', exact: true })).toHaveAttribute('aria-current', 'true');
    await expect(tierCard(page, 'T5').getByRole('button')).toHaveCount(0);
  });

  test('a tier card focuses its tier from the keyboard', async ({ page }) => {
    await page.goto('/');
    const button = tierCard(page, 'T0').getByRole('button', { name: 'T0', exact: true });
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
    await tierCard(page, 'T1').getByRole('button').focus();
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
    await expect(stripStat(page, 'Implemented')).toHaveText('1');

    // As if a promote had landed: the next read on focus shows it.
    implemented = 2;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(stripStat(page, 'Implemented')).toHaveText('2');
    await expect(tierCardCount(page, 'T1', 'implemented')).toHaveText('2');

    // And on the slow interval, with the window left alone.
    implemented = 3;
    await page.clock.runFor(60_000);
    await expect(stripStat(page, 'Implemented')).toHaveText('3');
  });

  test('the page reads only with GET: nothing on it writes, runs a command or calls anything that acts', async ({ page }) => {
    const methods = new Set<string>();
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) methods.add(request.method());
    });
    await page.goto('/');
    await expect(stripStat(page, 'Catalogued')).toHaveText('3');
    await tierCard(page, 'T0').click();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(field(page, 'Kind')).toHaveText('Tier');
    expect([...methods]).toEqual(['GET']);
    expect(await page.locator('form, input, textarea, select').count()).toBe(0);
  });

  test('Siteimprove Alfa passes with the strip and the cards filled', async ({ page }) => {
    await page.goto('/');
    await expect(stripStat(page, 'Catalogued')).toHaveText('3');
    await expect(page.locator('svg[data-galaxy] [data-node]').first()).toBeVisible();
    expect(await auditWithAlfa(page)).toEqual([]);
  });
});
