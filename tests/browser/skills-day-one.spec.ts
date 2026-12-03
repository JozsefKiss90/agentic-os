// The skills catalogue when its folder is missing (the Jarvis spec, story 59):
// the day-one server points the skills route at a folder that does not exist
// (tests/browser/fixture-skills.ts), and the panel says so, naming the folder
// and the setting, instead of standing empty.
import { expect, test } from '@playwright/test';
import { auditWithAlfa } from './jarvis';

test('the catalogue says the skills folder is missing, and names it', async ({ page, request }) => {
  const listing = await (await request.get('/api/skills')).json();
  expect(listing).toMatchObject({ state: 'missing' });
  expect(listing.skills).toBeUndefined();

  await page.goto('/');
  const missing = page.getByRole('region', { name: 'Skills catalogue', exact: true }).locator('[data-skills-missing]');
  await expect(missing).toContainText('No skills folder');
  await expect(missing).toContainText(listing.folder);
  await expect(missing).toContainText('AGENTIC_OS_SKILLS_DIR');
});

test('Siteimprove Alfa passes with the skills folder missing', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-skills-missing]')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
