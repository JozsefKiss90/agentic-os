// The Usage panel against the fixture transcripts (tests/fixture-usage.ts):
// the burn per plan, per model, per machine and per lane matches the usage
// route, Ollama reads "Not reported" with its reason, never zero, and Alfa
// passes. The panel with its source missing is checked on day one
// (usage-day-one.spec.ts), whose server has no transcript folder.
import { expect, test, type Page } from '@playwright/test';
import { auditWithAlfa } from './jarvis';

const usagePanel = (page: Page) => page.getByRole('region', { name: 'Usage', exact: true });

test('the panel shows the burn per plan, per model, per machine and per lane, as the usage route gives it', async ({ page, request }) => {
  const usage = await (await request.get('/api/usage')).json();
  expect(usage.configured).toBe(true);
  expect(usage.plans.map((p: { plan: string; burn: number | null }) => [p.plan, p.burn])).toEqual([
    ['claude', 290],
    ['codex', 700],
    ['ollama', null],
  ]);

  await page.goto('/');
  const panel = usagePanel(page);
  await expect(panel.locator('[data-usage]')).toBeVisible();
  await expect(panel.getByText('990 tokens burned in the last 7 days on fixture-machine.')).toBeVisible();
  await expect(panel.locator('[data-plan="claude"]')).toContainText('290 tokens');
  await expect(panel.locator('[data-plan="codex"]')).toContainText('700 tokens');
  await expect(panel.locator('[data-plan="codex"]')).toContainText('Weekly limit 41 % used');
  const ollama = panel.locator('[data-plan="ollama"]');
  await expect(ollama).toHaveAttribute('data-reported', 'false');
  await expect(ollama).toContainText('Not reported');
  await expect(ollama).toContainText('Ollama keeps no token counts');
  await expect(ollama).not.toContainText(/\b0\b/);
  await expect(panel.locator('[data-ollama="down"]')).toHaveText('Ollama does not answer at http://127.0.0.1:9.');

  const bars = (name: string) => panel.getByRole('list', { name }).getByRole('listitem');
  await expect(bars('Burn per model')).toHaveText([/codex\s*700/, /claude-opus-fixture\s*220/, /claude-sonnet-fixture\s*60/, /claude-haiku-fixture\s*10/]);
  await expect(bars('Burn per machine')).toHaveText([/fixture-machine\s*990/]);
  await expect(bars('Burn per lane')).toHaveText([/Interactive sessions\s*890/, /Subagents\s*70/, /Headless and SDK runs\s*20/, /Memory observer\s*10/]);
  await expect(panel.getByText('Burn = input + output + cache writes. Cache reads are not counted.')).toBeVisible();
  await expect(panel.locator('[data-usage-missing]')).toHaveCount(0);
});

test('Siteimprove Alfa passes with the Usage panel filled', async ({ page }) => {
  await page.goto('/');
  await expect(usagePanel(page).locator('[data-usage]')).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
