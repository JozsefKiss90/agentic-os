import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { git, readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { readNote, row } from './fixture-vault';

afterEach(removeTempDirs);

function run(env: Record<string, string>, ...argv: string[]) {
  return runCli(argv, env);
}

/** Every file in the fixture repo but git's own, for "nothing was written" checks. */
function repoFiles(repo: string): Record<string, string> {
  return Object.fromEntries(Object.entries(readTree(repo)).filter(([file]) => !file.startsWith('.git/')));
}

const PROMOTE_ALPHA = ['promote', 'alpha', '--evidence', 'path:/usr/lib/alpha', '--attest', '--', 'alpha', '--version'];

const BETA = row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things' });

/** A fixture repo with alpha promoted, and its note and log as the promote left them. */
function promotedAlpha(rows = [row(), BETA]) {
  const fixture = makeGitVault({ rows });
  const promoted = run(fixture.env, ...PROMOTE_ALPHA);
  if (promoted.exitCode !== 0) throw new Error(promoted.stderr);
  return { ...fixture, note: readNote(fixture.vaultDir, 'tools/alpha.md'), log: readNote(fixture.vaultDir, 'log.md') };
}

const PROMOTED_KEYS = [
  'status: implemented',
  'evidence: "path:/usr/lib/alpha"',
  'invoke:',
  '  - alpha',
  '  - "--version"',
  'usable_by: ada',
  'usable_on: 2026-12-02',
  'moved_by: ada',
  'moved_on: 2026-12-02',
  'moved_from: catalogued',
  '',
].join('\n');

describe('retire', () => {
  test('moves an implemented tool to retired: the keys by splice and one move log line', () => {
    const { vaultDir, env, note, log } = promotedAlpha();

    const result = run(env, 'retire', 'alpha', '--reason', 'Superseded: we use beta now');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(
      note.replace(
        PROMOTED_KEYS,
        PROMOTED_KEYS.replace('status: implemented', 'status: retired').replace(
          'moved_from: catalogued\n',
          'moved_from: implemented\nretired_reason: "Superseded: we use beta now"\n',
        ),
      ),
    );
    expect(readNote(vaultDir, 'log.md')).toBe(
      `${log}- 2026-12-02 · [[alpha|Alpha]] · implemented → retired · ada · \`Superseded: we use beta now\`\n`,
    );
  });

  test('records the replacing tool in the note and in the move log line', () => {
    const { vaultDir, env, log } = promotedAlpha();

    const result = run(env, 'retire', 'alpha', '--reason', 'Replaced', '--replaced-by', 'BETA');

    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('moved_from: implemented\nretired_reason: Replaced\nreplaced_by: beta\n---\n');
    expect(readNote(vaultDir, 'log.md')).toBe(
      `${log}- 2026-12-02 · [[alpha|Alpha]] · implemented → retired · ada · \`Replaced\` · replaced by [[beta|Beta]]\n`,
    );
  });

  test('does not commit', () => {
    const { repo, env, head } = promotedAlpha();

    expect(run(env, 'retire', 'alpha', '--reason', 'Gone').exitCode).toBe(0);

    expect(git(repo, 'rev-parse', 'HEAD')).toBe(head);
  });

  test('the retired note passes lint, its last-move keys agreeing with the log', () => {
    const { env } = promotedAlpha();
    expect(run(env, 'retire', 'alpha', '--reason', 'Gone', '--replaced-by', 'beta').exitCode).toBe(0);

    const result = run(env, 'lint');

    // 0 findings too: the note retire writes is in normal form (ticket 20).
    expect(result.stdout).toContain('0 errors, 0 findings');
    expect(result.exitCode).toBe(0);
  });
});

describe('retire refuses, and writes nothing', () => {
  test.each([
    ['no reason', [], 'retired_reason is missing'],
    ['a blank reason', ['--reason', '   '], 'retired_reason is missing'],
    ['a reason on two lines', ['--reason', 'one\ntwo'], 'retired_reason: must be on one line'],
    ['a replacing tool that does not exist', ['--reason', 'Gone', '--replaced-by', 'zeta'], 'replaced_by: there is no tool zeta'],
    ['the tool itself as its replacement', ['--reason', 'Gone', '--replaced-by', 'ALPHA'], 'replaced_by: alpha cannot replace itself'],
  ])('%s', (_, args, message) => {
    const { repo, env } = promotedAlpha();
    const before = repoFiles(repo);

    const result = run(env, 'retire', 'alpha', ...args);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain('Nothing was written.');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('the problems are listed one to a line, under the tool they stop', () => {
    const { env } = promotedAlpha();

    const result = run(env, 'retire', 'alpha', '--replaced-by', 'zeta');

    expect(result.stderr).toBe(
      'retire refused: alpha cannot be retired with what was given:\n' +
        '  - retired_reason is missing: give --reason and why the tool is retired\n' +
        '  - replaced_by: there is no tool zeta in the vault\n' +
        'Nothing was written.\n',
    );
  });

  test('a catalogued tool, which only promote moves', () => {
    const { repo, env } = makeGitVault({ rows: [row(), BETA] });
    const before = repoFiles(repo);

    const result = run(env, 'retire', 'alpha', '--reason', 'Gone');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('retire moves an implemented tool to retired, and alpha is catalogued');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a tool that is already retired', () => {
    const { repo, env } = promotedAlpha();
    expect(run(env, 'retire', 'alpha', '--reason', 'Gone').exitCode).toBe(0);
    const before = repoFiles(repo);

    const result = run(env, 'retire', 'alpha', '--reason', 'Gone again');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('alpha is retired');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('an identity not on the partner list', () => {
    const { repo, env } = promotedAlpha();
    git(repo, 'config', 'user.email', 'mallory@example.invalid');
    const before = repoFiles(repo);

    const result = run(env, 'retire', 'alpha', '--reason', 'Gone');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('mallory@example.invalid is not on the partner list');
    expect(repoFiles(repo)).toEqual(before);
  });

  test.each([
    [['retire'], 'it needs the id of the tool to retire'],
    [['retire', 'alpha', '--reason'], '--reason needs a value'],
    [['retire', 'alpha', '--force'], 'it does not know "--force"'],
  ])('a wrong call %j exits with 2', (argv, message) => {
    const { env } = promotedAlpha();

    const result = run(env, ...argv);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(message);
  });
});

describe('a retired tool promoted again', () => {
  test('moves to implemented from retired, drops the retirement keys and logs the move', () => {
    const { vaultDir, env, note } = promotedAlpha();
    expect(run(env, 'retire', 'alpha', '--reason', 'Gone', '--replaced-by', 'beta').exitCode).toBe(0);
    const log = readNote(vaultDir, 'log.md');

    const result = run(env, 'promote', 'alpha', '--evidence', 'path:/opt/alpha', '--attest', '--', 'alpha', '--version');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(
      note.replace(
        PROMOTED_KEYS,
        PROMOTED_KEYS.replace('path:/usr/lib/alpha', 'path:/opt/alpha').replace('moved_from: catalogued', 'moved_from: retired'),
      ),
    );
    expect(readNote(vaultDir, 'log.md')).toBe(`${log}- 2026-12-02 · [[alpha|Alpha]] · retired → implemented · ada · \`path:/opt/alpha\`\n`);
    expect(run(env, 'lint').exitCode).toBe(0);
  });

  test('no command returns a tool to catalogued: promote refuses an implemented tool', () => {
    const { repo, env } = promotedAlpha();
    const before = repoFiles(repo);

    const result = run(env, ...PROMOTE_ALPHA);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('alpha is implemented');
    expect(repoFiles(repo)).toEqual(before);
  });
});

describe('the move log merges by union', () => {
  test.each([
    ['the log was at the merge base', true],
    ['each branch starts the log', false],
  ])('two branches that each add a move merge without a conflict: %s', (_, logAtBase) => {
    const { repo, vaultDir, env } = makeGitVault({ rows: [row(), BETA, row({ ID: 'gamma', Tool: 'Gamma' })] });
    fs.copyFileSync(path.resolve(__dirname, '..', '.gitattributes'), path.join(repo, '.gitattributes'));
    if (logAtBase) expect(run(env, ...PROMOTE_ALPHA).exitCode).toBe(0);
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'Base');

    git(repo, 'checkout', '-q', '-b', 'side');
    expect(run(env, 'promote', 'gamma', '--evidence', 'path:/g', '--attest', '--', 'gamma').exitCode).toBe(0);
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'Promote gamma');
    git(repo, 'checkout', '-q', 'main');
    expect(run(env, 'promote', 'beta', '--evidence', 'path:/b', '--attest', '--', 'beta').exitCode).toBe(0);
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'Promote beta');

    git(repo, 'merge', '-q', '--no-edit', 'side');

    const lines = readNote(vaultDir, 'log.md').split('\n');
    expect(lines.filter((line) => line === '# Move log')).toHaveLength(1);
    expect(lines.filter((line) => line.startsWith('- '))).toHaveLength(logAtBase ? 3 : 2);
    expect(lines.some((line) => line.includes('[[beta|Beta]]'))).toBe(true);
    expect(lines.some((line) => line.includes('[[gamma|Gamma]]'))).toBe(true);
    expect(run(env, 'lint').exitCode).toBe(0);
  });
});
