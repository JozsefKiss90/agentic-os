// The Knowledge Visualizer's graph: the single declaration of its node and edge
// shapes, as the knowledge-graph route returns them. Jarvis and any tool
// outside TypeScript read the graph through this schema (exported as JSON
// Schema with the note schemas).
//
// It is add-only, as the note schemas are: a key or a kind is added, never
// renamed or removed. A key that is not declared is rejected.
import { z } from 'zod';
import { PRESENCES } from './presence';
import { TOOL_STATUSES } from './tool-note';

/** The five node kinds. A role, a value stream and a phase are fields, not nodes. */
export const NODE_KINDS = ['tier', 'cluster', 'tool', 'need', 'note'] as const;

/** The six cross-reference kinds. Membership in a cluster or a tier is a field, never one of these. */
export const CROSS_REFERENCE_KINDS = ['serves', 'overlaps', 'implements', 'home', 'replaces', 'link'] as const;

export type NodeKind = (typeof NODE_KINDS)[number];
export type CrossReferenceKind = (typeof CROSS_REFERENCE_KINDS)[number];

const id = z.string().min(1);

/** The keys every node has: the bare matrix id or a free note's file name, the name, a sentence and the vault path. */
const nodeKeys = {
  id,
  label: z.string(),
  /** The capability sentence, the tier description, the cluster or need name, or a free note's title. */
  summary: z.string(),
  /** The note's path inside the vault, or null when the vault has no note for it. */
  note: z.string().nullable(),
};

const tierNode = z.strictObject({ ...nodeKeys, kind: z.literal('tier') });

const clusterNode = z.strictObject({
  ...nodeKeys,
  kind: z.literal('cluster'),
  tier: id,
  stream: z.string(),
  roles: z.array(z.string()),
});

const toolNode = z.strictObject({
  ...nodeKeys,
  kind: z.literal('tool'),
  tier: id,
  cluster: id,
  /** From the tool note; null when the note is missing or fails its schema, which lint reports. */
  status: z.enum(TOOL_STATUSES).nullable(),
  /** The note's override, or else what the kind family gives; null when neither says. */
  presence: z.enum(PRESENCES).nullable(),
  best_fit: z.boolean(),
  decision_class: z.string(),
  roles: z.array(z.string()),
  /** Whole days since the last move; null when catalogued. */
  days: z.number().int().nullable(),
});

/** A need sits in its home cluster and takes that cluster's tier. */
const needNode = z.strictObject({
  ...nodeKeys,
  kind: z.literal('need'),
  tier: id,
  cluster: id,
  phase: z.array(z.string()),
});

/** A free note: no tier and no cluster. */
const noteNode = z.strictObject({ ...nodeKeys, kind: z.literal('note') });

export const graphNodeSchema = z.discriminatedUnion('kind', [tierNode, clusterNode, toolNode, needNode, noteNode]);

/** The keys every edge has. Direction is stored; metrics and drawing treat an edge as undirected. */
const edgeKeys = {
  from: id,
  to: id,
  /** The matrix column or the note the edge was read from. */
  evidence: z.string(),
};

export const graphEdgeSchema = z.discriminatedUnion('kind', [
  /** tool → need, from the `Needs` column. */
  z.strictObject({ ...edgeKeys, kind: z.literal('serves'), best_fit: z.boolean() }),
  /** tool ↔ tool, from an overlap group. */
  z.strictObject({ ...edgeKeys, kind: z.literal('overlaps'), group: z.string() }),
  /** tool → cluster, from the `Implements cluster` column. */
  z.strictObject({ ...edgeKeys, kind: z.literal('implements') }),
  /** need → cluster, its home cluster. */
  z.strictObject({ ...edgeKeys, kind: z.literal('home') }),
  /** tool → tool: the tool named in `replaced_by` replaces the tool whose note names it. */
  z.strictObject({ ...edgeKeys, kind: z.literal('replaces') }),
  /** note → note: a wikilink outside the generated block. */
  z.strictObject({ ...edgeKeys, kind: z.literal('link') }),
]);

/** The cross-references with one end in each of two places, counted per kind. */
const relationSchema = z.strictObject({
  a: id,
  b: id,
  counts: z.strictObject(Object.fromEntries(CROSS_REFERENCE_KINDS.map((kind) => [kind, z.number().int()])) as Record<CrossReferenceKind, z.ZodNumber>),
});

export const knowledgeGraphSchema = z.strictObject({
  /** The roadmap commit of the matrix snapshot. */
  matrixCommit: z.string(),
  nodes: z.array(graphNodeSchema),
  edges: z.array(graphEdgeSchema),
  /** Between two clusters; computed on request from the edges, never stored. */
  clusterRelations: z.array(relationSchema),
  /** Between two tiers: the cluster relations summed one level up. */
  tierRelations: z.array(relationSchema),
  /** The number of tools with no cross-reference. */
  unlinked: z.number().int(),
});

export type GraphNode = z.infer<typeof graphNodeSchema>;
export type GraphEdge = z.infer<typeof graphEdgeSchema>;
export type Relation = z.infer<typeof relationSchema>;
export type KnowledgeGraph = z.infer<typeof knowledgeGraphSchema>;
