// Lint's move-log and presence checks, in a temp git repo: the move log is
// append-only from its merge base, the last-move keys agree with the log, a
// move's commit author maps to its handle, and a triggered tool has no probe or
// declared activity.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { git, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { readNote, row, writeNote } from './fixture-vault';

afterEach(removeTempDirs);

function run(env: Record<string, string>, ...argv: string[]) {
  return runCli(argv, env);
}

/** The report's lines under one grade's heading. */
function graded(stdout: string, grade: 'Errors' | 'Findings'): string[] {
  const lines = stdout.split('\n');
  const start = lines.indexOf(`${grade}:`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !line.startsWith('  '));
  return rest.slice(0, end === -1 ? rest.length : end).map((line) => line.trim());
}

function edit(vaultDir: string, relative: string, change: (source: string) => string): void {
  writeNote(vaultDir, relative, change(readNote(vaultDir, relative)));
}

const BETA = row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things' });
const PROMOTE = (id: string) => ['promote', id, '--evidence', `path:/usr/lib/${id}`, '--attest', '--', id];
const ADA = 'Ada <ada.second@example.invalid>';

/** A vault with alpha promoted and the move committed by `author`. */
function committedMove(author = ADA) {
  const fixture = makeGitVault({ rows: [row(), BETA] });
  expect(run(fixture.env, ...PROMOTE('alpha')).exitCode).toBe(0);
  git(fixture.repo, 'add', '-A');
  git(fixture.repo, 'commit', '-q', `--author=${author}`, '-m', 'Promote alpha');
  return fixture;
}

const ALPHA_LINE = '- 2026-12-02 · [[alpha|Alpha]] · catalogued → implemented · ada · `path:/usr/lib/alpha`';

describe('a vault whose moves agree', () => {
  test('lints clean, before and after the moves are committed', () => {
    const { repo, env } = makeGitVault({ rows: [row(), BETA] });
    expect(run(env, ...PROMOTE('alpha')).exitCode).toBe(0);
    expect(run(env, 'lint').stdout).toContain('0 errors, 0 findings');

    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', `--author=${ADA}`, '-m', 'Promote alpha');

    expect(run(env, 'lint').stdout).toContain('0 errors, 0 findings');
  });
});

describe('the move log is append-only from its merge base', () => {
  test('a line that existed at HEAD and was changed is an error', () => {
    const { vaultDir, env } = committedMove();
    edit(vaultDir, 'log.md', (log) => log.replace('`path:/usr/lib/alpha`', '`path:/elsewhere`'));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toContain(
      `log.md: line 3 of the move log at the merge base was changed or removed: ${ALPHA_LINE}`,
    );
  });

  test('a line that existed at HEAD and was removed is an error', () => {
    const { vaultDir, env } = committedMove();
    edit(vaultDir, 'log.md', (log) => log.replace(`${ALPHA_LINE}\n`, ''));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toContain(
      `log.md: line 3 of the move log at the merge base was changed or removed: ${ALPHA_LINE}`,
    );
  });

  test('a move log removed whole is one error', () => {
    const { vaultDir, env } = committedMove();
    fs.rmSync(path.join(vaultDir, 'log.md'));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toContain('log.md: the move log was removed; it had 2 lines at the merge base');
  });

  test('a line appended after the merge base is not an error', () => {
    const { env } = committedMove();
    expect(run(env, ...PROMOTE('beta')).exitCode).toBe(0);

    expect(run(env, 'lint').exitCode).toBe(0);
  });

  test('--base checks against the merge base with a branch, past commits made since', () => {
    const { repo, vaultDir, env } = committedMove();
    git(repo, 'checkout', '-q', '-b', 'side');
    edit(vaultDir, 'log.md', (log) => log.replace('`path:/usr/lib/alpha`', '`path:/elsewhere`'));
    git(repo, 'commit', '-q', '-am', 'Rewrite history');
    expect(run(env, 'lint').exitCode).toBe(0);

    const result = run(env, 'lint', '--base', 'main');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toContain(
      `log.md: line 3 of the move log at the merge base was changed or removed: ${ALPHA_LINE}`,
    );
  });

  test('--base that names no commit is a wrong call', () => {
    const { env } = committedMove();

    const result = run(env, 'lint', '--base', 'no-such-branch');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--base no-such-branch does not name a commit');
  });
});

describe('a git that fails on the vault\'s repo', () => {
  test('fails lint instead of skipping the move log check', () => {
    const { repo, env } = committedMove();
    fs.appendFileSync(path.join(repo, '.git', 'config'), '[broken\n');

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^lint failed: git cannot read the repo that holds the vault at .*: bad config line \d+ in file .*config\.\n$/);
  });
});

