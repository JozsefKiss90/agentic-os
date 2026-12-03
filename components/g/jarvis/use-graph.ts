'use client';

// The knowledge graph, as GET /api/graph answers it. Fetched when the page
// opens and again when the window regains focus, so the page is current after
// a commit without anything watching files.
import { useCallback, useEffect, useState } from 'react';
import type { KnowledgeGraph } from '@/engine/schema/graph';

export type GraphState = { graph: KnowledgeGraph | null; error: string | null; reload: () => void };

export function useGraph(): GraphState {
  const [graph, setGraph] = useState<KnowledgeGraph | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    fetch('/api/graph', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : `the graph route answered ${response.status}`);
        setGraph(body as KnowledgeGraph);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  return { graph, error, reload };
}
