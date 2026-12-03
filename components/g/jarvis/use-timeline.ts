'use client';

// The move timeline, as GET /api/timeline answers it. Read when the Timeline
// section opens, again when the window regains focus and on the graph's slow
// interval, so a move made while the page is open shows without anything
// watching files. A newer request supersedes an older one; a refresh that
// fails keeps the last timeline read and says it could not be refreshed.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Timeline } from '@/engine/routes/timeline';
import { GRAPH_POLL_MS } from './use-graph';

export type TimelineState = {
  /** The last timeline read; null until the first answer. */
  timeline: Timeline | null;
  /** Why the last read failed; null when it did not. */
  error: string | null;
  reload: () => void;
};

export function useTimeline(): TimelineState {
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    fetch('/api/timeline', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : `the timeline route answered ${response.status}`);
        return body as Timeline;
      })
      .then(
        (answer) => {
          if (controller.signal.aborted) return;
          setTimeline(answer);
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
      inFlight.current?.abort();
    };
  }, [reload]);

  return { timeline, error, reload };
}