describe('the last-move keys agree with the last line in the move log', () => {
  test.each([
    ['moved_on', 'moved_on: 2026-12-02', 'moved_on: 2026-11-30', 'moved_on is 2026-11-30 and the log says 2026-12-02'],
    ['moved_by', 'moved_by: ada', 'moved_by: bob', 'moved_by is bob and the log says ada'],
    ['moved_from', 'moved_from: catalogued', 'moved_from: retired', 'moved_from is retired and the log says catalogued'],
  ])('a %s that disagrees is an error', (_, from, to, message) => {
    const { vaultDir, env } = committedMove();
    edit(vaultDir, 'tools/alpha.md', (note) => note.replace(from, to));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toContain(
      `tools/alpha.md: its last-move keys disagree with its last line in the move log (line 3): ${message}`,
    );
  });

  test('a status the last line did not move it to is an error', () => {
    const { vaultDir, env } = committedMove();
    edit(vaultDir, 'tools/alpha.md', (note) =>
      note.replace('status: implemented', 'status: retired').replace('moved_from: catalogued\n', 'moved_from: catalogued\nretired_reason: x\n'),
    );

    const result = run(env, 'lint');

    expect(graded(result.stdout, 'Errors')).toContain(
      'tools/alpha.md: its last-move keys disagree with its last line in the move log (line 3): status is retired and the log says implemented',
    );
  });

  test('last-move keys and no line in the move log is an error', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), BETA] });
    expect(run(env, ...PROMOTE('alpha')).exitCode).toBe(0);
    fs.rmSync(path.join(vaultDir, 'log.md'));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual(['tools/alpha.md: it has last-move keys and the move log has no line for it']);
  });

  test('a list item in the move log that does not read as a move is an error', () => {
    const { vaultDir, env } = committedMove();
    edit(vaultDir, 'log.md', (log) => `${log}- moved some things around\n`);

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toContain('log.md: line 4 does not read as a move');
  });
});

describe('the commit author of a move maps to its handle', () => {
  test('a move committed by another partner is a finding', () => {
    const { env } = committedMove('Bob <bob@example.invalid>');

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toEqual([
      'log.md: the move on line 3 is recorded as ada, and its commit author bob@example.invalid is bob on the partner list',
    ]);
  });

  test('a move committed by someone not on the partner list is a finding', () => {
    const { env } = committedMove('Mallory <mallory@example.invalid>');

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toEqual([
      'log.md: the move on line 3 is recorded as ada, and its commit author mallory@example.invalid is not on the partner list',
    ]);
  });

  test('a move not yet committed is not checked', () => {
    const { env } = committedMove('Mallory <mallory@example.invalid>');
    expect(run(env, ...PROMOTE('beta')).exitCode).toBe(0);

    expect(graded(run(env, 'lint').stdout, 'Findings')).toHaveLength(1);
  });
});

describe('replaced_by names an existing tool other than the note\'s own', () => {
  test.each([
    ['a tool the vault does not have', 'zeta', 'replaced_by names zeta, which is not a tool of the vault'],
    ['the note\'s own id', 'ALPHA', 'replaced_by names the note\'s own id'],
  ])('%s is an error', (_, replacedBy, message) => {
    const { vaultDir, env } = committedMove();
    expect(run(env, 'retire', 'alpha', '--reason', 'Gone', '--replaced-by', 'beta').exitCode).toBe(0);
    edit(vaultDir, 'tools/alpha.md', (note) => note.replace('replaced_by: beta', `replaced_by: ${replacedBy}`));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([`tools/alpha.md: ${message}`]);
  });
});

describe('a probe or declared activity on a triggered tool', () => {
  test.each([
    ['probe', 'probe: "port:1"'],
    ['active_declared', 'active_declared: "yes"'],
  ])('%s is a finding', (key, line) => {
    const { vaultDir, env } = makeGitVault();
    edit(vaultDir, 'tools/alpha.md', (note) => note.replace('status: catalogued\n', `status: catalogued\n${line}\n`));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toEqual([`tools/alpha.md: ${key} on a triggered tool, which has no activity to watch`]);
  });

  test('is not a finding on a tool whose override makes it standing', () => {
    const { vaultDir, env } = makeGitVault();
    edit(vaultDir, 'tools/alpha.md', (note) => note.replace('status: catalogued\n', 'status: catalogued\npresence: standing\nprobe: "port:1"\n'));

    expect(run(env, 'lint').stdout).toContain('0 errors, 0 findings');
  });

  test('is a finding on a standing kind whose override makes it triggered', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), row({ ID: 'gamma', Tool: 'Gamma', Kind: 'MCP server' })] });
    edit(vaultDir, 'tools/gamma.md', (note) => note.replace('status: catalogued\n', 'status: catalogued\npresence: triggered\nprobe: "port:1"\n'));

    expect(graded(run(env, 'lint').stdout, 'Findings')).toEqual([
      'tools/gamma.md: probe on a triggered tool, which has no activity to watch',
    ]);
  });

  test('is still a finding on an override when the kind map cannot be read, which is reported', () => {
    const { vaultDir, env } = makeGitVault({
      rows: [row(), row({ ID: 'gamma', Tool: 'Gamma', Kind: 'MCP server' })],
      raw: { vocabulary: '{"kind": 1}\n' },
    });
    edit(vaultDir, 'tools/gamma.md', (note) => note.replace('status: catalogued\n', 'status: catalogued\npresence: triggered\nprobe: "port:1"\n'));

    const result = run(env, 'lint');

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toEqual([
      'tools/: the presence of a tool without an override was not judged: the vocabulary file\'s "kind" map is not a list of kinds per family',
      'tools/gamma.md: probe on a triggered tool, which has no activity to watch',
    ]);
  });
});
