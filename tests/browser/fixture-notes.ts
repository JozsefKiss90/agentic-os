// What the browser checks add to the generated fixture vault, and the settings
// the fixture server runs with: a free note with wikilinks to a tool (once as
// its id is written, once in capitals), to a heading of its own, to a heading
// of another note and to a note that does not exist; that other note; a free
// note that fails its schema; and a hand-written part below a tool note's
// generated block. The settings are not the defaults, so the checks show the
// environment variables are read when the page is served.
import { runCli } from '@/engine/cli';
import { makeRepo, readNote, writeNote } from '../fixture-vault';

/** A heading far enough down the note that it starts out of sight. */
export const FAR_HEADING = 'Far below';

/** A heading far down another note, the guide. */
export const GUIDE_HEADING = 'Deep end';

/** The heading of the hand-written part added below delta's generated block. */
export const HAND_WRITTEN_HEADING = 'Partner notes';

const FILLER = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of the reading list, there to push the heading out of sight.`).join('\n\n');

export const FIXTURE_NOTES: Record<string, string> = {
  'notes/Reading.md': [
    '---',
    'type: note',
    'title: Reading list',
    '---',
    '# Reading list',
    '',
    `Start with [[alpha|the alpha tool]] or [[ALPHA|the shouted alpha]], then go to [[#${FAR_HEADING}]], to [[Guide#${GUIDE_HEADING}]] or to [[Nowhere]].`,
    '',
    FILLER,
    '',
    `## ${FAR_HEADING}`,
    '',
    'The end of the reading list.',
    '',
  ].join('\n'),
  'notes/Guide.md': ['---', 'type: note', 'title: Guide', '---', '# Guide', '', FILLER, '', `## ${GUIDE_HEADING}`, '', 'The end of the guide.', ''].join('\n'),
  'notes/Broken.md': ['---', 'type: note', 'title: Broken', 'colour: red', '---', '# Broken', ''].join('\n'),
};

/** Adds the fixture notes to a generated vault, and a hand-written part below delta's generated block. */
export function addFixtureNotes(vaultDir: string): void {
  for (const [relative, text] of Object.entries(FIXTURE_NOTES)) writeNote(vaultDir, relative, text);
  writeNote(vaultDir, 'tools/delta.md', `${readNote(vaultDir, 'tools/delta.md')}\n## ${HAND_WRITTEN_HEADING}\n\nWritten by a partner, below the block.\n`);
}

/**
 * The lines lint itself prints for a fixture note, without their indent: lint
 * is run over a vault generated from a one-tool snapshot with the fixture
 * notes added, so a change to lint's wording shows here.
 */
export function lintLinesFor(path: string): string[] {
  const { env, vaultDir } = makeRepo();
  const generated = runCli(['generate'], { ...process.env, ...env });
  if (generated.exitCode !== 0) throw new Error(generated.stderr);
  for (const [relative, text] of Object.entries(FIXTURE_NOTES)) writeNote(vaultDir, relative, text);
  const linted = runCli(['lint'], { ...process.env, ...env });
  return linted.stdout
    .split('\n')
    .filter((line) => line.startsWith(`  ${path}: `))
    .map((line) => line.trim());
}

export const FIXTURE_SETTINGS = {
  AGENTIC_OS_OBSIDIAN_VAULT: 'Fixture Vault',
  AGENTIC_OS_FRAMEWORK_MAP_URL: 'https://example.org/framework-map.html',
  // Fewer than the fixture's three clusters, so the Matrix section's inline grid leaves one out.
  AGENTIC_OS_MATRIX_INLINE_CLUSTERS: '2',
};
