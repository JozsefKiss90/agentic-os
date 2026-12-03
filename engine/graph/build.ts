// The Knowledge Visualizer's graph, built in memory from the matrix snapshot and
// the vault as the read module gives them. It reads no database and no file
// times: a tool's days come from the `moved_on` its note holds.
import { compareText, zeroCounts } from '../core/order';
import {
  type Matrix,
  type TypedNoteFile,
  findGeneratedBlock,
  parseNote,
  readTypedNoteFiles,
  stem,
  validateNote,
} from '../read';
import {
  CROSS_REFERENCE_KINDS,
  type CrossReferenceKind,
  type GraphEdge,
  type GraphNode,
  type KnowledgeGraph,
  type Relation,
  type SimilarEdge,
} from '../schema/graph';
import type { FreeNote } from '../schema/free-note';
import { derivedPresence } from '../schema/presence';
import type { ToolNote } from '../schema/tool-note';
import { readWikilinks } from '../translate';
import { stackFindings } from './findings';
import { graphMetrics } from './metrics';
import { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY } from './registry';
import { GRAPH_SETTINGS } from './settings';
import { similarPairs } from './similarity';

/** The graph with each tool's last move date, from which the answer works out its days. */
export type BuiltGraph = { graph: KnowledgeGraph; movedOn: ReadonlyMap<string, string> };

/** Each kind of node in `T` without its three metrics. */
type WithoutMetrics<T> = T extends unknown ? Omit<T, 'authority' | 'betweenness' | 'articulation'> : never;

/** A node before its metrics are worked out. */
type PlainNode = WithoutMetrics<GraphNode>;

type ToolNode = Extract<PlainNode, { kind: 'tool' }>;

/** The vault's notes as the graph needs them: each by id and by type. */
type VaultView = {
  files: TypedNoteFile[];
  /** The path of each generated note, by type and id. */
  paths: Map<string, string>;
  tools: Map<string, ToolNote>;
};

function readVault(vault: string): VaultView {
  const files = readTypedNoteFiles(vault);
  const paths = new Map<string, string>();
  const tools = new Map<string, ToolNote>();
  for (const file of files) {
    const key = `${file.type}:${file.id}`;
    if (!paths.has(key)) paths.set(key, file.path);
    if (file.type !== 'tool' || tools.has(file.id)) continue;
    const validated = validateNote(file);
    if (validated.ok) tools.set(file.id, validated.frontmatter as ToolNote);
  }
  return { files, paths, tools };
}

function placeNodes(matrix: Matrix, vault: VaultView): PlainNode[] {
  const pathOf = (type: string, id: string) => vault.paths.get(`${type}:${id}`) ?? null;
  const clusterTier = new Map(matrix.clusters.map((cluster) => [cluster.id, cluster.tier]));
  return [
    ...matrix.tiers.map((tier): PlainNode => ({ id: tier.id, kind: 'tier', label: tier.name, summary: tier.description, note: pathOf('tier', tier.id) })),
    ...matrix.clusters.map(
      (cluster): PlainNode => ({
        id: cluster.id,
        kind: 'cluster',
        label: cluster.name,
        tier: cluster.tier,
        summary: cluster.name,
        stream: cluster.stream,
        roles: cluster.usedBy,
        note: pathOf('cluster', cluster.id),
      }),
    ),
    ...matrix.needs.map(
      (need): PlainNode => ({
        id: need.id,
        kind: 'need',
        label: need.name,
        tier: clusterTier.get(need.homeCluster) ?? '',
        cluster: need.homeCluster,
        summary: need.name,
        phase: need.phases,
        note: pathOf('need', need.id),
      }),
    ),
  ];
}

function toolNodes(matrix: Matrix, vault: VaultView, kindFamilies: ReadonlyMap<string, string>): { nodes: ToolNode[]; movedOn: Map<string, string> } {
  const movedOn = new Map<string, string>();
  const nodes = matrix.tools.map((tool): ToolNode => {
    const note = vault.tools.get(tool.id);
    if (note !== undefined && note.status !== 'catalogued' && note.moved_on !== undefined) movedOn.set(tool.id, note.moved_on);
    return {
      id: tool.id,
      kind: 'tool',
      label: tool.name,
      tier: tool.tier,
      cluster: tool.cluster,
      summary: tool.capability,
      status: note?.status ?? null,
      presence: note?.presence ?? derivedPresence(tool.kind, kindFamilies.get(tool.kind) ?? null),
      best_fit: tool.bestFit,
      decision_class: tool.decisionClass,
      roles: tool.usedBy,
      days: null,
      note: vault.paths.get(`tool:${tool.id}`) ?? null,
    };
  });
  return { nodes, movedOn };
}

