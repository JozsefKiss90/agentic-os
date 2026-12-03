// The opened note (the Jarvis spec, "Moving from a star"): the note from the
// Markdown Engine's note route in the centre, its wikilinks followed inside
// Jarvis, a heading link scrolling to its heading, a note that fails its schema
// reported as lint words it, an unknown note reported not found, and the link
// to the note in Obsidian; the click path from a star to its note and back,
// the note kept in the address, and the framework map's link for each
// focusable kind. Against the fixture vault and the fixture settings
// (tests/browser/fixture-notes.ts).
import { expect, test, type Page } from '@playwright/test';
import { removeTempDirs } from '../fixture-roadmap';
import { FAR_HEADING, FIXTURE_SETTINGS, GUIDE_HEADING, HAND_WRITTEN_HEADING, lintLinesFor } from './fixture-notes';
import { auditWithAlfa, expectKeyboardReachesEverything, field, focusPanel, galaxy, node } from './jarvis';

function centre(page: Page) {
  return page.getByRole('region', { name: 'Centre', exact: true });
}

/** The centre's message that a note was not found. */
function notFoundMessage(page: Page) {
  return centre(page).getByRole('status').filter({ hasText: 'not found' });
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
  const lines = lintLinesFor('notes/Broken.md');
  removeTempDirs();
  expect(lines.length).toBeGreaterThan(0);
  await expect(alert.getByRole('listitem')).toHaveText(lines);
  await expect(note(page).locator('dl')).toHaveCount(0);
  await expect(note(page).getByRole('heading', { name: 'Broken', exact: true })).toHaveCount(0);
});

test('an unknown note id is dropped from the address with a "not found" message', async ({ page }) => {
  await page.goto('/?note=Nope');

  await expect(notFoundMessage(page)).toContainText('Nope');
  await expect(note(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/note=/);
});

test('a wikilink to a note the vault lacks says so and keeps the note being read', async ({ page }) => {
  await page.goto('/?note=Reading&focus=Reading');
  await expect(frontmatter(page, 'title')).toHaveText('Reading list');

  await note(page).getByRole('link', { name: 'Nowhere', exact: true }).click();

  await expect(notFoundMessage(page)).toContainText('Nowhere');
  await expect(frontmatter(page, 'title')).toHaveText('Reading list');
  await expect(page).toHaveURL(/[?&]note=Reading(&|$)/);
  await expect(page).toHaveURL(/[?&]focus=Reading(&|$)/);
});

test('a wikilink written in other capitals opens and focuses the note by its own id', async ({ page }) => {
  await page.goto('/?note=Reading');

  await note(page).getByRole('link', { name: 'the shouted alpha' }).click();

  await expect(frontmatter(page, 'id')).toHaveText('alpha');
  await expect(page).toHaveURL(/[?&]note=alpha(&|$)/);
  await expect(page).toHaveURL(/[?&]focus=alpha(&|$)/);
  await expect(field(page, 'Id')).toHaveText('alpha');
});

test('a link to a heading of another note opens that note at the heading, and its address keeps the heading', async ({ page }) => {
  await page.goto('/?note=Reading');
  const link = note(page).getByRole('link', { name: new RegExp(GUIDE_HEADING) });
  await expect(link).toHaveAttribute('href', new RegExp(`note=Guide.*#${encodeURIComponent(GUIDE_HEADING)}$`));

  await link.click();

  const heading = note(page).getByRole('heading', { name: GUIDE_HEADING, exact: true });
  await expect(heading).toBeInViewport();
  await expect(page).toHaveURL(new RegExp(`#${encodeURIComponent(GUIDE_HEADING)}$`));

  // A reload keeps the heading.
  await page.reload();
  await expect(heading).toBeInViewport();
});

test('the hand-written part of a note is drawn after its generated block', async ({ page }) => {
  await page.goto('/?note=delta');
  const generated = note(page).getByRole('heading', { name: 'Delta', exact: true });
  const handWritten = note(page).getByRole('heading', { name: HAND_WRITTEN_HEADING, exact: true });
  await expect(handWritten).toBeAttached();

  const after = await generated.evaluate(
    (first, second) => Boolean(first.compareDocumentPosition(second as Node) & Node.DOCUMENT_POSITION_FOLLOWING),
    await handWritten.elementHandle(),
  );
  expect(after).toBe(true);
  await expect(note(page).getByText('Written by a partner, below the block.')).toBeVisible();
});

test('the back link above the note returns to the section', async ({ page }) => {
  await page.goto('/?note=alpha');

  await note(page).getByRole('link', { name: 'Back to Network' }).click();

  await expect(note(page)).toHaveCount(0);
  await expect(galaxy(page)).toBeVisible();
  await expect(page).not.toHaveURL(/note=/);
});

/** Tabs (forward by default) until the focused element's text is `text`, at most `limit` times. */
async function tabTo(page: Page, text: string, limit = 40, key: 'Tab' | 'Shift+Tab' = 'Tab'): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press(key);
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

test('a wikilink stays a link the keyboard can reach when the page reads its routes again', async ({ page }) => {
  await page.goto('/?note=Reading');
  const link = note(page).getByRole('link', { name: 'the alpha tool', exact: true });
  await expect(link).toHaveAttribute('href', /note=alpha/);
  // The window regaining focus makes the page read its routes again, and so draw itself again.
  const reread = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/graph');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await reread;
  await expect(page.getByText(/^Reading the /)).toHaveCount(0);
  await expect(link).toHaveAttribute('href', /note=alpha/);
  await tabTo(page, 'the alpha tool');
});

for (const id of ['Reading', 'Broken']) {
  test(`Siteimprove Alfa passes with the note ${id} open`, async ({ page }) => {
    await page.goto(`/?note=${id}`);
    await expect(note(page).getByRole('link', { name: 'Open in Obsidian' })).toBeVisible();

    expect(await auditWithAlfa(page)).toEqual([]);
  });
}

const MAP = FIXTURE_SETTINGS.AGENTIC_OS_FRAMEWORK_MAP_URL;

function mapLink(page: Page) {
  return focusPanel(page).getByRole('link', { name: 'Show in framework map' });
}

test('the click path: a star, the focus panel, "Open note", a wikilink, then back to the section', async ({ page }) => {
  await page.goto('/');
  await node(page, 'alpha').click();
  await expect(field(page, 'Name')).toHaveText('Alpha');

  await focusPanel(page).getByRole('button', { name: 'Open note' }).click();
  await expect(frontmatter(page, 'id')).toHaveText('alpha');
  await expect(galaxy(page)).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]note=alpha(&|$)/);

  // The wikilink opens its note in the same place and focuses it.
  await note(page).getByRole('link', { name: 'Models', exact: true }).click();
  await expect(frontmatter(page, 'id')).toHaveText('0A');
  await expect(field(page, 'Id')).toHaveText('0A');

  await note(page).getByRole('link', { name: 'Back to Network' }).click();
  await expect(note(page)).toHaveCount(0);
  await expect(galaxy(page)).toBeVisible();
  await expect(field(page, 'Id')).toHaveText('0A');
});

