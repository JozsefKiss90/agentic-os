'use client';

// Token burn, as GET /api/usage answers it. Polled like the graph
// (polled-route.ts), on focus and on the same slow interval; the route keeps
// its own 60-second cache, so a poll costs it a stat. A refresh that fails
// keeps the last answer read and says it could not be refreshed.
import type { Usage } from '@/engine/routes/usage';
import { POLL_MS, polledRoute, usePolledRoute } from './polled-route';

export type UsageState = {
  /** The last answer read; null until the first one. */
  usage: Usage | null;
  /** Why the last read failed; null when it did not. With an answer, that answer may be out of date. */
  error: string | null;
  reload: () => void;
};

const USAGE = polledRoute<Usage>('/api/usage', 'usage', POLL_MS);

export function useUsage(): UsageState {
  const { data, error, reload } = usePolledRoute(USAGE);
  return { usage: data, error, reload };
}
