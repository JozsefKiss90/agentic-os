import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { commitAll, git, makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';
import { PARTNER_EMAIL, makeGitVault } from './fixture-git-vault';
import { FIXTURE_COMMIT, readNote, row, writeNote } from './fixture-vault';

afterEach(removeTempDirs);

/** Commits everything as the partner ada, so lint finds each move made by its partner. */
function commitAsPartner(repo: string, message: string): string {
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', `--author=Ada <${PARTNER_EMAIL}>`, '-m', message);
  return git(repo, 'rev-parse', 'HEAD');
}

function run(env: Record<string, string>, ...argv: string[]) {
  return runCli(argv, env);
}

function must(result: { exitCode: number; stderr: string }): void {
  if (result.exitCode !== 0) throw new Error(result.stderr);
}

const BETA = row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things' });
const GAMMA = row({ ID: 'gamma', Tool: 'Gamma', Kind: 'Database', Capability: 'Stores gamma' });

/**
 * A committed fixture repo where alpha is implemented, beta retired in favour
 * of alpha, and gamma (a standing database) implemented with a triggered
 * override; every other tool is catalogued.
 */
function vaultWithMoves() {
  const fixture = makeGitVault({ rows: [row(), BETA, GAMMA, row({ ID: 'delta', Tool: 'Delta' })] });
  const { env } = fixture;
  must(run(env, 'promote', 'beta', '--evidence', 'path:/usr/bin/beta', '--attest', '--', 'beta', '--version'));
  must(run(env, 'retire', 'beta', '--reason', 'Replaced', '--replaced-by', 'alpha'));
  must(run(env, 'promote', 'alpha', '--evidence', 'url:https://alpha.invalid', '--attest', '--', 'alpha', '--help'));
  must(run(env, 'promote', 'gamma', '--evidence', 'config:~/.gamma', '--attest', '--probe', 'port:5432', '--', 'gamma', '--version'));
  must(run(env, 'presence', 'gamma', 'triggered'));
  const vaultCommit = commitAsPartner(fixture.repo, 'Move alpha, beta and gamma');
  const out = path.join(makeTempDir('roadmap-out'), 'tool-discovery', 'tool-state.json');
  return { ...fixture, vaultCommit, out };
}

/** Every file in the fixture repo but git's own. */
function repoFiles(repo: string): Record<string, string> {
  return Object.fromEntries(Object.entries(readTree(repo)).filter(([file]) => !file.startsWith('.git/')));
}

describe('export-state', () => {
  test('writes an entry per tool that is not catalogued, keyed by id in id order, with the vault and matrix commits', () => {
    const { env, out, vaultCommit } = vaultWithMoves();

    const result = run(env, 'export-state', '--out', out);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(fs.readFileSync(out, 'utf8')).toBe(
      `${JSON.stringify(
        {
          version: 1,
          vault_commit: vaultCommit,
          matrix_commit: FIXTURE_COMMIT,
          tools: {
            alpha: { status: 'implemented', moved_on: '2026-12-02', presence: 'triggered' },
            beta: { status: 'retired', moved_on: '2026-12-02', presence: 'triggered', replaced_by: 'alpha' },
            gamma: { status: 'implemented', moved_on: '2026-12-02', presence: 'triggered' },
          },
        },
        null,
        2,
      )}\n`,
    );
    expect(result.stdout).toContain('3 tools');
  });

  test('leaves out readings, handles, evidence, invoke and probe', () => {
    const { env, out } = vaultWithMoves();
    must(run(env, 'export-state', '--out', out));
    const text = fs.readFileSync(out, 'utf8');
    for (const word of ['evidence', 'invoke', 'probe', 'usable_by', 'moved_by', 'ada', 'health', 'active', 'port:5432']) {
      expect(text).not.toContain(word);
    }
  });

  test('gives a standing tool its derived presence', () => {
    const fixture = makeGitVault({ rows: [row(), GAMMA] });
    must(run(fixture.env, 'promote', 'gamma', '--evidence', 'config:~/.gamma', '--attest', '--probe', 'port:5432', '--', 'gamma'));
    commitAsPartner(fixture.repo, 'Promote gamma');
    const out = path.join(makeTempDir('out'), 'tool-state.json');

    must(run(fixture.env, 'export-state', '--out', out));

    expect(JSON.parse(fs.readFileSync(out, 'utf8')).tools).toEqual({
      gamma: { status: 'implemented', moved_on: '2026-12-02', presence: 'standing' },
    });
  });

  test('a vault where every tool is catalogued exports no entry', () => {
    const { env } = makeGitVault();
    const out = path.join(makeTempDir('out'), 'tool-state.json');

    must(run(env, 'export-state', '--out', out));

    expect(JSON.parse(fs.readFileSync(out, 'utf8')).tools).toEqual({});
  });

  test('a second export changes no byte, and says so', () => {
    const { env, out } = vaultWithMoves();
    must(run(env, 'export-state', '--out', out));
    const first = fs.readFileSync(out);
    const before = fs.statSync(out).mtimeMs;

    const second = run(env, 'export-state', '--out', out);

    expect(second.exitCode).toBe(0);
    expect(fs.readFileSync(out).equals(first)).toBe(true);
    expect(fs.statSync(out).mtimeMs).toBe(before);
    expect(second.stdout).toContain('Nothing changed');
  });

  test('a later commit outside the vault changes no byte', () => {
    const { env, out, repo } = vaultWithMoves();
    must(run(env, 'export-state', '--out', out));
    const first = fs.readFileSync(out, 'utf8');
    fs.writeFileSync(path.join(repo, 'unrelated.txt'), 'x\n');
    commitAll(repo, 'An unrelated change');

    must(run(env, 'export-state', '--out', out));

    expect(fs.readFileSync(out, 'utf8')).toBe(first);
  });

  test('lists ten uncommitted changes and counts the rest', () => {
    const { env, out, vaultDir } = vaultWithMoves();
    const names = Array.from({ length: 11 }, (_, index) => `notes/draft-${String(index + 1).padStart(2, '0')}.md`);
    for (const name of names) writeNote(vaultDir, name, '---\ntype: note\ntitle: Draft\n---\n');

    const result = run(env, 'export-state', '--out', out);

    expect(result.stderr).toMatch(/^export-state refused: the vault at .* has uncommitted changes, so no commit describes its notes:\n/);
    expect(result.stderr.split('\n').slice(1)).toEqual([
      ...names.slice(0, 10).map((name) => expect.stringMatching(new RegExp(`^  \\S.* .*${name}$`))),
      '  and 1 more',
      'Commit them first.',
      'Nothing was written.',
      '',
    ]);
  });

  test('refuses uncommitted changes in the vault, and writes nothing', () => {
    const { env, out, vaultDir } = vaultWithMoves();
    writeNote(vaultDir, 'notes/draft.md', '---\ntype: note\ntitle: Draft\n---\n');

    const result = run(env, 'export-state', '--out', out);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('uncommitted');
    expect(result.stderr).toContain('notes/draft.md');
    expect(fs.existsSync(out)).toBe(false);
  });

  test('refuses an edited note that is not committed, and keeps the file it would replace', () => {
    const { env, out, vaultDir } = vaultWithMoves();
    must(run(env, 'export-state', '--out', out));
    const before = fs.readFileSync(out, 'utf8');
    writeNote(vaultDir, 'tools/delta.md', readNote(vaultDir, 'tools/delta.md').replace('status: catalogued', 'status: retired'));

    const result = run(env, 'export-state', '--out', out);

    expect(result.exitCode).toBe(1);
    expect(fs.readFileSync(out, 'utf8')).toBe(before);
  });

  test('runs lint first and writes nothing on an error', () => {
    const { env, out, vaultDir, repo } = vaultWithMoves();
    writeNote(vaultDir, 'tools/delta.md', readNote(vaultDir, 'tools/delta.md').replace('status: catalogued', 'status: unknown'));
    commitAll(repo, 'Break delta');
    const files = repoFiles(repo);

    const result = run(env, 'export-state', '--out', out);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('lint');
    expect(result.stderr).toContain('tools/delta.md');
    expect(fs.existsSync(out)).toBe(false);
    expect(repoFiles(repo)).toEqual(files);
  });

  test('a lint finding does not stop the export', () => {
    const { env, out, vaultDir, repo } = vaultWithMoves();
    // An edit to a generated key is a finding, not an error.
    writeNote(vaultDir, 'tools/delta.md', readNote(vaultDir, 'tools/delta.md').replace('name: Delta', 'name: Delta edited'));
    commitAll(repo, 'Edit a generated key');

    const result = run(env, 'export-state', '--out', out);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(fs.existsSync(out)).toBe(true);
  });

  test('refuses a vault that is not in a git checkout', () => {
    const { env, out, repo } = vaultWithMoves();
    fs.rmSync(path.join(repo, '.git'), { recursive: true, force: true });

    const result = run(env, 'export-state', '--out', out);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not in a git checkout');
    expect(fs.existsSync(out)).toBe(false);
  });

  test('refuses with git\'s reason when git cannot read the vault\'s repo', () => {
    const { env, out, repo } = vaultWithMoves();
    fs.appendFileSync(path.join(repo, '.git', 'config'), '[broken\n');

    const result = run(env, 'export-state', '--out', out);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /^export-state refused: git cannot read the repo that holds the vault at .*: bad config line \d+ in file .*config\.\nNothing was written\.\n$/,
    );
    expect(fs.existsSync(out)).toBe(false);
  });

  test('refuses with git\'s reason when git cannot read the vault\'s changes', () => {
    const { env, out, repo } = vaultWithMoves();
    fs.writeFileSync(path.join(repo, '.git', 'index'), 'not an index');

    const result = run(env, 'export-state', '--out', out);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /^export-state refused: git cannot read the repo that holds the vault at .*: .*index file smaller than expected\.\nNothing was written\.\n$/,
    );
    expect(fs.existsSync(out)).toBe(false);
  });

  test('is called wrongly without --out', () => {
    const { env } = makeGitVault();
    expect(run(env, 'export-state').exitCode).toBe(2);
    expect(run(env, 'export-state', '--out').exitCode).toBe(2);
    expect(run(env, 'export-state', '--out', 'x.json', 'extra').exitCode).toBe(2);
  });

  test('the file holds what the roadmap guard reads: version 1, and an object of entries keyed by id, each with a status', () => {
    const { env, out } = vaultWithMoves();
    must(run(env, 'export-state', '--out', out));
    const state = JSON.parse(fs.readFileSync(out, 'utf8'));

    // The contract of check_tool_state in the roadmap repo's
    // tool-discovery/generate_graph.py (ticket 11): an integer version it can
    // read, and `tools` keyed by id, each entry with a `status`.
    expect(state.version).toBe(1);
    expect(Number.isInteger(state.version)).toBe(true);
    expect(typeof state.tools).toBe('object');
    expect(Array.isArray(state.tools)).toBe(false);
    for (const [id, entry] of Object.entries(state.tools as Record<string, { status: unknown }>)) {
      expect(id).not.toBe('');
      expect(['implemented', 'retired']).toContain(entry.status);
    }
  });

  test('nothing in the file is time-based: a later day exports the same bytes', () => {
    const { env, out } = vaultWithMoves();
    must(run(env, 'export-state', '--out', out));
    const first = fs.readFileSync(out, 'utf8');

    must(run({ ...env, AGENTIC_OS_TODAY: '2027-01-01' }, 'export-state', '--out', out));

    expect(fs.readFileSync(out, 'utf8')).toBe(first);
  });
});
