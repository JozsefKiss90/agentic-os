// The Matrix section's grid, read off the graph route (the Jarvis spec, the
// cluster relation under "Knowledge Visualizer graph", stories 20 and 21): the
// clusters it shows and, for each pair, the relation's total and its per-kind
// counts. The route already counts the relation per pair of clusters; this
// only chooses, orders and lays it out.
import { pairKey } from '@/engine/core/order';
import { CROSS_REFERENCE_KINDS, type CrossReferenceKind, type KnowledgeGraph } from '@/engine/schema/graph';

/** What the grid reads from the graph: the cluster nodes and the relations between clusters. */
export type MatrixGraph = {
  nodes: readonly ({ id: string; label: string } & ({ kind: 'cluster'; tier: string } | { kind: Exclude<KnowledgeGraph['nodes'][number]['kind'], 'cluster'> }))[];
  clusterRelations: KnowledgeGraph['clusterRelations'];
};

export type MatrixCluster = { id: string; label: string; tier: string };

/** A cell: the relation between its row's and its column's cluster, or the cluster itself on the diagonal. */
export type MatrixCell = { kind: 'relation'; total: number; counts: { kind: CrossReferenceKind; count: number }[] } | { kind: 'self' };

export type MatrixRow = { cluster: MatrixCluster; cells: MatrixCell[] };

export type ClusterMatrix = {
  /** The clusters shown, in matrix order: the columns, and the rows in the same order. */
  clusters: MatrixCluster[];
  rows: MatrixRow[];
  /** How many clusters the graph has in all. */
  clusterCount: number;
};

/**
 * The grid of the `limit` most connected clusters, every cluster when no limit
 * is given. A cluster's connection is the total of every relation it is in;
 * a tie goes to the cluster earlier in matrix order. The clusters chosen are
 * shown in matrix order, so the inline grid and the full one read the same way.
 */
export function clusterMatrix(graph: MatrixGraph, limit?: number): ClusterMatrix {
  const all: MatrixCluster[] = [];
  for (const node of graph.nodes) if (node.kind === 'cluster') all.push({ id: node.id, label: node.label, tier: node.tier });

  const relations = new Map<string, Record<CrossReferenceKind, number>>();
  const connection = new Map<string, number>();
  for (const { a, b, counts } of graph.clusterRelations) {
    relations.set(pairKey(a, b), counts);
    const total = sum(counts);
    connection.set(a, (connection.get(a) ?? 0) + total);
    connection.set(b, (connection.get(b) ?? 0) + total);
  }

  let clusters = all;
  if (limit !== undefined && limit < all.length) {
    const order = new Map(all.map((c, i) => [c.id, i]));
    const index = (id: string) => order.get(id) ?? 0;
    const chosen = new Set(
      [...all]
        .sort((x, y) => (connection.get(y.id) ?? 0) - (connection.get(x.id) ?? 0) || index(x.id) - index(y.id))
        .slice(0, Math.max(0, limit))
        .map((c) => c.id),
    );
    clusters = all.filter((c) => chosen.has(c.id));
  }

  const cell = (row: string, column: string): MatrixCell => {
    if (row === column) return { kind: 'self' };
    const counts = relations.get(pairKey(row, column));
    if (counts === undefined) return { kind: 'relation', total: 0, counts: [] };
    return { kind: 'relation', total: sum(counts), counts: CROSS_REFERENCE_KINDS.filter((k) => counts[k] > 0).map((k) => ({ kind: k, count: counts[k] })) };
  };

  return {
    clusters,
    rows: clusters.map((row) => ({ cluster: row, cells: clusters.map((column) => cell(row.id, column.id)) })),
    clusterCount: all.length,
  };
}

function sum(counts: Record<CrossReferenceKind, number>): number {
  return CROSS_REFERENCE_KINDS.reduce((n, k) => n + counts[k], 0);
}
