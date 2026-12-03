'use client';

// The knowledge graph, as GET /api/graph answers it, kept current by polling
// (polled-route.ts): read when the page opens, again when the window regains
// focus and on a slow interval. Every part of the page that reads the graph
// shares one request per poll. A refresh that fails keeps the last graph read
// and says it could not be refreshed.
import type { KnowledgeGraph } from '@/engine/schema/graph';
import { POLL_MS, polledRoute, usePolledRoute } from './polled-route';

/** How often the page reads the graph again while it is open. */
export const GRAPH_POLL_MS = POLL_MS;

export type GraphState = {
  /** The last graph read; null until the first answer. */
  graph: KnowledgeGraph | null;
  /** Why the last read failed; null when it did not. With a graph, that graph may be out of date. */
  error: string | null;
  reload: () => void;
};

const GRAPH = polledRoute<KnowledgeGraph>('/api/graph', 'graph', GRAPH_POLL_MS);

export function useGraph(): GraphState {
  const { data, error, reload } = usePolledRoute(GRAPH);
  return { graph: data, error, reload };
}
