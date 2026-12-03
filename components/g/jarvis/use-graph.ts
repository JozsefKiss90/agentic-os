'use client';

// The knowledge graph, as GET /api/graph answers it. Read when the page opens,
// again when the window regains focus and on a slow interval (the Jarvis
// spec, "Read-only routes"), so the page is current after a commit without
// anything watching files. A newer request supersedes an older one, whose
// answer is then dropped; a refresh that fails keeps the last graph read and
// says it could not be refreshed.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KnowledgeGraph } from '@/engine/schema/graph';

/** How often the page reads the graph again while it is open. */
export const GRAPH_POLL_MS = 60_000;

export type GraphState = {
  /** The last graph read; null until the first answer. */
  graph: KnowledgeGraph | null;
  /** Why the last read failed; null when it did not. With a graph, that graph may be out of date. */
  error: string | null;
  reload: () => void;
};

export function useGraph(): GraphState {
  const [graph, setGraph] = useState<KnowledgeGraph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    fetch('/api/graph', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : `the graph route answered ${response.status}`);
        return body as KnowledgeGraph;
      })
      .then(
        (answer) => {
          if (controller.signal.aborted) return;
          setGraph(answer);
          setError(null);
        },
        (e: Error) => {
          if (controller.signal.aborted) return;
          setError(e.message);
        },
      );
  }, []);

  useEffect(() => {
    reload();
    window.addEventListener('focus', reload);
    const timer = window.setInterval(reload, GRAPH_POLL_MS);
    return () => {
      window.removeEventListener('focus', reload);
      window.clearInterval(timer);
      // Unmounted: no answer still on its way is applied.
      inFlight.current?.abort();
    };
  }, [reload]);

  return { graph, error, reload };
}
