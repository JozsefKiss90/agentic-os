// The one test that reads the snapshot committed in this repo. It reads no other
// checkout, so it runs in CI as it runs here.
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { readMatrixSnapshot } from '@/engine/read/matrix-snapshot';

const committedSnapshotDir = path.resolve(__dirname, '..', 'matrix-snapshot');

describe('the committed matrix snapshot', () => {
  test('is the five files its record describes, taken from one roadmap commit', () => {
    const snapshot = readMatrixSnapshot(committedSnapshotDir);

    expect(snapshot.roadmapCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(snapshot.inputs.toolMatrix.length).toBeGreaterThan(0);
    for (const key of ['clusters', 'needs', 'overlaps', 'vocabulary'] as const) {
      expect(() => JSON.parse(snapshot.inputs[key])).not.toThrow();
    }
  });
});
