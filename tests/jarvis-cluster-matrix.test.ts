// The Matrix section's grid (the Jarvis spec, stories 20 and 21): which
// clusters it shows, in what order, and what each cell says, read off the
// graph route's cluster relations. Pure data, so checked here as well as
// through the page.
import { describe, expect, test } from 'vitest';
import { clusterMatrix, type MatrixGraph } from '@/components/g/jarvis/cluster-matrix';
import { jarvisSettings } from '@/components/g/jarvis/settings';

type Counts = Partial<Record<'serves' | 'overlaps' | 'implements' | 'home' | 'replaces' | 'link', number>>;

function cluster(id: string, tier: string, label = `Cluster ${id}`) {
  return { id, kind: 'cluster' as const, label, tier };
}

function relation(a: string, b: string, counts: Counts) {
  return { a, b, counts: { serves: 0, overlaps: 0, implements: 0, home: 0, replaces: 0, link: 0, ...counts } };
}

/** Four clusters in matrix order 0A, 0B, 1A, 2A, with a tool node that is not a cluster. */
function graph(relations: ReturnType<typeof relation>[]): MatrixGraph {
  return {
    nodes: [cluster('0A', 'T0'), cluster('0B', 'T0'), { id: 'alpha', kind: 'tool', label: 'Alpha' }, cluster('1A', 'T1'), cluster('2A', 'T2')],
    clusterRelations: relations,
  };
}

const cellOf = (m: ReturnType<typeof clusterMatrix>, row: string, column: string) => {
  const r = m.rows.find((x) => x.cluster.id === row);
  return r?.cells[m.clusters.findIndex((c) => c.id === column)];
};

describe('a cell', () => {
  test("shows the relation's total and its non-zero per-kind counts, in the kinds' order", () => {
    const m = clusterMatrix(graph([relation('0A', '1A', { replaces: 1, serves: 2, overlaps: 1 })]));
    expect(cellOf(m, '0A', '1A')).toEqual({ kind: 'relation', total: 4, counts: [{ kind: 'serves', count: 2 }, { kind: 'overlaps', count: 1 }, { kind: 'replaces', count: 1 }] });
  });

  test('reads the same from either side: the relation has no direction', () => {
    const m = clusterMatrix(graph([relation('0A', '1A', { serves: 2 })]));
    expect(cellOf(m, '1A', '0A')).toEqual(cellOf(m, '0A', '1A'));
  });

  test('between two clusters with no cross-reference is empty, with a total of 0', () => {
    const m = clusterMatrix(graph([relation('0A', '1A', { serves: 2 })]));
    expect(cellOf(m, '0B', '2A')).toEqual({ kind: 'relation', total: 0, counts: [] });
  });

  test('on the diagonal is the cluster itself: a relation is between two clusters', () => {
    const m = clusterMatrix(graph([relation('0A', '1A', { serves: 2 })]));
    expect(cellOf(m, '0B', '0B')).toEqual({ kind: 'self' });
  });
});

describe('the clusters shown', () => {
  test('are every cluster in matrix order when no limit is given, tools left out', () => {
    const m = clusterMatrix(graph([]));
    expect(m.clusters.map((c) => c.id)).toEqual(['0A', '0B', '1A', '2A']);
    expect(m.rows.map((r) => r.cluster.id)).toEqual(['0A', '0B', '1A', '2A']);
    expect(m.clusters[2]).toEqual({ id: '1A', label: 'Cluster 1A', tier: 'T1' });
  });

  test('are the N most connected, by the total of every relation each is in, shown in matrix order', () => {
    // 2A: 3 + 4 = 7; 0B: 4; 1A: 3 + 1 = 4; 0A: 1.
    const m = clusterMatrix(graph([relation('1A', '2A', { serves: 3 }), relation('0B', '2A', { overlaps: 2, link: 2 }), relation('0A', '1A', { home: 1 })]), 3);
    expect(m.clusters.map((c) => c.id)).toEqual(['0B', '1A', '2A']);
  });

  test('break a tie in connections by matrix order', () => {
    // 0A, 0B, 1A and 2A each in one relation of 1.
    const m = clusterMatrix(graph([relation('1A', '2A', { serves: 1 }), relation('0A', '0B', { serves: 1 })]), 2);
    expect(m.clusters.map((c) => c.id)).toEqual(['0A', '0B']);
  });

  test('are every cluster when N is the count or more', () => {
    expect(clusterMatrix(graph([]), 12).clusters).toHaveLength(4);
  });

  test('say how many clusters there are in all', () => {
    expect(clusterMatrix(graph([]), 2).clusterCount).toBe(4);
  });
});

describe('the inline count, a setting', () => {
  test('is 12 by default', () => {
    expect(jarvisSettings({}).matrixInlineClusters).toBe(12);
  });

  test('is overridden by AGENTIC_OS_MATRIX_INLINE_CLUSTERS', () => {
    expect(jarvisSettings({ AGENTIC_OS_MATRIX_INLINE_CLUSTERS: ' 5 ' }).matrixInlineClusters).toBe(5);
  });

  test('keeps the default for a value that is not a whole number above 0', () => {
    for (const value of ['0', '-3', '2.5', 'twelve', '']) expect(jarvisSettings({ AGENTIC_OS_MATRIX_INLINE_CLUSTERS: value }).matrixInlineClusters).toBe(12);
  });
});