/** Every free note, titled by its frontmatter, or by its file name when that cannot be read. */
function freeNoteNodes(vault: VaultView): PlainNode[] {
  return vault.files
    .filter((file) => file.type === 'note')
    .map((file) => {
      const validated = validateNote(file);
      const title = validated.ok ? (validated.frontmatter as FreeNote).title : file.id;
      return { id: file.id, kind: 'note', label: title, summary: title, note: file.path };
    });
}

/** The typed cross-references the snapshot and the tool notes state. */
function typedEdges(matrix: Matrix, vault: VaultView, has: (id: string) => boolean): GraphEdge[] {
  const edges: GraphEdge[] = [];
  for (const tool of matrix.tools) {
    for (const need of tool.needs) {
      if (has(need)) edges.push({ kind: 'serves', from: tool.id, to: need, evidence: `tool-matrix.csv: Needs of ${tool.id}`, best_fit: tool.bestFit });
    }
  }
  for (const [group, members] of Object.entries(matrix.overlaps)) {
    members.forEach((from, index) => {
      for (const to of members.slice(index + 1)) {
        if (has(from) && has(to)) edges.push({ kind: 'overlaps', from, to, evidence: `overlaps.json: group ${group}`, group });
      }
    });
  }
  for (const tool of matrix.tools) {
    for (const cluster of tool.implementsClusters) {
      if (has(cluster)) edges.push({ kind: 'implements', from: tool.id, to: cluster, evidence: `tool-matrix.csv: Implements cluster of ${tool.id}` });
    }
  }
  for (const need of matrix.needs) {
    if (has(need.homeCluster)) edges.push({ kind: 'home', from: need.id, to: need.homeCluster, evidence: `needs.json: home_cluster of ${need.id}` });
  }
  for (const tool of matrix.tools) {
    const by = vault.tools.get(tool.id)?.replaced_by;
    if (by !== undefined && by !== tool.id && has(by)) {
      edges.push({ kind: 'replaces', from: by, to: tool.id, evidence: `${vault.paths.get(`tool:${tool.id}`)}: replaced_by` });
    }
  }
  return edges;
}

/**
 * The note text whose wikilinks count: a free note whole, a generated note
 * without its generated block. A generated note whose block cannot be found
 * gives none, so a link the generator wrote is never counted; lint reports it.
 */
function linkedText(file: TypedNoteFile): string | null {
  if (file.type === 'note') return file.source;
  const parsed = parseNote(file.source);
  if (!parsed.ok) return null;
  const block = findGeneratedBlock(parsed.note);
  if (!block.ok) return null;
  return file.source.slice(0, block.block.start) + file.source.slice(block.block.end);
}

/**
 * A `link` for each note that a note's wikilinks outside the generated block
 * lead to, resolved as Obsidian resolves them (by file name or by path, with or
 * without `.md`, without regard to case). One edge per pair of notes; a link to
 * the note itself, to the index or the move log, to a note left out of the
 * graph, or to nothing makes none.
 */
function linkEdges(vault: VaultView, isNodeNote: (file: TypedNoteFile) => boolean): GraphEdge[] {
  const nodeFiles = vault.files.filter(isNodeNote);
  const byName = new Map<string, string>();
  const byPath = new Map<string, string>();
  for (const file of nodeFiles) {
    if (!byName.has(file.id.toLowerCase())) byName.set(file.id.toLowerCase(), file.id);
    byPath.set(stem(file.path).toLowerCase(), file.id);
  }
  const edges: GraphEdge[] = [];
  for (const file of nodeFiles) {
    const text = linkedText(file);
    if (text === null) continue;
    const seen = new Set<string>();
    for (const link of readWikilinks(text)) {
      const key = stem(link.target).toLowerCase();
      const to = (key.includes('/') ? byPath : byName).get(key);
      if (to === undefined || to === file.id || seen.has(to)) continue;
      seen.add(to);
      edges.push({ kind: 'link', from: file.id, to, evidence: file.path });
    }
  }
  return edges;
}

/** Counts per kind between pairs of places, each pair once whichever way round, in the order of the pair. */
function pairCounts(): { add(x: string, y: string, counts: Partial<Relation['counts']>): void; relations(): Relation[] } {
  const pairs = new Map<string, Relation>();
  return {
    add(x, y, counts) {
      const [a, b] = [x, y].sort(compareText) as [string, string];
      const key = `${a}\0${b}`;
      let relation = pairs.get(key);
      if (relation === undefined) {
        relation = { a, b, counts: zeroCounts(CROSS_REFERENCE_KINDS) };
        pairs.set(key, relation);
      }
      for (const kind of CROSS_REFERENCE_KINDS) relation.counts[kind] += counts[kind] ?? 0;
    },
    relations: () => [...pairs.values()].sort((x, y) => compareText(x.a, y.a) || compareText(x.b, y.b)),
  };
}

