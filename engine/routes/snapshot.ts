// The matrix snapshot as a route reads it: the checked matrix and the kind
// families, or the refusal every route gives for a snapshot that cannot be read
// or fails matrix validation. A vocabulary that cannot be read is not a
// refusal: its reason is passed on, for lint to report and the graph to leave
// presence to the notes.
import { type Matrix, readKindFamilies, readMatrix } from '../read';
import type { RouteAnswer } from './answer';

export type KindFamilies = ReadonlyMap<string, string> | { problem: string };

export type RouteSnapshot = { matrix: Matrix; kindFamilies: KindFamilies };

/** The snapshot's matrix and kind families, or the route's refusal. */
export function readRouteSnapshot(snapshotDir: string): RouteSnapshot | { refusal: RouteAnswer<never> } {
  let read: ReturnType<typeof readMatrix>;
  try {
    read = readMatrix(snapshotDir);
  } catch (error) {
    return { refusal: { status: 500, body: { error: `The matrix snapshot cannot be read: ${(error as Error).message}` } } };
  }
  if (!read.ok) {
    return {
      refusal: {
        status: 500,
        body: { error: `The matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation.`, problems: read.problems },
      },
    };
  }
  let kindFamilies: KindFamilies;
  try {
    kindFamilies = readKindFamilies(snapshotDir);
  } catch (error) {
    kindFamilies = { problem: (error as Error).message };
  }
  return { matrix: read.matrix, kindFamilies };
}
