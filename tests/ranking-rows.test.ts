// The Ranking section's rows (the Jarvis spec, "Metrics", story 24): every
// node of the graph route with its kind, tier, cluster, status, degree,
// authority, betweenness and days since its last move, and the table's sort.
// Pure data, so checked here as well as through the page.
import { describe, expect, test } from 'vitest';
import { nextRankingSort, rankingRows, sortAnnouncement, sortRanking, type RankingRow } from '@/components/g/jarvis/ranking-rows';
import type { GraphEdge, GraphNode, KnowledgeGraph } from '@/engine/schema/graph';

// The degree comes worked out from the graph route (tests/graph-route.test.ts checks how it is counted); the rows read it.
const metrics = (authority: number, betweenness = 0, degree = 0) => ({ degree, authority, betweenness, articulation: false });

const tool = (id: string, status: 'catalogued' | 'implemented' | 'retired' | null, days: number | null, authority: number, degree = 0): GraphNode => ({
  id,
  kind: 'tool',
  label: id.toUpperCase(),
  summary: '',
  note: `tools/${id}.md`,
  ...metrics(authority, 0, degree),
  tier: 'T0',
  cluster: '0A',
  status,
  presence: null,
  best_fit: false,
  decision_class: 'Core v1',
  roles: [],
  days,
});

function graph(nodes: GraphNode[], edges: GraphEdge[] = []): KnowledgeGraph {
  return { matrixCommit: 'abc', nodes, edges, clusterRelations: [], tierRelations: [], unlinked: 0, similar: [], stackFindings: [] };
}

const NODES: GraphNode[] = [
  { id: 'T0', kind: 'tier', label: 'Foundations', summary: '', note: null, ...metrics(0) },
  { id: '0A', kind: 'cluster', label: 'Models', summary: '', note: null, ...metrics(0.2, 1, 2), tier: 'T0', stream: '', roles: [] },
  { id: 'N01', kind: 'need', label: 'Plan', summary: '', note: null, ...metrics(0.1, 0, 2), tier: 'T0', cluster: '0A', phase: [] },
  tool('alpha', 'catalogued', null, 0.3, 4),
  tool('gamma', 'implemented', 12, 0.25, 1),
  { id: 'Idea', kind: 'note', label: 'An idea', summary: '', note: 'notes/Idea.md', ...metrics(0.05, 0, 1) },
];

const EDGES: GraphEdge[] = [
  { kind: 'serves', from: 'alpha', to: 'N01', evidence: '', best_fit: true },
  { kind: 'implements', from: 'alpha', to: '0A', evidence: '' },
  { kind: 'overlaps', from: 'alpha', to: 'gamma', evidence: '', group: 'pair' },
  { kind: 'replaces', from: 'gamma', to: 'alpha', evidence: '' },
  { kind: 'home', from: 'N01', to: '0A', evidence: '' },
  { kind: 'link', from: 'Idea', to: 'alpha', evidence: '' },
];

const byId = (rows: RankingRow[]) => new Map(rows.map((r) => [r.id, r]));

describe('the ranking rows', () => {
  test('hold every node of the graph, with its kind, place, status, degree, metrics and days', () => {
    const rows = byId(rankingRows(graph(NODES, EDGES)));
    expect([...rows.keys()].sort()).toEqual(['0A', 'Idea', 'N01', 'T0', 'alpha', 'gamma']);
    expect(rows.get('gamma')).toEqual({
      id: 'gamma',
      label: 'GAMMA',
      kind: 'tool',
      kindLabel: 'Tool',
      tier: 'T0',
      cluster: '0A',
      status: 'implemented',
      degree: 1,
      authority: 0.25,
      betweenness: 0,
      days: 12,
    });
  });

  test('leave days empty for a catalogued tool, and status and days empty for a node that is not a tool', () => {
    const rows = byId(rankingRows(graph(NODES, EDGES)));
    expect(rows.get('alpha')).toMatchObject({ status: 'catalogued', days: null, degree: 4 });
    expect(rows.get('N01')).toMatchObject({ kindLabel: 'Need', tier: 'T0', cluster: '0A', status: null, days: null, degree: 2 });
    expect(rows.get('T0')).toMatchObject({ kindLabel: 'Tier', tier: 'T0', cluster: null, degree: 0 });
    expect(rows.get('0A')).toMatchObject({ kindLabel: 'Cluster', tier: 'T0', cluster: '0A', degree: 2 });
    expect(rows.get('Idea')).toMatchObject({ kindLabel: 'Free note', tier: null, cluster: null, status: null, days: null, degree: 1 });
  });
});

