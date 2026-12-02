// lint --roadmap <path>: how far the matrix snapshot and the tool state file
// are behind a roadmap checkout, reported as findings. Lint only reads the
// checkout; it never writes to it.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { MATRIX_INPUTS, type MatrixInputKey } from '@/engine/read';
import { commitAll, git, makeTempDir, readTree, removeTempDirs, writeInput } from './fixture-roadmap';
import { PARTNER_EMAIL, makeGitVault } from './fixture-git-vault';
import { csv, row } from './fixture-vault';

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

const ROWS = [row(), row({ ID: 'beta', Tool: 'Beta' })];

/**
 * A committed vault whose snapshot was taken by sync-matrix from a roadmap
 * checkout holding the same matrix, so the snapshot's commit is in the
 * checkout's history.
 */
function vaultAndRoadmap() {
  const fixture = makeGitVault({ rows: ROWS });
  const snapshotDir = fixture.env.AGENTIC_OS_MATRIX_SNAPSHOT_DIR as string;
  const roadmap = makeTempDir('roadmap');
  git(roadmap, 'init', '-q', '-b', 'main');
  for (const name of Object.values(MATRIX_INPUTS)) writeInput(roadmap, name, fs.readFileSync(path.join(snapshotDir, name), 'utf8'));
  writeInput(roadmap, 'README.md', '# tool-discovery\n');
  const taken = commitAll(roadmap, 'Add the matrix inputs');
  must(run(fixture.env, 'sync-matrix', '--from', roadmap));
  must(run(fixture.env, 'generate'));
  commitAll(fixture.repo, 'Take the snapshot');
  return { ...fixture, roadmap, taken };
}

function exportTo(env: Record<string, string>, roadmap: string): void {
  must(run(env, 'export-state', '--out', path.join(roadmap, 'tool-discovery', 'tool-state.json')));
  commitAll(roadmap, 'Export the tool state');
}

function promoteAlpha(env: Record<string, string>, repo: string): void {
  must(run(env, 'promote', 'alpha', '--evidence', 'path:/usr/bin/alpha', '--attest', '--', 'alpha', '--version'));
  commitAsPartner(repo, 'Promote alpha');
}

/** The findings lint reports about the roadmap checkout. */
function roadmapFindings(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line.includes('behind') || line.includes('tool-state.json') || line.includes('roadmap checkout'));
}

describe('lint --roadmap', () => {
  test('a snapshot at the checkout and no tool to export report no staleness', () => {
    const { env, roadmap, taken } = vaultAndRoadmap();

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(`Roadmap checkout at commit ${taken}.`);
    expect(result.stdout).toContain('0 findings');
  });

  test('a snapshot behind a commit that changes the matrix is a finding, with how far behind it is', () => {
    const { env, roadmap, taken } = vaultAndRoadmap();
    writeInput(roadmap, 'README.md', '# tool-discovery, edited\n');
    commitAll(roadmap, 'Edit the README');
    writeInput(roadmap, MATRIX_INPUTS.toolMatrix, csv([...ROWS, row({ ID: 'gamma', Tool: 'Gamma' })]));
    const head = commitAll(roadmap, 'Add gamma');

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(
      `matrix-snapshot/: the snapshot of roadmap commit ${taken} is 2 commits behind the roadmap checkout at ${head}; 1 of them changes the matrix inputs, and tool-matrix.csv differs. Take it again with sync-matrix.`,
    );
    expect(result.stdout).toContain('1 finding');
  });

  test('commits that leave the matrix inputs alone are not a finding', () => {
    const { env, roadmap } = vaultAndRoadmap();
    writeInput(roadmap, 'README.md', '# tool-discovery, edited\n');
    commitAll(roadmap, 'Edit the README');

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.stdout).toContain('0 findings');
  });

  test('a snapshot whose commit the checkout lacks is a finding', () => {
    const { env, roadmap } = vaultAndRoadmap();
    const other = makeTempDir('roadmap-other');
    git(other, 'init', '-q', '-b', 'main');
    for (const key of Object.keys(MATRIX_INPUTS) as MatrixInputKey[]) {
      writeInput(other, MATRIX_INPUTS[key], fs.readFileSync(path.join(roadmap, 'tool-discovery', MATRIX_INPUTS[key]), 'utf8'));
    }
    commitAll(other, 'Another history');

    const result = run(env, 'lint', '--roadmap', other);

    expect(result.exitCode).toBe(0);
    expect(roadmapFindings(result.stdout).join('\n')).toContain('is not in the history of the roadmap checkout');
  });

  test('a tool that holds state and no tool state file in the checkout is a finding', () => {
    const { env, roadmap, repo } = vaultAndRoadmap();
    promoteAlpha(env, repo);

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(
      `${path.join(roadmap, 'tool-discovery', 'tool-state.json')}: the roadmap checkout has no tool state file, and 1 tool holds state (alpha). Run export-state --out ${path.join(roadmap, 'tool-discovery', 'tool-state.json')} and commit it there.`,
    );
  });

  test('a committed export that lists what the vault holds is not a finding', () => {
    const { env, roadmap, repo } = vaultAndRoadmap();
    promoteAlpha(env, repo);
    exportTo(env, roadmap);

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.stdout).toContain('0 findings');
  });

  test('a committed export behind the vault is a finding naming each tool it has wrong', () => {
    const { env, roadmap, repo } = vaultAndRoadmap();
    promoteAlpha(env, repo);
    exportTo(env, roadmap);
    const exported = JSON.parse(fs.readFileSync(path.join(roadmap, 'tool-discovery', 'tool-state.json'), 'utf8'));
    must(run(env, 'retire', 'alpha', '--reason', 'Gone'));
    must(run(env, 'promote', 'beta', '--evidence', 'path:/usr/bin/beta', '--attest', '--', 'beta'));
    const vaultCommit = commitAsPartner(repo, 'Retire alpha, promote beta');

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(
      `the tool state file of vault commit ${exported.vault_commit} is behind the vault at ${vaultCommit}: 2 tools differ (alpha, beta). Run export-state`,
    );
  });

  test('a tool state file the checkout holds and lint cannot read is a finding', () => {
    const { env, roadmap } = vaultAndRoadmap();
    writeInput(roadmap, 'tool-state.json', '{"version": 2, "tools": {}}\n');
    commitAll(roadmap, 'A later version');

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('tool-state.json: the tool state file cannot be read');
  });

  test('reads the checkout\'s commit, not its working files, and writes nothing to it', () => {
    const { env, roadmap, repo } = vaultAndRoadmap();
    promoteAlpha(env, repo);
    // Exported and not committed in the roadmap repo: still behind there.
    must(run(env, 'export-state', '--out', path.join(roadmap, 'tool-discovery', 'tool-state.json')));
    const files = readTree(roadmap);

    const result = run(env, 'lint', '--roadmap', roadmap);

    expect(result.stdout).toContain('the roadmap checkout has no tool state file');
    expect(readTree(roadmap)).toEqual(files);
  });

  test('a path that is not a git checkout is a wrong call', () => {
    const { env } = vaultAndRoadmap();

    const result = run(env, 'lint', '--roadmap', makeTempDir('not-git'));

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('not a git checkout');
  });

  test('without --roadmap nothing about a checkout is reported', () => {
    const { env } = vaultAndRoadmap();

    const result = run(env, 'lint');

    expect(result.stdout).not.toContain('Roadmap checkout');
  });
});
