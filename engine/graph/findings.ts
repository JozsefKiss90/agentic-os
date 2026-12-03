// The stack findings: what the stack lacks or doubles up on, read from the
// graph. One finding per rule that holds, with its targets; a rule that does
// not hold gives none. They are apart from lint, which says where the vault
// disagrees with the matrix, and none of them asks a partner to write a note.
import { compareText, pairKey } from '../core/order';
import {
  type GraphEdge,
  type GraphNode,
  SEVERITIES,
  STACK_FINDING_RULES,
  type SimilarEdge,
  type StackFinding,
  type StackFindingRule,
} from '../schema/graph';
import { GRAPH_SETTINGS } from './settings';

type Target = StackFinding['targets'][number];

/** A `similar` pair with the terms its sentences share, strongest first. */
export type SimilarWithTerms = { edge: SimilarEdge; shared: string[] };

/** Each rule's severity and fix, as the spec's table gives them. */
const RULES: Readonly<Record<StackFindingRule, Pick<StackFinding, 'severity' | 'fixedBy' | 'fix'>>> = {
  'uncovered-need': {
    severity: 'high',
    fixedBy: ['promote', 'matrix'],
    fix: "Promote a tool that serves the need, or name the need in a tool's Needs cell in the matrix.",
  },
  'single-tool-need': { severity: 'medium', fixedBy: ['promote'], fix: 'Promote a second tool that serves the need.' },
  'running-duplicates': { severity: 'medium', fixedBy: ['retire'], fix: 'Retire the implemented tools of the group that double up.' },
  bridge: { severity: 'low', fixedBy: ['matrix'], fix: 'Add cross-references in the matrix, so the catalogue does not hang on this one.' },
  'possible-overlap': { severity: 'low', fixedBy: ['matrix'], fix: 'Give the pair an overlap group in the matrix, if they do the same job.' },
};

/**
 * A number in evidence text, rounded down to two places (whole when it is
 * whole), so it never reads as more than it is: a similarity just above the
 * possible-overlap cut-off of 0.62 reads 0.62, never 0.63.
 */
function twoPlacesDown(value: number): string {
  // The nudge keeps a float such as 0.29 * 100 = 28.999... from reading 0.28.
  return String(Math.floor(value * 100 + 1e-9) / 100);
}

/** Needs no implemented tool serves, and needs exactly one implemented tool serves; each in id order. */
function needTargets(nodes: readonly GraphNode[], edges: readonly GraphEdge[], implemented: ReadonlySet<string>): { uncovered: Target[]; single: Target[] } {
  const servers = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.kind === 'serves' && implemented.has(edge.from)) servers.set(edge.to, [...(servers.get(edge.to) ?? []), edge.from]);
  }
  const uncovered: Target[] = [];
  const single: Target[] = [];
  for (const node of nodes) {
    if (node.kind !== 'need') continue;
    const by = servers.get(node.id) ?? [];
    if (by.length === 0) uncovered.push({ ids: [node.id], evidence: 'served by no implemented tool' });
    if (by.length === 1) single.push({ ids: [node.id], evidence: `served by ${by[0]} alone` });
  }
  const order = (a: Target, b: Target) => compareText(a.ids[0] ?? '', b.ids[0] ?? '');
  return { uncovered: uncovered.sort(order), single: single.sort(order) };
}

/** Each overlap group with two or more implemented tools, by group name, its implemented tools in id order. */
function duplicateTargets(edges: readonly GraphEdge[], implemented: ReadonlySet<string>): Target[] {
  const groups = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.kind !== 'overlaps') continue;
    const members = groups.get(edge.group) ?? new Set<string>();
    for (const id of [edge.from, edge.to]) if (implemented.has(id)) members.add(id);
    groups.set(edge.group, members);
  }
  return [...groups]
    .filter(([, members]) => members.size >= 2)
    .sort(([a], [b]) => compareText(a, b))
    .map(([group, members]) => ({ ids: [...members].sort(compareText), evidence: `overlap group ${group}` }));
}

/** The articulation points of highest betweenness, ties in id order, as many as the setting allows. */
function bridgeTargets(nodes: readonly GraphNode[]): Target[] {
  return nodes
    .filter((node) => node.articulation)
    .sort((a, b) => b.betweenness - a.betweenness || compareText(a.id, b.id))
    .slice(0, GRAPH_SETTINGS.bridges)
    .map((node) => ({ ids: [node.id], evidence: `betweenness ${twoPlacesDown(node.betweenness)}` }));
}

/** The `similar` pairs above the threshold whose tools share no overlap group, strongest first. */
function overlapTargets(edges: readonly GraphEdge[], similar: readonly SimilarWithTerms[]): Target[] {
  const grouped = new Set<string>();
  for (const edge of edges) if (edge.kind === 'overlaps') grouped.add(pairKey(edge.from, edge.to));
  return similar
    .filter(({ edge }) => edge.weight > GRAPH_SETTINGS.possibleOverlapAbove && !grouped.has(pairKey(edge.from, edge.to)))
    .map(({ edge, shared }) => ({ ids: [edge.from, edge.to], evidence: `similarity ${twoPlacesDown(edge.weight)}: ${shared.join(', ')}` }));
}

/**
 * The stack findings, sorted by severity, then by number of targets, most
 * first, then in the order of the spec's table. A tool is implemented when its
 * note says so; catalogued and retired tools, and tools whose note cannot be
 * read, are not.
 */
export function stackFindings(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  similar: readonly SimilarWithTerms[],
): StackFinding[] {
  const implemented = new Set(nodes.filter((node) => node.kind === 'tool' && node.status === 'implemented').map((node) => node.id));
  const needs = needTargets(nodes, edges, implemented);
  const targets: Record<StackFindingRule, Target[]> = {
    'uncovered-need': needs.uncovered,
    'single-tool-need': needs.single,
    'running-duplicates': duplicateTargets(edges, implemented),
    bridge: bridgeTargets(nodes),
    'possible-overlap': overlapTargets(edges, similar),
  };
  const rank = (finding: StackFinding) => STACK_FINDING_RULES.indexOf(finding.rule);
  return STACK_FINDING_RULES.filter((rule) => targets[rule].length > 0)
    .map((rule): StackFinding => ({ rule, severity: RULES[rule].severity, targets: targets[rule], fixedBy: [...RULES[rule].fixedBy], fix: RULES[rule].fix }))
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || b.targets.length - a.targets.length || rank(a) - rank(b));
}