const row = (id: string, over: Partial<RankingRow>): RankingRow => ({
  id,
  label: id,
  kind: 'tool',
  kindLabel: 'Tool',
  tier: 'T0',
  cluster: '0A',
  status: 'catalogued',
  degree: 0,
  authority: 0,
  betweenness: 0,
  days: null,
  ...over,
});

const ids = (rows: RankingRow[]) => rows.map((r) => r.id);

describe('the ranking sort', () => {
  const rows = [
    row('c', { authority: 0.2, days: 3 }),
    row('a', { authority: 0.5, days: null }),
    row('d', { authority: 0.2, days: 40 }),
    row('b', { authority: 0.1, days: 0 }),
  ];

  test('sorts a number column both ways, a tie broken by name whichever way', () => {
    expect(ids(sortRanking(rows, { key: 'authority', dir: 'desc' }))).toEqual(['a', 'c', 'd', 'b']);
    expect(ids(sortRanking(rows, { key: 'authority', dir: 'asc' }))).toEqual(['b', 'c', 'd', 'a']);
  });

  test('puts an empty value last both ways, and counts 0 days as a value', () => {
    expect(ids(sortRanking(rows, { key: 'days', dir: 'desc' }))).toEqual(['d', 'c', 'b', 'a']);
    expect(ids(sortRanking(rows, { key: 'days', dir: 'asc' }))).toEqual(['b', 'c', 'd', 'a']);
  });

  test('sorts a text column by its words, numbers in ids read as numbers', () => {
    const places = [row('x', { cluster: '10A' }), row('y', { cluster: '2A' }), row('z', { cluster: null }), row('w', { cluster: '2A' })];
    expect(ids(sortRanking(places, { key: 'cluster', dir: 'asc' }))).toEqual(['w', 'y', 'x', 'z']);
    expect(ids(sortRanking(places, { key: 'cluster', dir: 'desc' }))).toEqual(['x', 'w', 'y', 'z']);
  });

  test('sorts by name, and by id when two names are the same', () => {
    const named = [row('b2', { label: 'Beta' }), row('a1', { label: 'alpha' }), row('b1', { label: 'Beta' })];
    expect(ids(sortRanking(named, { key: 'label', dir: 'asc' }))).toEqual(['a1', 'b1', 'b2']);
    expect(ids(sortRanking(named, { key: 'label', dir: 'desc' }))).toEqual(['b1', 'b2', 'a1']);
  });

  test('leaves the rows it was given in their order', () => {
    const before = ids(rows);
    sortRanking(rows, { key: 'authority', dir: 'asc' });
    expect(ids(rows)).toEqual(before);
  });
});

describe('a column header', () => {
  test('sorts a number column highest first and a text column A to Z, and turns the sorted column round', () => {
    expect(nextRankingSort({ key: 'label', dir: 'asc' }, 'days')).toEqual({ key: 'days', dir: 'desc' });
    expect(nextRankingSort({ key: 'days', dir: 'desc' }, 'tier')).toEqual({ key: 'tier', dir: 'asc' });
    expect(nextRankingSort({ key: 'days', dir: 'desc' }, 'days')).toEqual({ key: 'days', dir: 'asc' });
    expect(nextRankingSort({ key: 'days', dir: 'asc' }, 'days')).toEqual({ key: 'days', dir: 'desc' });
  });

  test('says which column the table is sorted by and which way', () => {
    expect(sortAnnouncement({ key: 'authority', dir: 'desc' })).toBe('Sorted by Authority, highest first.');
    expect(sortAnnouncement({ key: 'days', dir: 'asc' })).toBe('Sorted by Days since last move, lowest first.');
    expect(sortAnnouncement({ key: 'label', dir: 'asc' })).toBe('Sorted by Name, A to Z.');
    expect(sortAnnouncement({ key: 'tier', dir: 'desc' })).toBe('Sorted by Tier, Z to A.');
  });
});
