// git sets GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE and their kin for hooks,
// `git rebase --exec` and `!` aliases. Those variables win over `-C` and over the
// working folder, so neither the command nor the test fixture may inherit them.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { FIXTURE_INPUTS, git, makeRoadmapCheckout, makeTempDir, removeTempDirs } from './fixture-roadmap';

const stubbed = new Map<string, string | undefined>();

function stubEnv(name: string, value: string): void {
  if (!stubbed.has(name)) stubbed.set(name, process.env[name]);
  process.env[name] = value;
}

afterEach(() => {
  for (const [name, value] of stubbed) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  stubbed.clear();
  removeTempDirs();
});

function newSnapshotDir(): string {
  return path.join(makeTempDir('repo'), 'matrix-snapshot');
}

function syncMatrix(args: string[], snapshotDir: string) {
  return runCli(['sync-matrix', ...args], { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir });
}

describe('sync-matrix under an inherited git environment', () => {
  test('still refuses a folder that is not a git checkout when GIT_DIR and GIT_WORK_TREE name another repo', () => {
    const other = makeRoadmapCheckout();
    const plain = makeTempDir('plain');
    const snapshotDir = newSnapshotDir();
    stubEnv('GIT_DIR', path.join(other.checkout, '.git'));
    stubEnv('GIT_WORK_TREE', other.checkout);

    const result = syncMatrix(['--from', plain], snapshotDir);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not a git checkout');
    expect(fs.existsSync(snapshotDir)).toBe(false);
  });

  test('records the commit of the checkout named by --from, not of the repo GIT_DIR names', () => {
    const named = makeRoadmapCheckout();
    const other = makeRoadmapCheckout({ ...FIXTURE_INPUTS, 'clusters.json': '{"clusters":[{"id":"other"}]}\n' });
    expect(other.commit).not.toBe(named.commit);
    const snapshotDir = newSnapshotDir();
    stubEnv('GIT_DIR', path.join(other.checkout, '.git'));
    stubEnv('GIT_WORK_TREE', other.checkout);

    const result = syncMatrix(['--from', named.checkout], snapshotDir);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    const record = JSON.parse(fs.readFileSync(path.join(snapshotDir, 'snapshot.json'), 'utf8'));
    expect(record.roadmapCommit).toBe(named.commit);
    expect(fs.readFileSync(path.join(snapshotDir, 'clusters.json'), 'utf8')).toBe(FIXTURE_INPUTS['clusters.json']);
  });

  test('reads the checkout through its own index when GIT_INDEX_FILE names another one', () => {
    const { checkout, commit } = makeRoadmapCheckout();
    const outsideIndex = path.join(makeTempDir('outside'), 'index');
    const snapshotDir = newSnapshotDir();
    stubEnv('GIT_INDEX_FILE', outsideIndex);

    const result = syncMatrix(['--from', checkout], snapshotDir);

    // Against an empty outside index every tracked file would look deleted.
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(commit);
    expect(fs.existsSync(outsideIndex)).toBe(false);
  });
});

describe('the fixture roadmap checkout under an inherited git environment', () => {
  test('stages into its own index when GIT_INDEX_FILE names another one', () => {
    const outsideIndex = path.join(makeTempDir('outside'), 'index');
    stubEnv('GIT_INDEX_FILE', outsideIndex);

    const { checkout } = makeRoadmapCheckout();

    expect(fs.existsSync(outsideIndex)).toBe(false);
    expect(fs.existsSync(path.join(checkout, '.git', 'index'))).toBe(true);
    expect(git(checkout, 'status', '--porcelain', '--untracked-files=all')).toBe('');
  });

  test('commits into its own repo when GIT_DIR and GIT_WORK_TREE name another one', () => {
    const outside = makeRoadmapCheckout();
    stubEnv('GIT_DIR', path.join(outside.checkout, '.git'));
    stubEnv('GIT_WORK_TREE', outside.checkout);

    const { checkout, commit } = makeRoadmapCheckout({ ...FIXTURE_INPUTS, 'needs.json': '{"needs":[]}\n' });

    expect(fs.existsSync(path.join(checkout, '.git'))).toBe(true);
    expect(git(checkout, 'rev-parse', '--show-toplevel')).toBe(fs.realpathSync(checkout));
    expect(git(checkout, 'rev-parse', 'HEAD')).toBe(commit);
    expect(git(outside.checkout, 'rev-parse', 'HEAD')).toBe(outside.commit);
    expect(commit).not.toBe(outside.commit);
  });
});
