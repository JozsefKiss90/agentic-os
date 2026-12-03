// The Knowledge Visualizer's graph, built in memory from the matrix snapshot and
// the vault as the read module gives them. It reads no database and no file
// times: a tool's days come from the `moved_on` its note holds.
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
} from '../schema/graph';
import type { FreeNote } from '../schema/free-note';
import { derivedPresence } from '../schema/presence';
import type { ToolNote } from '../schema/tool-note';
import { readWikilinks } from '../translate';

/** The graph with each tool's last move date, from which the answer works out its days. */
export type BuiltGraph = { graph: KnowledgeGraph; movedOn: ReadonlyMap<string, string> };

type ToolNode = Extract<GraphNode, { kind: 'tool' }>;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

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

function placeNodes(matrix: Matrix, vault: VaultView): GraphNode[] {
  const pathOf = (type: string, id: string) => vault.paths.get(`${type}:${id}`) ?? null;
  const clusterTier = new Map(matrix.clusters.map((cluster) => [cluster.id, cluster.tier]));
  return [
    ...matrix.tiers.map((tier): GraphNode => ({ id: tier.id, kind: 'tier', label: tier.name, summary: tier.description, note: pathOf('tier', tier.id) })),
    ...matrix.clusters.map(
      (cluster): GraphNode => ({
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
      (need): GraphNode => ({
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
function freeNoteNodes(vault: VaultView): GraphNode[] {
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
        edges.push({ kind: 'overlaps', from, to, evidence: `overlaps.json: group ${group}`, group });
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
 * the note itself, to the index or the move log, or to nothing makes none.
 */
function linkEdges(vault: VaultView, nodeIds: ReadonlySet<string>): GraphEdge[] {
  const byName = new Map<string, string>();
  const byPath = new Map<string, string>();
  for (const file of vault.files) {
    if (!nodeIds.has(file.id)) continue;
    if (!byName.has(file.id.toLowerCase())) byName.set(file.id.toLowerCase(), file.id);
    byPath.set(stem(file.path).toLowerCase(), file.id);
  }
  const edges: GraphEdge[] = [];
  for (const file of vault.files) {
    if (!nodeIds.has(file.id)) continue;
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

function noCounts(): Relation['counts'] {
  return Object.fromEntries(CROSS_REFERENCE_KINDS.map((kind) => [kind, 0])) as Relation['counts'];
}

/** The edges with their two ends in different places, counted per kind and pair of places. */
function relations(edges: readonly { kind: CrossReferenceKind; a: string | null; b: string | null }[]): Relation[] {
  const pairs = new Map<string, Relation>();
  for (const edge of edges) {
    if (edge.a === null || edge.b === null || edge.a === edge.b) continue;
    const [a, b] = [edge.a, edge.b].sort(compare) as [string, string];
    const key = `${a}\0${b}`;
    let relation = pairs.get(key);
    if (relation === undefined) {
      relation = { a, b, counts: noCounts() };
      pairs.set(key, relation);
    }
    relation.counts[edge.kind] += 1;
  }
  return [...pairs.values()].sort((x, y) => compare(x.a, y.a) || compare(x.b, y.b));
}

/** The relation between two tiers: the relations between their clusters, summed. */
function tierRelations(clusterRelations: Relation[], tierOf: (cluster: string) => string | null): Relation[] {
  const pairs = new Map<string, Relation>();
  for (const relation of clusterRelations) {
    const [ta, tb] = [tierOf(relation.a), tierOf(relation.b)];
    if (ta === null || tb === null || ta === tb) continue;
    const [a, b] = [ta, tb].sort(compare) as [string, string];
    const key = `${a}\0${b}`;
    let sum = pairs.get(key);
    if (sum === undefined) {
      sum = { a, b, counts: noCounts() };
      pairs.set(key, sum);
    }
    for (const kind of CROSS_REFERENCE_KINDS) sum.counts[kind] += relation.counts[kind];
  }
  return [...pairs.values()].sort((x, y) => compare(x.a, y.a) || compare(x.b, y.b));
}

/** The graph of the catalogue: nodes, cross-references, the relations between places and the unlinked count. */
export function buildGraph(matrix: Matrix, vaultDir: string, kindFamilies: ReadonlyMap<string, string>): BuiltGraph {
  const vault = readVault(vaultDir);
  const tools = toolNodes(matrix, vault, kindFamilies);
  const nodes: GraphNode[] = [...placeNodes(matrix, vault), ...tools.nodes, ...freeNoteNodes(vault)];
  const byId = new Map<string, GraphNode>();
  for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node);
  const nodeIds = new Set(byId.keys());
  const edges = [...typedEdges(matrix, vault, (id) => nodeIds.has(id)), ...linkEdges(vault, nodeIds)];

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

  const linked = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  return {
    graph: {
      matrixCommit: matrix.roadmapCommit,
      nodes,
      edges,
      clusterRelations,
      tierRelations: tierRelations(clusterRelations, tierOf),
      unlinked: tools.nodes.filter((node) => !linked.has(node.id)).length,
    },
    movedOn: tools.movedOn,
  };
}
