import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { VOCABULARY, makeGitVault } from './fixture-git-vault';
import { CLUSTERS, type FixtureMatrix, readNote, row, writeNote, writeSnapshot } from './fixture-vault';

afterEach(removeTempDirs);

const ALPHA = row();
const BETA = row({ ID: 'beta', Tool: 'Beta', Cluster: 'Hosts', 'Cluster ID': '0B' });

function prune(env: Record<string, string>, ...args: string[]) {
  return runCli(['prune', ...args], env);
}

/** Replaces the fixture's snapshot with `matrix`, as a later sync-matrix would. */
function resnapshot(env: Record<string, string>, matrix: FixtureMatrix): void {
  writeSnapshot(env.AGENTIC_OS_MATRIX_SNAPSHOT_DIR as string, {
    ...matrix,
    raw: { vocabulary: `${JSON.stringify(VOCABULARY)}\n`, ...matrix.raw },
  });
}

/**
 * A vault generated from alpha and beta, whose snapshot then lost beta, and
 * generated again: beta's note is the only one outside the snapshot and no
 * generated block links to it any more.
 */
function betaLeftTheMatrix() {
  const fixture = makeGitVault({ rows: [ALPHA, BETA] });
  resnapshot(fixture.env, { rows: [ALPHA] });
  const generated = runCli(['generate'], fixture.env);
  if (generated.exitCode !== 0) throw new Error(generated.stderr);
  return fixture;
}

/** Changes one note of the vault in place. */
function edit(vaultDir: string, relative: string, change: (source: string) => string): void {
  writeNote(vaultDir, relative, change(readNote(vaultDir, relative)));
}

function lintExit(env: Record<string, string>): number {
  return runCli(['lint'], env).exitCode;
}

function exists(vaultDir: string, relative: string): boolean {
  return fs.existsSync(path.join(vaultDir, relative));
}

describe('prune <id> on a tool note', () => {
  test('deletes a note that has left the snapshot, holds nothing and nothing links to', () => {
    const { vaultDir, env } = betaLeftTheMatrix();

    const result = prune(env, 'beta');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('tools/beta.md');
    expect(exists(vaultDir, 'tools/beta.md')).toBe(false);
    expect(exists(vaultDir, 'tools/alpha.md')).toBe(true);
  });
});

/** Asserts a refusal that names `condition` and leaves the vault as it was. */
function expectRefused(vaultDir: string, env: Record<string, string>, id: string, condition: string) {
  const before = readTree(vaultDir);
  const result = prune(env, id);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain(condition);
  expect(result.stderr).toContain('Nothing was deleted.');
  expect(readTree(vaultDir)).toEqual(before);
  return result;
}

