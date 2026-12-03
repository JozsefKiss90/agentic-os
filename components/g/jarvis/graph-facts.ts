// Facts the page reads off the graph in more than one place, computed once.
import type { GraphNode, KnowledgeGraph } from '@/engine/schema/graph';
import type { ToolNode } from './reading';

export const isTool = (node: GraphNode): node is ToolNode => node.kind === 'tool';

/** The needs an implemented tool serves. */
export function coveredNeeds(graph: KnowledgeGraph): Set<string> {
  const implemented = new Set(graph.nodes.filter((n) => isTool(n) && n.status === 'implemented').map((n) => n.id));
  return new Set(graph.edges.filter((e) => e.kind === 'serves' && implemented.has(e.from)).map((e) => e.to));
}

/** The tools that serve a need, the best fit first, then by name. */
export function servingTools(graph: KnowledgeGraph, need: string): { tool: ToolNode; bestFit: boolean }[] {
  const tools = new Map(graph.nodes.filter(isTool).map((t) => [t.id, t]));
  const out: { tool: ToolNode; bestFit: boolean }[] = [];
  for (const e of graph.edges) {
    if (e.kind !== 'serves' || e.to !== need) continue;
    const tool = tools.get(e.from);
    if (tool) out.push({ tool, bestFit: e.best_fit });
  }
  return out.sort((a, b) => Number(b.bestFit) - Number(a.bestFit) || a.tool.label.localeCompare(b.tool.label));
}
