// The numbers of the top strip and the tier cards (the Jarvis spec, stories
// 2–9 and "What Jarvis shows for the three axes"), derived once from the
// summary and graph routes' answers. Either answer may still be on its way:
// a number that needs it is then null, and the page shows it as not read yet.
import type { StatusCounts, VaultSummary } from '@/engine/routes/summary';
import type { KnowledgeGraph } from '@/engine/schema/graph';
import { isTool } from './graph-facts';
import { type LiveReadings, readingsOf } from './reading';

/** What the in-attention slot says while no health route exists: never a count. */
export const NOT_CHECKED = 'not checked';

export type StripNumbers = {
  counts: StatusCounts | null;
  lint: VaultSummary['lint'] | null;
  /**
   * Needs no implemented tool serves: the targets of the graph route's
   * uncovered-need stack finding, 0 when the route reports none, so the strip
   * and the findings never disagree.
   */
  uncoveredNeeds: number | null;
  /** Tools with no cross-reference. */
  unlinked: number | null;
  /** The snapshot's matrix commit, from the summary or else the graph. */
  matrixCommit: string | null;
  inAttention: typeof NOT_CHECKED;
};

export function stripNumbers(summary: VaultSummary | null, graph: KnowledgeGraph | null): StripNumbers {
  const uncoveredNeeds = graph === null ? null : (graph.stackFindings.find((f) => f.rule === 'uncovered-need')?.targets.length ?? 0);
  return {
    counts: summary?.counts ?? null,
    lint: summary?.lint ?? null,
    uncoveredNeeds,
    unlinked: graph?.unlinked ?? null,
    matrixCommit: summary?.matrixCommit ?? graph?.matrixCommit ?? null,
    inAttention: NOT_CHECKED,
  };
}

/** The eight tiers, T0 to T7 left to right, whatever the snapshot holds. */
export const TIER_IDS = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

export type TierCard = {
  id: (typeof TIER_IDS)[number];
  /** The tier's name, from the summary or else the graph; null when neither has the tier. */
  name: string | null;
  /** null until the summary answers; zero counts for a tier it does not hold. */
  counts: StatusCounts | null;
  /** Whether the graph has the tier, so a click can focus it. */
  focusable: boolean;
  /** Whether any tool in the tier shows attention; never while no live readings exist. */
  attention: boolean;
};

const NO_COUNTS: StatusCounts = { catalogued: 0, implemented: 0, retired: 0 };

export function tierCards(summary: VaultSummary | null, graph: KnowledgeGraph | null, live: LiveReadings = null): TierCard[] {
  return TIER_IDS.map((id) => {
    const fromSummary = summary?.tiers.find((t) => t.id === id);
    const node = graph?.nodes.find((n) => n.kind === 'tier' && n.id === id);
    const attention = (graph?.nodes ?? []).some((n) => isTool(n) && n.tier === id && readingsOf(n, live).reading === 'attention');
    return {
      id,
      name: fromSummary?.name ?? node?.label ?? null,
      counts: summary === null ? null : (fromSummary?.counts ?? { ...NO_COUNTS }),
      focusable: node !== undefined,
      attention,
    };
  });
}