describe('prune <id> refuses a tool note and names the condition', () => {
  test('when its id is in the snapshot', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    expectRefused(vaultDir, env, 'alpha', 'its id alpha is in the matrix snapshot');
  });

  test('when its status is not catalogued', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('status: catalogued', 'status: retired'));
    expectRefused(vaultDir, env, 'beta', 'its status is retired, not catalogued');
  });

  test('when it has no status at all', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('status: catalogued\n', ''));
    expectRefused(vaultDir, env, 'beta', 'it has no status, so it is not catalogued');
  });

  test('when it has a partner key besides status', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('status: catalogued\n', 'status: catalogued\npresence: standing\n'));
    expectRefused(vaultDir, env, 'beta', 'it has partner keys besides status: presence');
  });

  test('when its body outside the generated block is not empty', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => `${source}\nWe tried it once; see the call notes.\n`);
    expectRefused(vaultDir, env, 'beta', 'its body outside the generated block is not empty');
  });

  test('when its frontmatter cannot be read, since what it holds cannot be told', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('---\n', '---\nname: [unclosed\n'));
    expectRefused(vaultDir, env, 'beta', 'it cannot be read safely');
  });

  test('when a free note links to it, by id or by path', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    writeNote(vaultDir, 'notes/idea.md', '---\ntype: note\ntitle: Idea\n---\n\nCompare [[BETA|Beta]].\n');
    writeNote(vaultDir, 'notes/other.md', '---\ntype: note\ntitle: Other\n---\n\nSee [[tools/beta.md#Beta]].\n');
    expectRefused(vaultDir, env, 'beta', '2 other notes link to it: notes/idea.md, notes/other.md');
  });

  test('when a generated block still links to it, until generate runs', () => {
    const fixture = makeGitVault({ rows: [ALPHA, BETA] });
    resnapshot(fixture.env, { rows: [ALPHA] });
    expectRefused(fixture.vaultDir, fixture.env, 'beta', '1 other note links to it: clusters/0B.md');
  });

  test('and names every condition that fails at once', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => `${source.replace('status: catalogued', 'status: retired')}\nNotes.\n`);
    const result = expectRefused(vaultDir, env, 'beta', 'its status is retired, not catalogued');
    expect(result.stderr).toContain('its body outside the generated block is not empty');
  });

  test('when the vault has no note with that id', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    expectRefused(vaultDir, env, 'gamma', 'the vault has no tool, cluster, tier or need note with the id gamma');
  });
});

/** The fixture clusters without cluster 0B. */
const WITHOUT_0B = { ...CLUSTERS, clusters: CLUSTERS.clusters.filter((cluster) => cluster.id !== '0B') };

/** A vault generated with cluster 0B and beta in it, whose snapshot then lost both, and generated again. */
function clusterLeftTheMatrix() {
  const fixture = makeGitVault({ rows: [ALPHA, BETA] });
  resnapshot(fixture.env, { rows: [ALPHA], clusters: WITHOUT_0B });
  const generated = runCli(['generate'], fixture.env);
  if (generated.exitCode !== 0) throw new Error(generated.stderr);
  return fixture;
}

describe('prune <id> on a cluster, tier or need note', () => {
  test('deletes a note that has left the snapshot, has an empty body and nothing links to', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    writeNote(vaultDir, 'notes/beta-gone.md', '---\ntype: note\ntitle: Gone\n---\n\nNo link here.\n');
    // Beta and its cluster link to each other, so beta goes first with the link written out of the cluster by hand.
    edit(vaultDir, 'clusters/0B.md', (source) => source.replace(/- \[\[beta\|Beta\]\]\n/, ''));
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('Cluster: [[0B|Hosts]]', 'Cluster: Hosts'));

    const result = prune(env, '0b');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('clusters/0B.md');
    expect(exists(vaultDir, 'clusters/0B.md')).toBe(false);
    expect(exists(vaultDir, 'tools/beta.md')).toBe(true);
  });

  test('deletes a removed cluster and its removed tool, which link to each other, in one run', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();

    const result = prune(env, 'beta', '0B');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(exists(vaultDir, 'clusters/0B.md')).toBe(false);
    expect(exists(vaultDir, 'tools/beta.md')).toBe(false);
    expect(lintExit(env)).toBe(0);
  });

  test('a delete that fails partway writes back the notes already deleted', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    const before = readTree(vaultDir);
    const rm = fs.rmSync;
    const spy = vi.spyOn(fs, 'rmSync').mockImplementation((file, options) => {
      if (String(file).endsWith('0B.md')) throw new Error('EIO: the disk failed');
      rm(file, options);
    });

    let result;
    try {
      result = prune(env, 'beta', '0B');
    } finally {
      spy.mockRestore();
    }

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe('prune refused: the notes could not be deleted: EIO: the disk failed\nNothing was deleted.\n');
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('a note that cannot be written back is named, and the first failure kept', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    const rm = fs.rmSync;
    const rmSpy = vi.spyOn(fs, 'rmSync').mockImplementation((file, options) => {
      if (String(file).endsWith('0B.md')) throw new Error('EIO: the disk failed');
      rm(file, options);
    });
    const writeSpy = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
      throw new Error('EROFS: the disk is read-only');
    });

    let result;
    try {
      result = prune(env, 'beta', '0B');
    } finally {
      rmSpy.mockRestore();
      writeSpy.mockRestore();
    }

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe(
      'prune refused: the notes could not be deleted: EIO: the disk failed, ' +
        'and these notes were deleted and could not be written back: tools/beta.md\n' +
        'Only the notes named were deleted; git can restore them.\n',
    );
    expect(exists(vaultDir, 'tools/beta.md')).toBe(false);
    expect(exists(vaultDir, 'clusters/0B.md')).toBe(true);
  });

  test('deletes a need note the snapshot no longer has', () => {
    const { vaultDir, env } = makeGitVault({ rows: [ALPHA, BETA] });
    resnapshot(env, { rows: [ALPHA, BETA], needs: [] });
    expect(runCli(['generate'], env).exitCode).toBe(0);

    const result = prune(env, 'N01');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(exists(vaultDir, 'needs/N01.md')).toBe(false);
  });

  test('refuses when its id is in the snapshot', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    expectRefused(vaultDir, env, '0B', 'its id 0B is in the matrix snapshot');
  });

  test('refuses when its body outside the generated block is not empty', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    edit(vaultDir, 'clusters/0B.md', (source) => `${source}\nWhy we split hosting out.\n`);
    const before = readTree(vaultDir);

    const result = prune(env, 'beta', '0B');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('clusters/0B.md is kept, because:\n  - its body outside the generated block is not empty');
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('refuses when another note links to it', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    expectRefused(vaultDir, env, '0B', '1 other note links to it: tools/beta.md');
  });
});

