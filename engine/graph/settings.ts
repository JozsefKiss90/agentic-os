// The knowledge graph's settings: the thresholds of the `similar` pairs and of
// the stack findings, each named here and nowhere else. The similarity
// thresholds start at FounderOS's values (lib/knowledge-index.ts and
// lib/knowledge-metrics.ts at commit e26392c); their first run against the
// real catalogue is recorded in docs/similar-first-run.md.
import type { SimilaritySettings } from './similarity';

export const GRAPH_SETTINGS: Readonly<{
  /** Which pairs of capability sentences are kept as `similar`. */
  similar: Readonly<SimilaritySettings>;
  /**
   * The similarity a `similar` pair must be above to be a possible overlap.
   * A second threshold the spec does not name: FounderOS's duplicate cut-off
   * (its near-duplicates finding, weight above 0.62), kept until the owner
   * confirms it.
   */
  possibleOverlapAbove: number;
  /** How many articulation points the bridge finding lists, those of highest betweenness. */
  bridges: number;
}> = {
  similar: { min: 0.34, minShared: 3, perDocument: 5 },
  possibleOverlapAbove: 0.62,
  bridges: 12,
};
