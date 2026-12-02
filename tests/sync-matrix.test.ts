import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { runCli } from '@/engine/cli';
import { makeGitVault } from './fixture-git-vault';
import { csv, readNote, row, writeNote } from './fixture-vault';
import {
  FIXTURE_INPUTS,
  commitAll,
  git,
  makeRoadmapCheckout,
  makeTempDir,
  readTree,
  writeInput,
  removeTempDirs,
} from './fixture-roadmap';

afterEach(removeTempDirs);

function newSnapshotDir(): string {
  return path.join(makeTempDir('repo'), 'matrix-snapshot');
}

function syncMatrix(args: string[], snapshotDir: string) {
  // The vault beside the snapshot is not there, so no note holds state.
  return runCli(['sync-matrix', ...args], {
    AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir,
    AGENTIC_OS_VAULT_DIR: path.join(path.dirname(snapshotDir), 'vault'),
  });
}

describe('sync-matrix', () => {
  test('copies the five matrix inputs from a clean roadmap checkout and records the commit', () => {
    const { checkout, commit } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    for (const [name, content] of Object.entries(FIXTURE_INPUTS)) {
      expect(fs.readFileSync(path.join(snapshotDir, name), 'utf8')).toBe(content);
    }
    expect(fs.readdirSync(snapshotDir).sort()).toEqual([
      'clusters.json',
      'needs.json',
      'overlaps.json',
      'snapshot.json',
      'tool-matrix.csv',
      'vocabulary.json',
    ]);
    const record = JSON.parse(fs.readFileSync(path.join(snapshotDir, 'snapshot.json'), 'utf8'));
    expect(record.roadmapCommit).toBe(commit);
    expect(result.stdout).toContain(commit);
    expect(result.stdout).toContain('5 files');
    expect(readTree(snapshotDir)).not.toHaveProperty('README.md');
  });

  test('refuses a checkout with an uncommitted change to a tracked file and copies nothing', () => {
    const { checkout } = makeRoadmapCheckout();
    writeInput(checkout, 'tool-matrix.csv', 'id,Name\nalpha,Alpha edited\n');
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('uncommitted changes');
    expect(result.stderr).toContain('tool-discovery/tool-matrix.csv');
    expect(result.stderr).toContain('Nothing was copied');
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('refuses a checkout with an untracked file and copies nothing', () => {
    const { checkout } = makeRoadmapCheckout();
    fs.writeFileSync(path.join(checkout, 'notes.txt'), 'not committed\n');
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('uncommitted changes');
    expect(result.stderr).toContain('notes.txt');
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('lists ten uncommitted changes and counts the rest', () => {
    const { checkout } = makeRoadmapCheckout();
    const names = Array.from({ length: 12 }, (_, index) => `note-${String(index + 1).padStart(2, '0')}.txt`);
    for (const name of names) fs.writeFileSync(path.join(checkout, name), 'not committed\n');

    const result = syncMatrix(['--from', checkout], newSnapshotDir());

    expect(result.stderr).toBe(
      `sync-matrix refused: the roadmap checkout at ${checkout} has uncommitted changes, so no commit describes its files:\n` +
        names.slice(0, 10).map((name) => `  ?? ${name}\n`).join('') +
        '  and 2 more\n' +
        'Commit or stash them, or take the snapshot from a clean worktree of the commit you want.\n' +
        'Nothing was copied.\n',
    );
  });

  test('a refused run leaves an earlier snapshot exactly as it was', () => {
    const { checkout } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    expect(syncMatrix(['--from', checkout], snapshotDir).exitCode).toBe(0);
    const before = readTree(snapshotDir);
    writeInput(checkout, 'needs.json', '{"needs":[]}\n');

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(readTree(snapshotDir)).toEqual(before);
  });

  test('a rename that fails partway leaves the earlier snapshot exactly as it was', () => {
    const { checkout } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    expect(syncMatrix(['--from', checkout], snapshotDir).exitCode).toBe(0);
    const before = readTree(snapshotDir);
    writeInput(checkout, 'tool-matrix.csv', 'id,Name\nalpha,Alpha\ngamma,Gamma\n');
    commitAll(checkout, 'Add gamma');
    // The new tool matrix is renamed into place; the record after it is not.
    const rename = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to) === path.join(snapshotDir, 'snapshot.json')) throw new Error('EIO: the disk failed');
      rename(from, to);
    });

    let result;
    try {
      result = syncMatrix(['--from', checkout], snapshotDir);
    } finally {
      spy.mockRestore();
    }

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe(
      `sync-matrix refused: the snapshot could not be written to ${snapshotDir}: EIO: the disk failed\nNothing was copied.\n`,
    );
    expect(readTree(snapshotDir)).toEqual(before);
  });

  test('a file that cannot be put back fails the run instead of saying nothing was copied', () => {
    const { checkout } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    expect(syncMatrix(['--from', checkout], snapshotDir).exitCode).toBe(0);
    writeInput(checkout, 'tool-matrix.csv', 'id,Name\nalpha,Alpha\ngamma,Gamma\n');
    commitAll(checkout, 'Add gamma');
    // The record cannot be renamed into place, nor the old tool matrix back.
    const rename = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to) === path.join(snapshotDir, 'snapshot.json')) throw new Error('EIO: the disk failed');
      if (String(from).endsWith('.bak')) throw new Error('EIO: the disk failed again');
      rename(from, to);
    });

    let result;
    try {
      result = syncMatrix(['--from', checkout], snapshotDir);
    } finally {
      spy.mockRestore();
    }

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /^sync-matrix failed: the snapshot could not be written to .*: EIO: the disk failed, and these files were changed and could not be put back: .*tool-matrix\.csv \(its old text is in .*\.bak\)\n$/,
    );
  });

  test('a second run from the same commit changes no byte and says so', () => {
    const { checkout, commit } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    expect(syncMatrix(['--from', checkout], snapshotDir).exitCode).toBe(0);
    const before = readTree(snapshotDir);
    const old = new Date('2020-01-01T00:00:00Z');
    for (const name of Object.keys(before)) fs.utimesSync(path.join(snapshotDir, name), old, old);

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(commit);
    expect(result.stdout).toContain('Nothing changed');
    expect(readTree(snapshotDir)).toEqual(before);
    for (const name of Object.keys(before)) {
      expect(fs.statSync(path.join(snapshotDir, name)).mtime).toEqual(old);
    }
  });

  test('a run from a newer commit replaces the snapshot and records the new commit', () => {
    const { checkout, commit: first } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    expect(syncMatrix(['--from', checkout], snapshotDir).exitCode).toBe(0);
    writeInput(checkout, 'tool-matrix.csv', 'id,Name\nalpha,Alpha\ngamma,Gamma\n');
    const second = commitAll(checkout, 'Add gamma');

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(0);
    expect(second).not.toBe(first);
    expect(fs.readFileSync(path.join(snapshotDir, 'tool-matrix.csv'), 'utf8')).toBe(
      'id,Name\nalpha,Alpha\ngamma,Gamma\n',
    );
    expect(fs.readFileSync(path.join(snapshotDir, 'needs.json'), 'utf8')).toBe(FIXTURE_INPUTS['needs.json']);
    expect(JSON.parse(fs.readFileSync(path.join(snapshotDir, 'snapshot.json'), 'utf8')).roadmapCommit).toBe(second);
    expect(result.stdout).toContain(second);
    expect(result.stdout).toContain(first);
    expect(fs.readdirSync(snapshotDir)).toHaveLength(6);
  });

  test('refuses a commit that lacks one of the five inputs, names it and writes nothing', () => {
    const { checkout } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    expect(syncMatrix(['--from', checkout], snapshotDir).exitCode).toBe(0);
    const before = readTree(snapshotDir);
    git(checkout, 'rm', '-q', 'tool-discovery/overlaps.json', 'tool-discovery/vocabulary.json');
    commitAll(checkout, 'Drop two inputs');

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('tool-discovery/overlaps.json');
    expect(result.stderr).toContain('tool-discovery/vocabulary.json');
    expect(result.stderr).toContain('Nothing was copied');
    expect(readTree(snapshotDir)).toEqual(before);
  });

  test('refuses a folder that is not a git checkout', () => {
    const notARepo = makeTempDir('plain');
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', notARepo], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not a git checkout');
    expect(result.stderr).toContain(notARepo);
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('refuses a folder that does not exist', () => {
    const missing = path.join(makeTempDir('plain'), 'nowhere');
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', missing], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('no folder');
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('refuses a git repo with no commit yet', () => {
    const empty = makeTempDir('empty');
    git(empty, 'init', '-q', '-b', 'main');
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', empty], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('no commit');
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('takes the snapshot from the top of the checkout when --from names a folder inside it', () => {
    const { checkout, commit } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();

    const result = syncMatrix(['--from', path.join(checkout, 'tool-discovery')], snapshotDir);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(commit);
    expect(fs.readFileSync(path.join(snapshotDir, 'clusters.json'), 'utf8')).toBe(FIXTURE_INPUTS['clusters.json']);
  });

  test('without --from it explains how to run it, exits 2 and writes nothing', () => {
    const snapshotDir = newSnapshotDir();

    for (const args of [[], ['--from'], ['--form', 'x'], ['--from', 'a', 'extra']]) {
      const result = syncMatrix(args, snapshotDir);
      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain('Usage: sync-matrix --from <roadmap checkout>');
      expect(result.stdout).toBe('');
    }
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('refuses when the snapshot folder cannot be written, with exit 1 and a report', () => {
    const { checkout } = makeRoadmapCheckout();
    const blocker = path.join(makeTempDir('repo'), 'a-file');
    fs.writeFileSync(blocker, 'in the way\n');

    const result = syncMatrix(['--from', checkout], path.join(blocker, 'matrix-snapshot'));

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('could not be written');
    expect(fs.readFileSync(blocker, 'utf8')).toBe('in the way\n');
  });

  test('refuses to write over a snapshot record it cannot read', () => {
    const { checkout } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    fs.mkdirSync(snapshotDir, { recursive: true });
    fs.writeFileSync(path.join(snapshotDir, 'snapshot.json'), '{"version":99}\n');
    const before = readTree(snapshotDir);

    const result = syncMatrix(['--from', checkout], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('snapshot.json');
    expect(readTree(snapshotDir)).toEqual(before);
  });
});

describe('the command line', () => {
  test('an unknown command exits 2 and lists the commands', () => {
    const result = runCli(['sink-matrix'], {});

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('sink-matrix');
    expect(result.stderr).toContain('sync-matrix');
  });

  test('the npm script entry point prints the report and exits with the command\'s code', () => {
    const { checkout, commit } = makeRoadmapCheckout();
    const snapshotDir = newSnapshotDir();
    const repoRoot = path.resolve(__dirname, '..');
    const run = (from: string) =>
      spawnSync(process.execPath, ['--import', 'tsx', path.join(repoRoot, 'engine', 'bin.ts'), 'sync-matrix', '--from', from], {
        cwd: repoRoot,
        encoding: 'utf8',
        env: { ...process.env, AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir },
      });

    const taken = run(checkout);
    expect(taken.stderr).toBe('');
    expect(taken.status).toBe(0);
    expect(taken.stdout).toContain(commit);
    expect(fs.existsSync(path.join(snapshotDir, 'snapshot.json'))).toBe(true);

    fs.writeFileSync(path.join(checkout, 'notes.txt'), 'not committed\n');
    const refused = run(checkout);
    expect(refused.status).toBe(1);
    expect(refused.stdout).toBe('');
    expect(refused.stderr).toContain('uncommitted changes');
  });
});

describe('sync-matrix and the notes that hold state', () => {
  const ALPHA = row();
  const BETA = row({ ID: 'beta', Tool: 'Beta' });
  const GAMMA = row({ ID: 'gamma', Tool: 'Gamma' });

  /** A roadmap checkout whose tool matrix has only `rows`. */
  function checkoutWith(toolMatrix: string) {
    return makeRoadmapCheckout({ ...FIXTURE_INPUTS, 'tool-matrix.csv': toolMatrix });
  }

  function holdState(vaultDir: string, id: string, change: (source: string) => string) {
    writeNote(vaultDir, `tools/${id}.md`, change(readNote(vaultDir, `tools/${id}.md`)));
  }

  test('refuses a matrix that lacks the id of a tool whose note holds state, names each one and copies nothing', () => {
    const { repo, vaultDir, env } = makeGitVault({ rows: [ALPHA, BETA, GAMMA] });
    holdState(vaultDir, 'beta', (source) => source.replace('status: catalogued', 'status: retired'));
    holdState(vaultDir, 'gamma', (source) => `${source}\nA partner's note.\n`);
    const { checkout } = checkoutWith(csv([ALPHA]));
    const snapshotDir = env.AGENTIC_OS_MATRIX_SNAPSHOT_DIR as string;
    const before = readTree(repo);

    const result = runCli(['sync-matrix', '--from', checkout], env);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('tools/beta.md: the matrix lacks the id beta, and the note holds state: its status is retired, not catalogued');
    expect(result.stderr).toContain('tools/gamma.md: the matrix lacks the id gamma, and the note holds state: its body outside the generated block is not empty');
    expect(result.stderr).toContain('Nothing was copied.');
    expect(readTree(repo)).toEqual(before);
    expect(fs.existsSync(snapshotDir)).toBe(true);
  });

  test('takes a matrix that lacks the id of a tool whose note holds nothing', () => {
    const { env } = makeGitVault({ rows: [ALPHA, BETA] });
    const { checkout, commit } = checkoutWith(csv([ALPHA]));

    const result = runCli(['sync-matrix', '--from', checkout], env);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(commit);
  });

  test('takes a matrix that keeps the id of every tool whose note holds state', () => {
    const { vaultDir, env } = makeGitVault({ rows: [ALPHA, BETA] });
    holdState(vaultDir, 'beta', (source) => source.replace('status: catalogued', 'status: retired'));
    const { checkout } = checkoutWith(csv([ALPHA, row({ ID: 'beta', Tool: 'Beta renamed' })]));

    const result = runCli(['sync-matrix', '--from', checkout], env);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
  });

  test('refuses a matrix with no ID column when a note holds state', () => {
    const { vaultDir, env } = makeGitVault({ rows: [ALPHA, BETA] });
    holdState(vaultDir, 'beta', (source) => source.replace('status: catalogued\n', 'status: catalogued\npresence: standing\n'));
    const { checkout } = checkoutWith('Tool,Tier\nAlpha,T0\n');

    const result = runCli(['sync-matrix', '--from', checkout], env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('tools/beta.md: the matrix lacks the id beta, and the note holds state: it has partner keys besides status: presence');
  });
});
