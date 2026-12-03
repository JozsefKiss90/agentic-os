// The Matrix section against the fixture vault (tests/browser/fixtures.ts),
// with the inline count set to 2 (tests/browser/fixture-notes.ts). The
// fixture's three clusters are related so: 0A and 1A by four cross-references
// (alpha and beta serve N01, homed in 1A; alpha overlaps gamma; gamma replaces
// beta), 0B and 1A by two (gamma and epsilon serve N02, homed in 0B), and 0A
// and 0B by one (alpha implements 0B). So 1A (6) and 0A (5) are the two most
// connected, and 0B (3) is shown only in full screen.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { auditWithAlfa, expectKeyboardReachesEverything, field } from './jarvis';

function inline(page: Page): Locator {
  return page.locator('[data-matrix="inline"]');
}

function fullScreen(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Matrix: every cluster' });
}

/** The cluster ids along a grid's columns, in order. */
function columns(grid: Locator): Promise<string[]> {
  return grid.locator('thead [data-cluster-label]').evaluateAll((els) => els.map((el) => el.getAttribute('data-cluster-label') ?? ''));
}

function rows(grid: Locator): Promise<string[]> {
  return grid.locator('tbody [data-cluster-label]').evaluateAll((els) => els.map((el) => el.getAttribute('data-cluster-label') ?? ''));
}

function cell(grid: Locator, row: string, column: string): Locator {
  return grid.locator(`[data-cell="${row} ${column}"]`);
}

/** What a cell lists by kind, one line each. */
function kinds(grid: Locator, row: string, column: string): Promise<string[]> {
  return cell(grid, row, column).getByRole('listitem').allInnerTexts();
}

test('the inline grid shows the most connected clusters, as many as the setting says, in matrix order', async ({ page }) => {
  await page.goto('/?section=matrix');
  await expect(inline(page).getByRole('table')).toBeVisible();
  expect(await columns(inline(page))).toEqual(['0A', '1A']);
  expect(await rows(inline(page))).toEqual(['0A', '1A']);
  await expect(inline(page)).toContainText('The 2 most connected of 3 clusters');
});

test("a cell shows the relation's total and its per-kind counts, the same from either side, and the diagonal is the cluster itself", async ({ page }) => {
  await page.goto('/?section=matrix');
  for (const [row, column] of [['0A', '1A'], ['1A', '0A']] as const) {
    await expect(cell(inline(page), row, column)).toHaveAttribute('data-total', '4');
    await expect(cell(inline(page), row, column).locator('.jv-matrix-total')).toHaveText('4');
    expect(await kinds(inline(page), row, column)).toEqual(['Serves 2', 'Overlaps 1', 'Replaces 1']);
  }
  await expect(cell(inline(page), '0A', '0A')).toContainText('the same cluster');
  await expect(cell(inline(page), '0A', '0A')).not.toHaveAttribute('data-total', /.*/);
});

test('the full-screen view shows every cluster, and opens and closes from the keyboard', async ({ page }) => {
  await page.goto('/?section=matrix');
  const open = page.getByRole('button', { name: 'Full screen: all 3 clusters' });
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(fullScreen(page)).toBeVisible();
  expect(await columns(fullScreen(page))).toEqual(['0A', '0B', '1A']);
  expect(await rows(fullScreen(page))).toEqual(['0A', '0B', '1A']);
  await expect(cell(fullScreen(page), '0B', '1A')).toHaveAttribute('data-total', '2');
  expect(await kinds(fullScreen(page), '0B', '1A')).toEqual(['Serves 2']);
  expect(await kinds(fullScreen(page), '0A', '0B')).toEqual(['Implements 1']);
  // It fills the window.
  const size = await fullScreen(page).boundingBox();
  const viewport = page.viewportSize();
  expect(size?.width ?? 0).toBeGreaterThan((viewport?.width ?? 0) - 80);
  expect(size?.height ?? 0).toBeGreaterThan((viewport?.height ?? 0) - 80);

  // The keyboard is inside the view, and Escape closes it and gives the keyboard back to the button.
  expect(await fullScreen(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(fullScreen(page)).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('a click on a row or column label focuses the cluster, inline and in full screen', async ({ page }) => {
  await page.goto('/?section=matrix');
  await inline(page).locator('thead [data-cluster-label="1A"]').click();
  await expect(page).toHaveURL(/[?&]focus=1A(&|$)/);
  await expect(field(page, 'Kind')).toHaveText('Cluster');
  await expect(field(page, 'Id')).toHaveText('1A');
  await expect(inline(page).locator('thead th[data-focused]')).toHaveCount(1);

  await inline(page).locator('tbody [data-cluster-label="0A"]').click();
  await expect(page).toHaveURL(/[?&]focus=0A(&|$)/);
  await expect(field(page, 'Id')).toHaveText('0A');

  // 0B is only in full screen; its label focuses it and closes the view, so the focus panel shows.
  await page.getByRole('button', { name: 'Full screen: all 3 clusters' }).click();
  await fullScreen(page).locator('tbody [data-cluster-label="0B"]').click();
  await expect(fullScreen(page)).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]focus=0B(&|$)/);
  await expect(field(page, 'Id')).toHaveText('0B');
  await expect(page).toHaveURL(/section=matrix/);
});

test('a label focuses its cluster from the keyboard', async ({ page }) => {
  await page.goto('/?section=matrix');
  await inline(page).locator('tbody [data-cluster-label="1A"]').focus();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Id')).toHaveText('1A');
});

test('section=matrix survives a reload, with the focus', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Matrix' }).click();
  await expect(page).toHaveURL(/section=matrix/);
  await inline(page).locator('thead [data-cluster-label="0A"]').click();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Matrix' })).toHaveAttribute('aria-selected', 'true');
  await expect(inline(page).getByRole('table')).toBeVisible();
  await expect(field(page, 'Id')).toHaveText('0A');
});

test('Siteimprove Alfa passes on the Matrix section inline', async ({ page }) => {
  await page.goto('/?section=matrix&focus=0A');
  await expect(inline(page).getByRole('table')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});

// The audit takes the kit's container rules out of the page it reads, so each audit has a page of its own.
test('Siteimprove Alfa passes on the Matrix section in full screen', async ({ page }) => {
  await page.goto('/?section=matrix&focus=0A');
  await page.getByRole('button', { name: 'Full screen: all 3 clusters' }).click();
  await expect(fullScreen(page).getByRole('table')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});

test('every control of the Matrix section is reached from the keyboard, each with focus visible', async ({ page }) => {
  await page.goto('/?section=matrix');
  await expect(inline(page).getByRole('table')).toBeVisible();
  await expectKeyboardReachesEverything(page);
});
