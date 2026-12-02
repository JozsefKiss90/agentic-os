import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { matrixSnapshotDir, readMatrixSnapshot, readSnapshotRecord } from '@/engine/read/matrix-snapshot';
import { FIXTURE_INPUTS, makeRoadmapCheckout, makeTempDir, removeTempDirs } from './fixture-roadmap';

afterEach(removeTempDirs);

function takeSnapshot(): { snapshotDir: string; commit: string } {
  const { checkout, commit } = makeRoadmapCheckout();
  const snapshotDir = path.join(makeTempDir('repo'), 'matrix-snapshot');
  const result = runCli(['sync-matrix', '--from', checkout], { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir });
  expect(result.exitCode).toBe(0);
  return { snapshotDir, commit };
}

describe('reading the matrix snapshot', () => {
  test('gives the roadmap commit, its date and the text of the five inputs', () => {
    const { snapshotDir, commit } = takeSnapshot();

    const snapshot = readMatrixSnapshot(snapshotDir);

    expect(snapshot.roadmapCommit).toBe(commit);
    expect(Number.isNaN(Date.parse(snapshot.roadmapCommitDate))).toBe(false);
    expect(snapshot.inputs).toEqual({
      toolMatrix: FIXTURE_INPUTS['tool-matrix.csv'],
      clusters: FIXTURE_INPUTS['clusters.json'],
      needs: FIXTURE_INPUTS['needs.json'],
      overlaps: FIXTURE_INPUTS['overlaps.json'],
      vocabulary: FIXTURE_INPUTS['vocabulary.json'],
    });
  });

  test('says how to take a snapshot when there is none', () => {
    const empty = path.join(makeTempDir('repo'), 'matrix-snapshot');

    expect(readSnapshotRecord(empty)).toBeNull();
    expect(() => readMatrixSnapshot(empty)).toThrow(/sync-matrix --from/);
  });

  test('rejects a snapshot file that was edited by hand', () => {
    const { snapshotDir } = takeSnapshot();
    fs.appendFileSync(path.join(snapshotDir, 'tool-matrix.csv'), 'gamma,Gamma\n');

    expect(() => readMatrixSnapshot(snapshotDir)).toThrow(/tool-matrix\.csv.*not the file taken/s);
  });

  test('rejects a snapshot that lacks one of its files', () => {
    const { snapshotDir } = takeSnapshot();
    fs.rmSync(path.join(snapshotDir, 'needs.json'));

    expect(() => readMatrixSnapshot(snapshotDir)).toThrow(/lacks needs\.json/);
  });

  test('a test run is pointed away from the committed snapshot unless it says otherwise', () => {
    expect(matrixSnapshotDir()).toMatch(/does-not-exist$/);
    expect(fs.existsSync(matrixSnapshotDir())).toBe(false);
    expect(matrixSnapshotDir({})).toBe(path.resolve('matrix-snapshot'));
  });
});
