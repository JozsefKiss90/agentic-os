// The Usage panel with its source missing: the day-one server points the
// usage route at transcript folders that do not exist, so the panel says
// plainly that no source was found, names where it looked, and reads every
// plan "Not reported", never zero.
import { expect, test, type Page } from '@playwright/test';
import { auditWithAlfa } from './jarvis';

const usagePanel = (page: Page) => page.getByRole('region', { name: 'Usage', exact: true });

test('the panel says no usage source was found, names the folders, and reports no plan as zero', async ({ page, request }) => {
  const usage = await (await request.get('/api/usage')).json();
  expect(usage).toMatchObject({ state: 'missing', totalBurn: null, lanes: null });

  await page.goto('/');
  const panel = usagePanel(page);
  const missing = panel.locator('[data-usage-missing]');
  await expect(missing).toContainText('No usage source found');
  await expect(missing).toContainText(usage.message);
  await expect(missing).toContainText('no-claude');
  for (const plan of ['claude', 'codex', 'ollama']) {
    await expect(panel.locator(`[data-plan="${plan}"]`)).toHaveAttribute('data-reported', 'false');
    await expect(panel.locator(`[data-plan="${plan}"]`)).toContainText('Not reported');
  }
  await expect(panel.locator('[data-plan="codex"]')).toContainText('No Codex sessions folder at');
  await expect(panel.getByText('No burn reported for the last 7 days.')).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Burn per model' })).toHaveCount(0);
  // No plan was reported, so there is no bar list of plans, not a list of zero bars.
  await expect(panel.getByRole('list', { name: 'Burn per plan' })).toHaveCount(0);
});

test('Siteimprove Alfa passes with the Usage source missing', async ({ page }) => {
  await page.goto('/');
  await expect(usagePanel(page).locator('[data-usage-missing]')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
