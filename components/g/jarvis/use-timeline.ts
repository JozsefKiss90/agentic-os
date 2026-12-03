'use client';

// The move timeline, as GET /api/timeline answers it. Polled like the graph
// (polled-route.ts): read when the Timeline section opens, again when the
// window regains focus and on the same slow interval, so a move made while the
// page is open shows without anything watching files. A refresh that fails
// keeps the last timeline read and says it could not be refreshed.
import type { Timeline } from '@/engine/routes/timeline';
import { POLL_MS, polledRoute, usePolledRoute } from './polled-route';

export type TimelineState = {
  /** The last timeline read; null until the first answer. */
  timeline: Timeline | null;
  /** Why the last read failed; null when it did not. With a timeline, that timeline may be out of date. */
  error: string | null;
  reload: () => void;
};

const TIMELINE = polledRoute<Timeline>('/api/timeline', 'timeline', POLL_MS);

export function useTimeline(): TimelineState {
  const { data, error, reload } = usePolledRoute(TIMELINE);
  return { timeline: data, error, reload };
}
