// The Ranking section's rows (the Jarvis spec, "Metrics", story 24): every
// node of the graph route with its kind, tier, cluster, status, degree,
// authority, betweenness and days since its last move, so a partner can find
// the most central or the most neglected tools. Read off the graph as the
// route gives it: the days come worked out from the move dates the tool notes
// hold, and empty for a catalogued tool.
import { NODE_KIND_REGISTRY } from '@/engine/graph/registry';
import type { KnowledgeGraph, NodeKind } from '@/engine/schema/graph';

export type RankingRow = {
  id: string;
  label: string;
  kind: NodeKind;
  /** The kind as a partner reads it, from the kind registry. */
  kindLabel: string;
  /** The tier the node sits in; a tier node's own id. Null for a free note. */
  tier: string | null;
  /** The cluster the node sits in; a cluster node's own id. Null for a tier and a free note. */
  cluster: string | null;
  /** A tool's status; null for any other kind, and for a tool whose note cannot be read. */
  status: string | null;
  /** The other nodes the node shares a cross-reference with, each counted once, as the metrics count them. */
  degree: number;
  authority: number;
  betweenness: number;
  /** Whole days since a tool's last move; null when catalogued and for any other kind. */
  days: number | null;
};

/** The distinct neighbours of each node over the cross-references, undirected, loops left out. */
function neighbours(graph: KnowledgeGraph): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (a: string, b: string) => {
    const set = out.get(a) ?? new Set<string>();
    set.add(b);
    out.set(a, set);
  };
  for (const edge of graph.edges) {
    if (edge.from === edge.to) continue;
    add(edge.from, edge.to);
    add(edge.to, edge.from);
  }
  return out;
}

/** One row per node of the graph, in the graph's order. */
export function rankingRows(graph: KnowledgeGraph): RankingRow[] {
  const near = neighbours(graph);
  return graph.nodes.map((node) => ({
    id: node.id,
    label: node.label,
    kind: node.kind,
    kindLabel: NODE_KIND_REGISTRY[node.kind].label,
    tier: node.kind === 'tier' ? node.id : node.kind === 'note' ? null : node.tier,
    cluster: node.kind === 'cluster' ? node.id : node.kind === 'tool' || node.kind === 'need' ? node.cluster : null,
    status: node.kind === 'tool' ? node.status : null,
    degree: near.get(node.id)?.size ?? 0,
    authority: node.authority,
    betweenness: node.betweenness,
    days: node.kind === 'tool' ? node.days : null,
  }));
}

/** The columns, in the table's order: what a partner reads, and whether it holds numbers. */
export const RANKING_COLUMNS = [
  { key: 'label', label: 'Name', numeric: false },
  { key: 'kind', label: 'Kind', numeric: false },
  { key: 'tier', label: 'Tier', numeric: false },
  { key: 'cluster', label: 'Cluster', numeric: false },
  { key: 'status', label: 'Status', numeric: false },
  { key: 'degree', label: 'Degree', numeric: true },
  { key: 'authority', label: 'Authority', numeric: true },
  { key: 'betweenness', label: 'Betweenness', numeric: true },
  { key: 'days', label: 'Days since last move', numeric: true },
] as const;

export type RankingKey = (typeof RANKING_COLUMNS)[number]['key'];
export type SortDir = 'asc' | 'desc';
export type RankingSort = { key: RankingKey; dir: SortDir };

/** The value a row is sorted by in a column; null is empty. */
function valueOf(row: RankingRow, key: RankingKey): string | number | null {
  return key === 'kind' ? row.kindLabel : row[key];
}

const text = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function compare(a: string | number, b: string | number): number {
  return typeof a === 'number' && typeof b === 'number' ? a - b : text.compare(String(a), String(b));
}

/**
 * The rows sorted by one column, as a new list. An empty value goes last
 * whichever way the column is sorted; a tie is broken by name and then by id,
 * both A to Z whichever way, so the order never depends on the order given.
 */
export function sortRanking(rows: readonly RankingRow[], sort: RankingSort): RankingRow[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = valueOf(a, sort.key);
    const vb = valueOf(b, sort.key);
    if (va === null || vb === null) {
      if (va !== vb) return va === null ? 1 : -1;
    } else {
      const c = sign * compare(va, vb);
      if (c !== 0) return c;
    }
    return text.compare(a.label, b.label) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
}

function column(key: RankingKey) {
  return RANKING_COLUMNS.find((c) => c.key === key) ?? RANKING_COLUMNS[0];
}

/** The sort after a press on a column's header: the sorted column turns round; another starts highest first for numbers, A to Z for text. */
export function nextRankingSort(current: RankingSort, key: RankingKey): RankingSort {
  if (current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: column(key).numeric ? 'desc' : 'asc' };
}

/** The sentence the status line reads out after a sort. */
export function sortAnnouncement(sort: RankingSort): string {
  const { label, numeric } = column(sort.key);
  const way = numeric ? (sort.dir === 'desc' ? 'highest first' : 'lowest first') : sort.dir === 'asc' ? 'A to Z' : 'Z to A';
  return `Sorted by ${label}, ${way}.`;
}
