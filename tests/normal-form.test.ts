// Normal form, as a partner sees it: lint reports a note that is not in it, and
// `normalise` puts a note into it by splice, without anyone typing.
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { readMeaning } from '@/engine/translate';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { readNote, writeNote } from './fixture-vault';

afterEach(removeTempDirs);

function run(env: Record<string, string>, ...argv: string[]) {
  return runCli(argv, env);
}

/** The report's lines under the findings heading. */
function findings(stdout: string): string[] {
  const lines = stdout.split('\n');
  const start = lines.indexOf('Findings:');
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !line.startsWith('  '));
  return rest.slice(0, end === -1 ? rest.length : end).map((line) => line.trim());
}

/** The generator's keys of the fixture's alpha note, in normal form. */
const ALPHA_GENERATED = `type: tool
id: alpha
name: Alpha
aliases:
  - Alpha
kind: Library
tier: T0
cluster: 0A
needs: []
used_by:
  - A
decision_class: Core v1`;

/** The body the generator writes for alpha. */
const ALPHA_BODY = `
<!-- generated:start -->

# Alpha

Does alpha things

Tier: [[T0|Lower]]

Cluster: [[0A|Models]]

<!-- generated:end -->
`;

/** An implemented alpha as a partner might leave it after editing in Obsidian. */
const ALPHA_EDITED = `---
${ALPHA_GENERATED}
# set by hand
moved_on: "2026-12-02"
status: implemented
evidence: "path:/usr/lib/alpha"
invoke: [alpha, "--version"] # the call
usable_by: ada
usable_on: '2026-12-01'
moved_by: ada
moved_from: catalogued
---
${ALPHA_BODY}`;

/** The same note in normal form: only the out-of-place key moved and the two styles changed. */
const ALPHA_NORMAL = `---
${ALPHA_GENERATED}
# set by hand
status: implemented
evidence: "path:/usr/lib/alpha"
invoke:
  - alpha
  - "--version" # the call
usable_by: ada
usable_on: 2026-12-01
moved_by: ada
moved_on: 2026-12-02
moved_from: catalogued
---
${ALPHA_BODY}`;

/** The move log line that ALPHA_EDITED's last-move keys agree with, so lint reports no move error. */
function logAlphaMove(vaultDir: string): void {
  writeNote(vaultDir, 'log.md', '# Move log\n\n- 2026-12-02 · [[alpha|Alpha]] · catalogued → implemented · ada · `path:/usr/lib/alpha`\n');
}

describe('lint and normal form', () => {
  test('a vault the generator has just written is in normal form', () => {
    const { env } = makeGitVault();

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(findings(result.stdout)).toEqual([]);
  });

  test('reports a note whose keys are out of order, whose list is not in block style or whose date is quoted, as a finding', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', ALPHA_EDITED);
    logAlphaMove(vaultDir);

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(findings(result.stdout)).toEqual([
      'tools/alpha.md: not in normal form (moved_on is out of normal-form order; invoke is not a list in block style with two-space indentation; ' +
        'usable_on is not a date written plain as YYYY-MM-DD; moved_on is not a date written plain as YYYY-MM-DD); `normalise alpha` puts it right',
    ]);
  });

  test('reports a generator key out of order, and a free note whose keys are out of order', () => {
    const { vaultDir, env } = makeGitVault();
    const alpha = readNote(vaultDir, 'tools/alpha.md');
    writeNote(vaultDir, 'tools/alpha.md', alpha.replace('type: tool\nid: alpha\n', 'id: alpha\ntype: tool\n'));
    writeNote(vaultDir, 'notes/idea.md', '---\ntitle: An idea\ntype: note\n---\n\nText.\n');

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(findings(result.stdout)).toEqual([
      'notes/idea.md: not in normal form (type is out of normal-form order); `normalise idea` puts it right',
      'tools/alpha.md: not in normal form (type is out of normal-form order); `normalise alpha` puts it right',
    ]);
  });

  test('does not report a note that fails its schema as out of normal form', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'notes/idea.md', '---\ntitle: [An idea]\ntype: note\n---\n\nText.\n');

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(findings(result.stdout)).toEqual([]);
  });
});

