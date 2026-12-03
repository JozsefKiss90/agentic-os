// The skills catalogue in the lower row (the Jarvis spec, stories 56 and 57),
// served from the fixture skills folder (tests/browser/fixture-skills.ts):
// the installed skills by group with their descriptions, matching the skills
// route, and one skill's full text opened read-only from the keyboard and
// closed again. Alfa audits the page with the reader open.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { auditWithAlfa } from './jarvis';
import { SKILL_HTML_LINE } from './fixture-skills';

const catalogue = (page: Page): Locator => page.getByRole('region', { name: 'Skills catalogue', exact: true });
const reader = (page: Page): Locator => page.getByRole('dialog', { name: 'pen-beats' });

test('lists the fixture skills by group, each with its description, as the skills route lists them', async ({ page, request }) => {
  const listing = await (await request.get('/api/skills')).json();
  expect(listing.state).toBe('read');
  expect(listing.skills.map((s: { id: string; group: string }) => `${s.group}/${s.id}`)).toEqual(['pen/pen-beats', 'pen/pen-shape', 'Ungrouped/tdd']);

  await page.goto('/');
  await expect(catalogue(page)).toContainText('3 skills in 2 groups');
  // The group counts are a bar list, in the listing's order (Ungrouped last).
  const perGroup = catalogue(page).getByRole('list', { name: 'Skills per group' }).getByRole('listitem');
  await expect(perGroup).toHaveText([/pen\s*2/, /Ungrouped\s*1/]);
  const pen = catalogue(page).getByRole('list', { name: 'Skills in pen' });
  await expect(pen.getByRole('listitem')).toHaveCount(2);
  await expect(pen.getByRole('listitem').nth(0)).toContainText('pen-beats');
  await expect(pen.getByRole('listitem').nth(0)).toContainText('Find the beats of a draft.');
  await expect(pen.getByRole('listitem').nth(1)).toContainText('Shape a draft into sections.');
  const ungrouped = catalogue(page).getByRole('list', { name: 'Skills in Ungrouped' });
  await expect(ungrouped.getByRole('listitem')).toHaveCount(1);
  await expect(ungrouped).toContainText('Test-driven development.');
});

test("opens a skill's full text from the keyboard, read-only and as text, and closes it again with focus back on the skill", async ({ page }) => {
  await page.goto('/');
  const row = catalogue(page).getByRole('button', { name: /pen-beats/ });
  await expect(row).toBeVisible();

  let reached = false;
  for (let i = 0; i < 150 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = await row.evaluate((el) => el === document.activeElement);
  }
  expect(reached).toBe(true);
  const visible = await row.evaluate((el) => {
    const style = getComputedStyle(el);
    return (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
  });
  expect(visible).toBe(true);

  await page.keyboard.press('Enter');
  await expect(reader(page)).toBeVisible();
  const text = reader(page).locator('[data-skill-text]');
  await expect(text).toContainText('List the beats, then cut the weakest.');
  // The text is shown as it is on disk: a line that looks like HTML is text, not markup.
  await expect(text).toContainText(SKILL_HTML_LINE);
  await expect(text.locator('script, b')).toHaveCount(0);
  expect(await page.title()).not.toBe('injected');
  // Nothing in the reader edits: no field, no editable text.
  await expect(reader(page).locator('input, textarea, select, [contenteditable="true"]')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(reader(page)).toHaveCount(0);
  await expect(row).toBeFocused();

  // The close button closes it too, from the keyboard.
  await page.keyboard.press('Enter');
  await expect(reader(page)).toBeVisible();
  await reader(page).getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Enter');
  await expect(reader(page)).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('the catalogue scrolls inside the panel in a box that is a tab stop, before its skills in the tab order', async ({ page }) => {
  await page.goto('/');
  const scroller = catalogue(page).getByRole('group', { name: 'Installed skills' });
  await expect(scroller).toHaveAttribute('tabindex', '0');
  await scroller.focus();
  expect(await scroller.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Tab');
  await expect(catalogue(page).getByRole('button', { name: /pen-beats/ })).toBeFocused();
});

test('the skills route gives no text for a name it did not list', async ({ request }) => {
  for (const id of ['nonexistent', '..%2F..%2Fetc%2Fpasswd', 'tdd%2FSKILL.md']) {
    const response = await request.get(`/api/skills/${id}`);
    expect(response.status()).toBe(404);
    expect((await response.json()).text).toBeUndefined();
  }
});

test('Siteimprove Alfa passes with a skill open', async ({ page }) => {
  await page.goto('/');
  await catalogue(page).getByRole('button', { name: /pen-beats/ }).click();
  await expect(reader(page).locator('[data-skill-text]')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
