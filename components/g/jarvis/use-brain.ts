'use client';

// The brain store's radial, as GET /api/brain answers it. Polled like the
// other routes (polled-route.ts): read when the panel mounts, again when the
// window regains focus and on the same slow interval, so a page added to the
// store shows without anything watching files.
import type { BrainAnswer } from '@/engine/routes/brain';
import { POLL_MS, polledRoute, usePolledRoute } from './polled-route';

export type BrainState = {
  /** The last answer read; null until the first. */
  brain: BrainAnswer | null;
  /** Why the last read failed; null when it did not. */
  error: string | null;
  reload: () => void;
};

const BRAIN = polledRoute<BrainAnswer>('/api/brain', 'brain', POLL_MS);

export function useBrain(): BrainState {
  const { data, error, reload } = usePolledRoute(BRAIN);
  return { brain: data, error, reload };
}
