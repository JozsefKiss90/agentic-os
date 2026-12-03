// The opened note (the Jarvis spec, "Moving from a star"): the note from the
// Markdown Engine's note route in the centre, its wikilinks followed inside
// Jarvis, a heading link scrolling to its heading, a note that fails its schema
// reported as lint words it, an unknown note reported not found, and the link
// to the note in Obsidian. Against the fixture vault and the fixture settings
// (tests/browser/fixture-notes.ts).
import { expect, test, type Page } from '@playwright/test';
import { BROKEN_LINT_LINES, FAR_HEADING, FIXTURE_SETTINGS } from './fixture-notes';
import { alfaFailures, expectKeyboardReachesEverything } from './page-checks';

function centre(page: Page) {
  return page.getByRole('region', { name: 'Centre', exact: true });
}

function note(page: Page) {
  return centre(page).getByRole('article');
}

/** The value the note's frontmatter list gives for a key. */
function frontmatter(page: Page, key: string) {
  return note(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${key}$`) }) }).locator('dd');
}

test('?note= shows the note in the centre: its frontmatter as a list, then its rendered body', async ({ page }) => {
  await page.goto('/?note=alpha');

  await expect(frontmatter(page, 'id')).toHaveText('alpha');
  await expect(frontmatter(page, 'cluster')).toHaveText('0A');
  await expect(frontmatter(page, 'status')).toHaveText('catalogued');
  await expect(note(page).getByRole('heading', { name: 'Alpha', exact: true })).toBeVisible();
  await expect(note(page).getByRole('link', { name: 'Models', exact: true })).toBeVisible();
});

test('"Open in Obsidian" opens the note at its vault path in the vault the setting names', async ({ page }) => {
  await page.goto('/?note=alpha');

  const vault = encodeURIComponent(FIXTURE_SETTINGS.AGENTIC_OS_OBSIDIAN_VAULT);
  await expect(note(page).getByRole('link', { name: 'Open in Obsidian' })).toHaveAttribute('href', `obsidian://open?vault=${vault}&file=tools%2Falpha.md`);
});

test('a wikilink opens the linked note in the same place, and the browser goes back to the first', async ({ page }) => {
  await page.goto('/?note=alpha');

  await note(page).getByRole('link', { name: 'Models', exact: true }).click();

  await expect(frontmatter(page, 'id')).toHaveText('0A');
  await expect(page).toHaveURL(/[?&]note=0A(&|$)/);
  await page.goBack();
  await expect(frontmatter(page, 'id')).toHaveText('alpha');
});

test('a link to a heading scrolls to that heading', async ({ page }) => {
  await page.goto('/?note=Reading');
  const heading = note(page).getByRole('heading', { name: FAR_HEADING, exact: true });
  await expect(heading).toBeAttached();
  await expect(heading).not.toBeInViewport();

  await note(page).getByRole('link', { name: FAR_HEADING }).click();

  await expect(heading).toBeInViewport();
});

test('a note that fails its schema says what is wrong as lint words it, and draws none of the note', async ({ page }) => {
  await page.goto('/?note=Broken');

  const alert = centre(page).getByRole('alert');
  for (const line of BROKEN_LINT_LINES) await expect(alert).toContainText(line);
  await expect(note(page).locator('dl')).toHaveCount(0);
  await expect(note(page).getByRole('heading', { name: 'Broken', exact: true })).toHaveCount(0);
});

test('an unknown note id is dropped from the address with a "not found" message', async ({ page }) => {
  await page.goto('/?note=Nope');

  await expect(centre(page).getByRole('status')).toContainText('not found');
  await expect(centre(page).getByRole('status')).toContainText('Nope');
  await expect(note(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/note=/);
});

test('a wikilink to a note the vault lacks says it was not found', async ({ page }) => {
  await page.goto('/?note=Reading');

  await note(page).getByRole('link', { name: 'Nowhere', exact: true }).click();

  await expect(centre(page).getByRole('status')).toContainText('Nowhere');
  await expect(page).not.toHaveURL(/note=/);
});

test('the back link above the note returns to the section', async ({ page }) => {
  await page.goto('/?note=alpha');

  await note(page).getByRole('link', { name: /^Back/ }).click();

  await expect(note(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/note=/);
});

/** Tabs forward until the focused element's text is `text`, at most `limit` times. */
async function tabTo(page: Page, text: string, limit = 40): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    if ((await page.evaluate(() => document.activeElement?.textContent?.trim())) === text) return;
  }
  throw new Error(`the keyboard never reached "${text}"`);
}

test('every control of the opened note is reachable by keyboard, with focus visible', async ({ page }) => {
  await page.goto('/?note=Reading');
  await expect(note(page).getByRole('heading', { name: FAR_HEADING })).toBeAttached();

  await expectKeyboardReachesEverything(page);
});

test('from the keyboard, a wikilink opens its note and a heading link scrolls to its heading', async ({ page }) => {
  await page.goto('/?note=Reading');
  const heading = note(page).getByRole('heading', { name: FAR_HEADING, exact: true });
  await expect(heading).toBeAttached();

  await tabTo(page, FAR_HEADING);
  await page.keyboard.press('Enter');
  await expect(heading).toBeInViewport();
  await expect(heading).toBeFocused();

  await page.goto('/?note=Reading');
  await expect(heading).toBeAttached();
  await tabTo(page, 'the alpha tool');
  await page.keyboard.press('Enter');
  await expect(frontmatter(page, 'id')).toHaveText('alpha');
});

for (const id of ['Reading', 'Broken']) {
  test(`Siteimprove Alfa passes with the note ${id} open`, async ({ page }) => {
    await page.goto(`/?note=${id}`);
    await expect(note(page).getByRole('link', { name: 'Open in Obsidian' })).toBeVisible();

    expect(await alfaFailures(page)).toEqual([]);
  });
}