/** The edges with their two ends in different places, counted per kind and pair of places. */
function relations(edges: readonly { kind: CrossReferenceKind; a: string | null; b: string | null }[]): Relation[] {
  const pairs = pairCounts();
  for (const edge of edges) {
    if (edge.a !== null && edge.b !== null && edge.a !== edge.b) pairs.add(edge.a, edge.b, { [edge.kind]: 1 });
  }
  return pairs.relations();
}

/** The relation between two tiers: the relations between their clusters, summed. */
function tierRelations(clusterRelations: Relation[], tierOf: (cluster: string) => string | null): Relation[] {
  const pairs = pairCounts();
  for (const relation of clusterRelations) {
    const [a, b] = [tierOf(relation.a), tierOf(relation.b)];
    if (a !== null && b !== null && a !== b) pairs.add(a, b, relation.counts);
  }
  return pairs.relations();
}

/**
 * Each node with its authority, betweenness and whether it is an articulation
 * point, over the nodes and edges of the kinds the registry lets into the
 * metrics: every node but the tiers, whatever a tool's status, and the six
 * cross-references, undirected and unweighted. A node of a kind left out (a
 * tier) gets 0, 0 and false. A promote changes no edge, so it changes no metric.
 */
function withMetrics(nodes: readonly PlainNode[], edges: readonly GraphEdge[]): GraphNode[] {
  const counted = nodes.filter((node) => NODE_KIND_REGISTRY[node.kind].metrics).map((node) => node.id);
  const metrics = graphMetrics(counted, edges.filter((edge) => EDGE_KIND_REGISTRY[edge.kind].metrics));
  return nodes.map((node) => ({ ...node, ...(metrics.get(node.id) ?? { authority: 0, betweenness: 0, articulation: false }) }) as GraphNode);
}

/** The `similar` pairs of the tools' capability sentences, across the whole catalogue, with the terms each shares. */
function similarEdges(nodes: readonly GraphNode[]): { edge: SimilarEdge; shared: string[] }[] {
  const docs = nodes.filter((node) => node.kind === 'tool').map((node) => ({ id: node.id, text: node.summary }));
  return similarPairs(docs, GRAPH_SETTINGS.similar).map(({ a, b, score, shared }) => {
    // FounderOS names the first six shared terms.
    const named = shared.slice(0, 6);
    return { edge: { kind: 'similar', from: a, to: b, evidence: `capability sentences share: ${named.join(', ')}`, weight: score }, shared: named };
  });
}

/** The graph of the catalogue: nodes, cross-references, the relations between places and the unlinked count. */
export function buildGraph(matrix: Matrix, vaultDir: string, kindFamilies: ReadonlyMap<string, string>): BuiltGraph {
  const vault = readVault(vaultDir);
  const tools = toolNodes(matrix, vault, kindFamilies);
  // Each id once, the first in this order kept: tiers, clusters, needs, tools,
  // then free notes, compared without regard to case as lint compares ids. A
  // free note named like a matrix id is left out; lint reports it as an error.
  const taken = new Set<string>();
  const plainNodes: PlainNode[] = [];
  for (const node of [...placeNodes(matrix, vault), ...tools.nodes, ...freeNoteNodes(vault)]) {
    if (taken.has(node.id.toLowerCase())) continue;
    taken.add(node.id.toLowerCase());
    plainNodes.push(node);
  }
  const byId = new Map(plainNodes.map((node) => [node.id, node]));
  const isNodeNote = (file: TypedNoteFile): boolean => byId.get(file.id)?.note === file.path;
  const edges = [...typedEdges(matrix, vault, (id) => byId.has(id)), ...linkEdges(vault, isNodeNote)];

  const clusterOf = (id: string): string | null => {
    const node = byId.get(id);
    if (node === undefined) return null;
    if (node.kind === 'cluster') return node.id;
    return 'cluster' in node ? node.cluster : null;
  };
  const clusterRelations = relations(edges.map((edge) => ({ kind: edge.kind, a: clusterOf(edge.from), b: clusterOf(edge.to) })));
  const tierOf = (cluster: string): string | null => {
    const node = byId.get(cluster);
    return node !== undefined && node.kind === 'cluster' ? node.tier : null;
  };

  const nodes = withMetrics(plainNodes, edges);
  const similar = similarEdges(nodes);
  const linked = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  return {
    graph: {
      matrixCommit: matrix.roadmapCommit,
      nodes,
      edges,
      clusterRelations,
      tierRelations: tierRelations(clusterRelations, tierOf),
      unlinked: nodes.filter((node) => node.kind === 'tool' && !linked.has(node.id)).length,
      similar: similar.map(({ edge }) => edge),
      stackFindings: stackFindings(nodes, edges, similar),
    },
    movedOn: tools.movedOn,
  };
}