describe('prune with no id', () => {
  test('lists every note that qualifies, names why the others are kept, and deletes nothing', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    const before = readTree(vaultDir);

    const result = prune(env);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(
      '2 notes qualify for prune:\n  tools/beta.md (together with clusters/0B.md)\n  clusters/0B.md (together with tools/beta.md)\n',
    );
    expect(result.stdout).not.toContain('would refuse');
    expect(result.stdout).toContain('Nothing was deleted.');
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('names the condition that keeps each other note outside the snapshot', () => {
    const { vaultDir, env } = clusterLeftTheMatrix();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('status: catalogued', 'status: retired'));

    const result = prune(env);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('No note qualifies for prune.');
    expect(result.stdout).toContain('tools/beta.md: its status is retired, not catalogued');
    expect(result.stdout).toContain('clusters/0B.md: 1 other note links to it: tools/beta.md');
  });

  test('says so when no note qualifies', () => {
    const { env } = makeGitVault({ rows: [ALPHA, BETA] });

    const result = prune(env);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('No note qualifies for prune.');
  });
});

describe('prune and the move log', () => {
  test('writes nothing to the move log, and does not start one', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    expect(prune(env, 'beta').exitCode).toBe(0);
    expect(exists(vaultDir, 'log.md')).toBe(false);

    const second = betaLeftTheMatrix();
    const log = '# Move log\n\n- 2026-12-01 · [[alpha|Alpha]] · catalogued → implemented · ada · `path:/x`\n';
    writeNote(second.vaultDir, 'log.md', log);
    expect(prune(second.env, 'beta').exitCode).toBe(0);
    expect(readNote(second.vaultDir, 'log.md')).toBe(log);
  });
});

describe('prune called wrongly', () => {
  test('exits with 2 on a flag, and deletes nothing', () => {
    const { vaultDir, env } = betaLeftTheMatrix();
    const before = readTree(vaultDir);
    expect(prune(env, '--all').exitCode).toBe(2);
    expect(prune(env, 'beta', '-f').exitCode).toBe(2);
    expect(readTree(vaultDir)).toEqual(before);
  });
});
