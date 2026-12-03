// The brain observatory against the fixture brain store
// (tests/browser/fixture-brain.ts): four pages in three folders with three
// wikilinks between them. The panel draws the brain route's radial, every
// folder and page pearl is reached by the keyboard, and what is picked is
// read out in words. The unconfigured store is checked on day one
// (brain-day-one.spec.ts), whose server sets no store.
import { expect, test, type Page } from '@playwright/test';
import { auditWithAlfa, expectKeyboardReachesEverything } from './jarvis';

const panel = (page: Page) => page.getByRole('region', { name: 'Brain observatory', exact: true });
const radial = (page: Page) => panel(page).locator('svg[data-brain-radial]');

test('the panel draws the radial of the store the brain route reads: its totals, its folders and a pearl for each page', async ({ page, request }) => {
  const brain = await (await request.get('/api/brain')).json();
  expect(brain).toMatchObject({ state: 'read', totalPages: 4, totalChunks: 4, wikilinks: 3 });

  await page.goto('/');
  await expect(panel(page)).toContainText('4 pages in 3 folders, 4 chunks, 3 wikilinks.');
  await expect(panel(page).getByRole('list', { name: 'Folders' }).getByRole('listitem')).toHaveText(['projects (2)', '(root) (1)', 'people (1)']);
  await expect(radial(page)).toBeVisible();
  await expect(radial(page).locator('[data-brain-stop^="folder:"]')).toHaveCount(3);
  await expect(radial(page).locator('[data-brain-stop^="page:"]')).toHaveCount(4);
  await expect(panel(page)).toContainText(brain.store);
});

test('a click on a page pearl reads out its numbers', async ({ page }) => {
  await page.goto('/');
  await radial(page).getByRole('button', { name: /^Page Alpha project/ }).click();
  const picked = panel(page).locator('[data-brain-picked]');
  await expect(picked).toContainText('Page Alpha project (alpha.md) in projects: 7 words, 1 chunk, 2 links');
  await expect(picked).toContainText('Alpha links to beta. Second paragraph here.');
  await expect(radial(page).getByRole('button', { name: /^Page Alpha project/ })).toHaveAttribute('aria-pressed', 'true');
});

test('the radial is one tab stop; the arrow keys move between its folders and pages, and Enter picks one', async ({ page }) => {
  await page.goto('/');
  const first = radial(page).locator('[data-brain-stop][tabindex="0"]');
  await expect(first).toHaveCount(1);
  await expect(radial(page).locator('[data-brain-stop][tabindex="-1"]')).toHaveCount(6);
  await first.focus();
  await expect(first).toHaveAttribute('aria-label', 'Folder projects: 2 pages');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^Page Alpha project/);
  await page.keyboard.press('End');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^Page bob/);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(panel(page).locator('[data-brain-picked]')).toHaveText('Folder projects: 2 pages');
});

test('every control of the page, the radial included, is reached by the keyboard with focus visible', async ({ page }) => {
  await page.goto('/');
  await expect(radial(page)).toBeVisible();
  await expectKeyboardReachesEverything(page);
});

test('Siteimprove Alfa passes with the brain radial drawn', async ({ page }) => {
  await page.goto('/');
  await expect(radial(page)).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
