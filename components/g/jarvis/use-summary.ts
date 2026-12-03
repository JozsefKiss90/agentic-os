'use client';

// The vault summary, as GET /api/summary answers it: the counts per vault and
// tier, the lint grade and the matrix commit. Polled like the graph
// (polled-route.ts), on focus and on the same slow interval.
import type { VaultSummary } from '@/engine/routes/summary';
import { POLL_MS, polledRoute, usePolledRoute } from './polled-route';

export type SummaryState = {
  /** The last summary read; null until the first answer. */
  summary: VaultSummary | null;
  /** Why the last read failed; null when it did not. With a summary, that summary may be out of date. */
  error: string | null;
  reload: () => void;
};

const SUMMARY = polledRoute<VaultSummary>('/api/summary', 'summary', POLL_MS);

export function useSummary(): SummaryState {
  const { data, error, reload } = usePolledRoute(SUMMARY);
  return { summary: data, error, reload };
}