describe('normalise <id>', () => {
  test('puts one note into normal form by splice, and a second run changes no byte', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', ALPHA_EDITED);
    logAlphaMove(vaultDir);
    writeNote(vaultDir, 'notes/idea.md', '---\ntitle: An idea\ntype: note\n---\n\nText.\n');
    const before = readTree(vaultDir);

    const first = run(env, 'normalise', 'alpha');

    expect(first.stderr).toBe('');
    expect(first.exitCode).toBe(0);
    expect(first.stdout).toContain('Put tools/alpha.md into normal form');
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(ALPHA_NORMAL);
    // Only that note changed.
    expect(readTree(vaultDir)).toEqual({ ...before, 'tools/alpha.md': ALPHA_NORMAL });

    const second = run(env, 'normalise', 'alpha');

    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain('tools/alpha.md is already in normal form. Nothing was written.');
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(ALPHA_NORMAL);
  });

  test('leaves the note\'s meaning unchanged, and lint no longer reports it', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', ALPHA_EDITED);
    logAlphaMove(vaultDir);
    writeNote(vaultDir, 'notes/idea.md', '---\r\ntitle: An idea # mine\r\ntype: note\r\n---\r\n\r\nText.\r\n');

    expect(run(env, 'normalise', 'alpha').exitCode).toBe(0);
    expect(run(env, 'normalise', 'IDEA').exitCode).toBe(0);

    expect(readMeaning(readNote(vaultDir, 'tools/alpha.md'))).toEqual(readMeaning(ALPHA_EDITED));
    expect(readNote(vaultDir, 'notes/idea.md')).toBe('---\r\ntype: note\r\ntitle: An idea # mine\r\n---\r\n\r\nText.\r\n');
    const lint = run(env, 'lint');
    expect(lint.exitCode).toBe(0);
    expect(findings(lint.stdout)).toEqual([]);
  });

  test('puts a need note whose list Obsidian left in flow style back in block style, which is also what generate writes', () => {
    const { vaultDir, env } = makeGitVault();
    const generated = readNote(vaultDir, 'needs/N01.md');
    expect(generated).toContain('phase:\n  - P1\n  - P2\n');
    writeNote(vaultDir, 'needs/N01.md', generated.replace('phase:\n  - P1\n  - P2\n', 'phase: [P1, P2]\n'));

    const result = run(env, 'normalise', 'n01');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('phase is not a list in block style with two-space indentation');
    expect(readNote(vaultDir, 'needs/N01.md')).toBe(generated);
  });

  test('refuses a note that fails its schema, and one that is not there, and writes nothing', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'notes/idea.md', '---\ntitle: [An idea]\ntype: note\n---\n\nText.\n');
    const before = readTree(vaultDir);

    const failing = run(env, 'normalise', 'idea');
    const missing = run(env, 'normalise', 'nothing-here');

    expect(failing.exitCode).toBe(1);
    expect(failing.stderr).toContain('normalise refused: notes/idea.md cannot be put into normal form: fails its schema');
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr).toContain('normalise refused: the vault has no note nothing-here.');
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('refuses a tool note whose status lacks the keys it requires, as lint reports it', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('status: catalogued', 'status: retired'));
    const before = readTree(vaultDir);

    const result = run(env, 'normalise', 'alpha');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(
      'normalise refused: tools/alpha.md cannot be put into normal form: fails its schema: status retired requires moved_by, moved_on, moved_from, retired_reason.',
    );
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('refuses an id two notes share, and says "apart from case" only when their ids differ in case', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'notes/alpha.md', '---\ntitle: Alpha\ntype: note\n---\n');
    writeNote(vaultDir, 'notes/Idea.md', '---\ntitle: Idea\ntype: note\n---\n');
    writeNote(vaultDir, 'notes/idea.md', '---\ntitle: idea\ntype: note\n---\n');
    const before = readTree(vaultDir);

    const same = run(env, 'normalise', 'alpha');
    const cased = run(env, 'normalise', 'idea');

    expect(same.exitCode).toBe(1);
    expect(same.stderr).toContain('normalise refused: more than one note is named alpha: ');
    expect(same.stderr).not.toContain('apart from case');
    expect(cased.exitCode).toBe(1);
    expect(cased.stderr).toContain('more than one note is named idea, apart from case: ');
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('called wrongly exits with 2', () => {
    const { env } = makeGitVault();

    const result = run(env, 'normalise', 'alpha', 'beta');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: normalise [<id>]');
  });
});

describe('normalise with no id', () => {
  test('lists the notes that are not in normal form and writes nothing', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', ALPHA_EDITED);
    logAlphaMove(vaultDir);
    writeNote(vaultDir, 'notes/idea.md', '---\ntitle: An idea\ntype: note\n---\n\nText.\n');
    const before = readTree(vaultDir);

    const result = run(env, 'normalise');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(
      '2 notes are not in normal form:\n' +
        '  notes/idea.md: type is out of normal-form order\n' +
        '  tools/alpha.md: moved_on is out of normal-form order; invoke is not a list in block style with two-space indentation; ' +
        'usable_on is not a date written plain as YYYY-MM-DD; moved_on is not a date written plain as YYYY-MM-DD\n' +
        'Run `normalise <id>` to put one into normal form. Nothing was written.\n',
    );
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('says so when every note is in normal form', () => {
    const { env } = makeGitVault();

    const result = run(env, 'normalise');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('Every note is in normal form. Nothing was written.\n');
  });
});
