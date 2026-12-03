'use client';

// The skills catalogue's listing, as GET /api/skills answers it. Polled like
// the other read-only routes (polled-route.ts): read when the catalogue
// mounts, again when the window regains focus and on the same slow interval,
// so a skill installed while the page is open shows without anything watching
// files. A refresh that fails keeps the last listing read and says why.
import type { SkillsListing } from '@/lib/skills-catalog';
import { POLL_MS, polledRoute, usePolledRoute } from './polled-route';

export type SkillsState = {
  /** The last listing read; null until the first answer. */
  listing: SkillsListing | null;
  /** Why the last read failed; null when it did not. */
  error: string | null;
  reload: () => void;
};

const SKILLS = polledRoute<SkillsListing>('/api/skills', 'skills', POLL_MS);

export function useSkills(): SkillsState {
  const { data, error, reload } = usePolledRoute(SKILLS);
  return { listing: data, error, reload };
}
