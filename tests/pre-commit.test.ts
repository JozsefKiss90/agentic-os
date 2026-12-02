// lint under pre-commit: a commit in a repo whose hooks are this repo's hooks.
// The fixture vault lives in a temp git repo; the environment points lint at it.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { makeRepo, readNote, writeNote } from './fixture-vault';

afterEach(removeTempDirs);

const hooks = path.resolve(__dirname, '..', '.githooks');

/** Runs git in the fixture repo with this repo's hooks and the engine pointed at the fixture. */
function git(repo: string, env: Record<string, string>, ...args: string[]) {
  const base: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(base)) if (name.startsWith('GIT_')) delete base[name];
  return spawnSync('git', ['-c', `core.hooksPath=${hooks}`, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: {
      ...base,
      ...env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    },
  });
}

/** A fixture repo under git, with a generated vault staged. */
function stagedRepo() {
  const fixture = makeRepo();
  const generated = runCli(['generate'], fixture.env);
  if (generated.exitCode !== 0) throw new Error(generated.stderr);
  const repo = path.dirname(fixture.vaultDir);
  git(repo, fixture.env, 'init', '-q', '-b', 'main');
  git(repo, fixture.env, 'add', '-A');
  return { ...fixture, repo };
}

describe('lint under pre-commit', () => {
  test('lets a commit of a sound vault through and writes nothing', () => {
    const { repo, vaultDir, env } = stagedRepo();
    const before = readTree(vaultDir);

    const commit = git(repo, env, 'commit', '-q', '-m', 'Add the vault');

    expect(commit.status).toBe(0);
    // git shows what a hook prints.
    expect(commit.stdout + commit.stderr).toContain('0 errors, 0 findings');
    expect(git(repo, env, 'log', '--oneline').stdout).toContain('Add the vault');
    expect(readTree(vaultDir)).toEqual(before);
  }, 30_000);

  test('stops a commit of a vault with an error, and writes nothing', () => {
    const { repo, vaultDir, env } = stagedRepo();
    writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('status: catalogued', 'status: done'));
    git(repo, env, 'add', '-A');
    const before = readTree(vaultDir);

    const commit = git(repo, env, 'commit', '-q', '-m', 'Add a broken vault');

    expect(commit.status).not.toBe(0);
    expect(commit.stdout + commit.stderr).toContain('tools/alpha.md: fails its schema at status');
    expect(git(repo, env, 'rev-parse', '--verify', '-q', 'HEAD').status).not.toBe(0);
    expect(readTree(vaultDir)).toEqual(before);
  }, 30_000);
});
