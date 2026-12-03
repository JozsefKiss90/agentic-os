// The stack findings (the Jarvis spec, "Stack findings"): the top five in the
// upper-right panel and every finding in the Stack findings section, against
// the fixture vault (tests/browser/fixtures.ts; day one is in
// findings-day-one.spec.ts). What each shows is read against the graph route's
// own answer; a target focuses from a click and from the keyboard, and the
// section survives a reload.
import { expect, test } from '@playwright/test';
import { auditWithAlfa, centre, expectFindingsPanelMatches, expectFindingsSectionMatches, field, findingsPanel, graphOf } from './jarvis';

test.describe('the fixture vault', () => {
  test('the panel shows the top findings with their severity, rule and target count, worded apart from lint', async ({ page }) => {
    await page.goto('/');
    const graph = await graphOf(page);
    await expectFindingsPanelMatches(page, graph);
    // N01: alpha catalogued and beta retired, so no implemented tool serves it; N02 is served by gamma alone.
    await expect(findingsPanel(page).locator('[data-finding="uncovered-need"]')).toContainText('1 need');
    await expect(findingsPanel(page).locator('[data-finding="single-tool-need"]')).toContainText('1 need');
    await expect(findingsPanel(page)).toContainText('What the stack lacks or doubles up on');
    await expect(findingsPanel(page)).toContainText('Lint’s findings, where the vault disagrees with the matrix');
  });

  test('the panel links to the full section, which lists every finding with its targets and fix, and survives a reload', async ({ page }) => {
    await page.goto('/');
    const graph = await graphOf(page);
    await findingsPanel(page).getByRole('link', { name: 'All stack findings' }).click();
    await expect(page).toHaveURL(/[?&]section=findings(&|$)/);
    await expect(page.getByRole('tab', { name: 'Stack findings' })).toHaveAttribute('aria-selected', 'true');
    await expectFindingsSectionMatches(page, graph);
    await expect(centre(page).locator('[data-finding="uncovered-need"] [data-target]')).toHaveText([/Review \(N01\).*served by no implemented tool/]);

    await page.reload();
    await expect(page.getByRole('tab', { name: 'Stack findings' })).toHaveAttribute('aria-selected', 'true');
    await expectFindingsSectionMatches(page, graph);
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
    await expect(findingsPanel(page).getByRole('listitem').first()).toBeVisible();
    await findingsPanel(page).getByRole('link', { name: 'All stack findings' }).focus();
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