test('the browser\'s back button returns from the note to the section it was opened from', async ({ page }) => {
  await page.goto('/?section=matrix&focus=alpha');
  await focusPanel(page).getByRole('button', { name: 'Open note' }).click();
  await expect(frontmatter(page, 'id')).toHaveText('alpha');
  await expect(note(page).getByRole('link', { name: 'Back to Matrix' })).toBeVisible();

  await page.goBack();

  await expect(note(page)).toHaveCount(0);
  await expect(page).toHaveURL(/section=matrix/);
  await expect(page.getByRole('tab', { name: 'Matrix' })).toHaveAttribute('aria-selected', 'true');
});

test('the opened note survives a reload', async ({ page }) => {
  await page.goto('/?focus=alpha');
  await focusPanel(page).getByRole('button', { name: 'Open note' }).click();
  await expect(frontmatter(page, 'id')).toHaveText('alpha');

  await page.reload();

  await expect(frontmatter(page, 'id')).toHaveText('alpha');
  await expect(field(page, 'Id')).toHaveText('alpha');
});

test('a section tab closes the note and shows that section', async ({ page }) => {
  await page.goto('/?note=alpha');
  await expect(frontmatter(page, 'id')).toHaveText('alpha');

  await page.getByRole('tab', { name: 'Network' }).click();

  await expect(note(page)).toHaveCount(0);
  await expect(galaxy(page)).toBeVisible();
});

test('"Show in framework map" opens the published map in a new tab with the fragment for each focusable kind', async ({ page }) => {
  const expected: Record<string, string> = {
    T0: '#tier=T0',
    '0A': '#cluster=0A',
    alpha: '#cluster=0A&select=tool:alpha',
    N01: '#select=N01&lens=need&need=N01',
  };
  for (const [id, fragment] of Object.entries(expected)) {
    await page.goto(`/?focus=${id}`);
    await expect(field(page, 'Id')).toHaveText(id);
    await expect(mapLink(page)).toHaveAttribute('href', `${MAP}${fragment}`);
    await expect(mapLink(page)).toHaveAttribute('target', '_blank');
  }
});

test('a free note has "Open note" but no framework-map link', async ({ page }) => {
  await page.goto('/?focus=Idea');
  await expect(field(page, 'Id')).toHaveText('Idea');
  await expect(focusPanel(page).getByRole('button', { name: 'Open note' })).toBeVisible();
  await expect(mapLink(page)).toHaveCount(0);
});

test('from the keyboard: a star, "Open note", a wikilink, and the back link', async ({ page }) => {
  await page.goto('/');
  await node(page, 'alpha').focus();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Name')).toHaveText('Alpha');

  await tabTo(page, 'Open note');
  await page.keyboard.press('Enter');
  await expect(frontmatter(page, 'id')).toHaveText('alpha');

  await tabTo(page, 'Models');
  await page.keyboard.press('Enter');
  await expect(frontmatter(page, 'id')).toHaveText('0A');

  await tabTo(page, 'Back to Network', 10, 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(galaxy(page)).toBeVisible();

  // The keyboard is not dropped to the top of the page: it is back on "Open note".
  await expect(focusPanel(page).getByRole('button', { name: 'Open note' })).toBeFocused();
});

test('after the browser\'s back button closes the note, the keyboard is in the centre or on "Open note", not lost', async ({ page }) => {
  await page.goto('/?focus=alpha');
  await focusPanel(page).getByRole('button', { name: 'Open note' }).click();
  await expect(frontmatter(page, 'id')).toHaveText('alpha');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  await page.goBack();

  await expect(note(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement !== document.body && document.activeElement !== null)).toBe(true);
});

test('Siteimprove Alfa passes with a node focused and its actions shown', async ({ page }) => {
  await page.goto('/?focus=alpha');
  await expect(mapLink(page)).toBeVisible();
  expect(await auditWithAlfa(page)).toEqual([]);
});
