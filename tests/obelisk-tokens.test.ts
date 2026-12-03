// The copy of the Obelisk tokens in design/obelisk-tokens.json against the
// front matter of the roadmap repo's DESIGN.md, their source: the comparison,
// and the sync-tokens and check-tokens commands that take and check the copy.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { DESIGN_MD_ENV, tokenDifferences } from '@/engine/commands/tokens';
import { OBELISK_TOKENS } from '@/design/obelisk-tokens';
import { commitAll, git, makeTempDir, removeTempDirs } from './fixture-roadmap';

afterEach(removeTempDirs);

const DESIGN_MD = [
  '---',
  'name: A map',
  'colors:',
  '  accent: "#4DF0B4"',
  '  stage: "#0D0D0E"',
  'rounded:',
  '  none: "0px"',
  '---',
  '',
  '# Design System',
  '',
  'Prose the check ignores.',
  '',
].join('\n');

const COPY = { name: 'A map', colors: { accent: '#4DF0B4', stage: '#0D0D0E' }, rounded: { none: '0px' } };

describe('tokenDifferences', () => {
  test('finds none when the copy holds the front matter, whatever the prose says', () => {
    expect(tokenDifferences(DESIGN_MD, COPY)).toEqual([]);
  });

  test('reads front matter whose --- lines end in spaces', () => {
    expect(tokenDifferences(DESIGN_MD.replaceAll(/^---$/gm, '---  '), COPY)).toEqual([]);
  });

  test('names a token whose value differs', () => {
    const changed = DESIGN_MD.replace('#4DF0B4', '#00FFAB');
    expect(tokenDifferences(changed, COPY)).toEqual(['colors.accent is "#00FFAB" in DESIGN.md and "#4DF0B4" in the copy']);
  });

  test('names a token DESIGN.md has and the copy lacks, and one the copy has and DESIGN.md lacks', () => {
    const added = DESIGN_MD.replace('  stage: "#0D0D0E"', '  stage: "#0D0D0E"\n  count: "#F5C842"');
    expect(tokenDifferences(added, COPY)).toEqual(['colors.count is "#F5C842" in DESIGN.md and missing from the copy']);
    const removed = DESIGN_MD.replace('  stage: "#0D0D0E"\n', '');
    expect(tokenDifferences(removed, COPY)).toEqual(['colors.stage is missing from DESIGN.md and "#0D0D0E" in the copy']);
  });

  test('says so when DESIGN.md has no front matter', () => {
    expect(tokenDifferences('# Design System\n', COPY)).toEqual(['DESIGN.md has no front matter to hold the tokens: it does not start with frontmatter']);
  });
});

/** A roadmap checkout with DESIGN.md committed, and a token copy path in another folder. */
function roadmapWithDesign(text = DESIGN_MD) {
  const checkout = makeTempDir('roadmap');
  git(checkout, 'init', '-q', '-b', 'main');
  const designMd = path.join(checkout, 'DESIGN.md');
  fs.writeFileSync(designMd, text);
  const commit = commitAll(checkout, 'Add DESIGN.md').trim();
  const tokensFile = path.join(makeTempDir('repo'), 'design', 'obelisk-tokens.json');
  return { checkout, designMd, commit, tokensFile, env: { AGENTIC_OS_TOKENS_FILE: tokensFile } };
}

describe('sync-tokens', () => {
  test('takes the front matter of DESIGN.md and the commit that last changed it', () => {
    const { designMd, commit, tokensFile, env } = roadmapWithDesign();

    const result = runCli(['sync-tokens', '--from', designMd], env);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(`Obelisk tokens taken from DESIGN.md at roadmap commit ${commit}.`);
    expect(JSON.parse(fs.readFileSync(tokensFile, 'utf8'))).toEqual({
      source: { file: 'DESIGN.md', part: 'front matter', roadmapCommit: commit },
      tokens: COPY,
    });
  });

  test('changes nothing when the copy is already the front matter', () => {
    const { designMd, tokensFile, env } = roadmapWithDesign();
    runCli(['sync-tokens', '--from', designMd], env);
    const before = fs.readFileSync(tokensFile, 'utf8');

    const again = runCli(['sync-tokens', '--from', designMd], env);

    expect(again.exitCode).toBe(0);
    expect(again.stdout).toContain('Nothing changed.');
    expect(fs.readFileSync(tokensFile, 'utf8')).toBe(before);
  });

  test('refuses a DESIGN.md with uncommitted changes, and writes nothing', () => {
    const { designMd, tokensFile, env } = roadmapWithDesign();
    fs.writeFileSync(designMd, DESIGN_MD.replace('#4DF0B4', '#00FFAB'));

    const result = runCli(['sync-tokens', '--from', designMd], env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('has uncommitted changes');
    expect(fs.existsSync(tokensFile)).toBe(false);
  });

  test('refuses a file outside a git checkout, and one with no front matter', () => {
    const loose = path.join(makeTempDir('loose'), 'DESIGN.md');
    fs.writeFileSync(loose, DESIGN_MD);
    const { tokensFile, env } = roadmapWithDesign();
    expect(runCli(['sync-tokens', '--from', loose], env).stderr).toContain('is not in a git checkout');

    const bare = roadmapWithDesign('# Design System\n');
    const result = runCli(['sync-tokens', '--from', bare.designMd], bare.env);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('has no front matter');
    expect(fs.existsSync(tokensFile)).toBe(false);
    expect(fs.existsSync(bare.tokensFile)).toBe(false);
  });

  test('says how it is called when --from is missing', () => {
    const result = runCli(['sync-tokens'], {});
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: sync-tokens --from <DESIGN.md>');
  });
});

describe('check-tokens', () => {
  test('passes when the copy matches, and names each difference when it does not', () => {
    const { checkout, designMd, env } = roadmapWithDesign();
    runCli(['sync-tokens', '--from', designMd], env);

    const same = runCli(['check-tokens', '--design', designMd], env);
    expect(same.exitCode).toBe(0);
    expect(same.stdout).toContain('matches the front matter of');

    fs.writeFileSync(designMd, DESIGN_MD.replace('#4DF0B4', '#00FFAB'));
    commitAll(checkout, 'Change the accent');
    const differs = runCli(['check-tokens', '--design', designMd], env);
    expect(differs.exitCode).toBe(1);
    expect(differs.stdout).toContain('colors.accent is "#00FFAB" in DESIGN.md and "#4DF0B4" in the copy');
    expect(differs.stdout).toContain(`Take a new copy with sync-tokens --from ${designMd}.`);
  });

  test('refuses a DESIGN.md that is not there', () => {
    const result = runCli(['check-tokens', '--design', path.join(makeTempDir('none'), 'DESIGN.md')], {});
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('there is no file at');
  });
});

// The roadmap repo is a sibling checkout, not part of this repo, and CI checks
// out this repo alone. So the committed copy is compared with the real
// DESIGN.md only when AGENTIC_OS_DESIGN_MD names it. Without it this test is
// skipped, and its title says why. `npm run check-tokens` checks the same.
const designMd = process.env[DESIGN_MD_ENV];
describe('the committed copy', () => {
  test.skipIf(!designMd)(
    designMd ? `matches ${designMd}` : `against the roadmap repo's DESIGN.md: skipped, ${DESIGN_MD_ENV} is not set (or run npm run check-tokens)`,
    () => {
      const file = path.resolve(designMd as string);
      expect(fs.existsSync(file), `${file} does not exist`).toBe(true);
      expect(tokenDifferences(fs.readFileSync(file, 'utf8'), OBELISK_TOKENS.tokens)).toEqual([]);
    },
  );
});
