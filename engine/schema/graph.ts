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

/**
 * Every edge kind: the six cross-references, and `similar`, which is not one.
 * A `similar` pair is inferred from two capability sentences, so it enters no
 * metric and no relation and is returned apart from the cross-references.
 */
export const EDGE_KINDS = [...CROSS_REFERENCE_KINDS, 'similar'] as const;

/** The five stack findings, in the order of the spec's table, which breaks a tie in their sort. */
export const STACK_FINDING_RULES = ['uncovered-need', 'single-tool-need', 'running-duplicates', 'bridge', 'possible-overlap'] as const;

/** The severities of a stack finding, the most severe first. */
export const SEVERITIES = ['high', 'medium', 'low'] as const;

/** What fixes a stack finding: a promote, a retire, or a change to the matrix. None asks for a note. */
export const FIXES = ['promote', 'retire', 'matrix'] as const;

export type NodeKind = (typeof NODE_KINDS)[number];
export type CrossReferenceKind = (typeof CROSS_REFERENCE_KINDS)[number];
export type EdgeKind = (typeof EDGE_KINDS)[number];
export type StackFindingRule = (typeof STACK_FINDING_RULES)[number];
export type Severity = (typeof SEVERITIES)[number];

const id = z.string().min(1);

/** The keys every node has: the bare matrix id or a free note's file name, the name, a sentence and the vault path. */
const nodeKeys = {
  id,
  label: z.string(),
  /** The capability sentence, the tier description, the cluster or need name, or a free note's title. */
  summary: z.string(),
  /** The note's path inside the vault, or null when the vault has no note for it. */
  note: z.string().nullable(),
  /**
   * The other nodes this one shares a cross-reference with, each counted once
   * however many cross-references join them, over the same graph as authority;
   * 0 on a kind that enters no metric.
   */
  degree: z.number().int().nonnegative(),
  /**
   * PageRank over the cross-references, undirected and unweighted, across the
   * whole catalogue whatever a tool's status; 0 on a kind that enters no metric.
   */
  authority: z.number(),
  /** Betweenness over the same graph: the shortest paths between other nodes that pass through this one, each pair once. */
  betweenness: z.number(),
  /** Whether removing this node splits the same graph. */
  articulation: z.boolean(),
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

/** Two tools whose capability sentences share distinctive vocabulary, `from` before `to` in id order. Not a cross-reference. */
export const similarEdgeSchema = z.strictObject({
  kind: z.literal('similar'),
  from: id,
  to: id,
  /** The terms the two sentences share. */
  evidence: z.string(),
  /** The TF-IDF cosine of the two sentences, from 0 to 1. */
  weight: z.number(),
});

/** One thing a stack finding is about: a need, a tool, or the tools of a group or a pair. */
const findingTargetSchema = z.strictObject({
  ids: z.array(id).min(1),
  /** The number or the fact that made it a target. */
  evidence: z.string(),
});

/** What the stack lacks or doubles up on: one per rule that holds, with its targets. Apart from the lint grade. */
export const stackFindingSchema = z.strictObject({
  rule: z.enum(STACK_FINDING_RULES),
  severity: z.enum(SEVERITIES),
  targets: z.array(findingTargetSchema).min(1),
  /** What fixes it: a promote, a retire or the matrix. */
  fixedBy: z.array(z.enum(FIXES)).min(1),
  /** The fix, in one sentence. */
  fix: z.string(),
});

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
  /** The `similar` pairs, strongest first. Off in the drawing by default. */
  similar: z.array(similarEdgeSchema),
  /** The stack findings, by severity and then by number of targets, most first; ties in rule order. */
  stackFindings: z.array(stackFindingSchema),
});

export type GraphNode = z.infer<typeof graphNodeSchema>;
export type GraphEdge = z.infer<typeof graphEdgeSchema>;
export type SimilarEdge = z.infer<typeof similarEdgeSchema>;
export type StackFinding = z.infer<typeof stackFindingSchema>;
export type Relation = z.infer<typeof relationSchema>;
export type KnowledgeGraph = z.infer<typeof knowledgeGraphSchema>;
