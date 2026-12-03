// What the browser checks add to the generated fixture vault, and the settings
// the fixture server runs with: a free note with wikilinks to a tool, to a
// heading of its own and to a note that does not exist, and a free note that
// fails its schema. The settings are not the defaults, so the checks show the
// environment variables are read when the page is served.

/** A heading far enough down the note that it starts out of sight. */
export const FAR_HEADING = 'Far below';

const FILLER = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of the reading list, there to push the heading out of sight.`).join('\n\n');

export const FIXTURE_NOTES: Record<string, string> = {
  'notes/Reading.md': [
    '---',
    'type: note',
    'title: Reading list',
    '---',
    '# Reading list',
    '',
    `Start with [[alpha|the alpha tool]], then go to [[#${FAR_HEADING}]] or to [[Nowhere]].`,
    '',
    FILLER,
    '',
    `## ${FAR_HEADING}`,
    '',
    'The end of the reading list.',
    '',
  ].join('\n'),
  'notes/Broken.md': ['---', 'type: note', 'title: Broken', 'colour: red', '---', '# Broken', ''].join('\n'),
};

/** The problems lint reports for notes/Broken.md, as lint prints them. */
export const BROKEN_LINT_LINES = ['notes/Broken.md: an unknown frontmatter key: colour'];

export const FIXTURE_SETTINGS = {
  AGENTIC_OS_OBSIDIAN_VAULT: 'Fixture Vault',
  AGENTIC_OS_FRAMEWORK_MAP_URL: 'https://example.org/framework-map.html',
};
