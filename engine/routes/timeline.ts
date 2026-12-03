// The timeline route's answer: the moves of the move log counted per month and
// stacked by tier, read through the read module and kept by its cache until
// the snapshot's matrix commit or the vault's file count or newest
// modification time moves. A move's tier is its tool's tier in the matrix. It
// reports and never changes anything.
import type { Env } from '../core/command-result';
import { byId } from '../core/order';
import { type Matrix, type Move, cachedOnVault, matrixSnapshotDir, parseMoveLog, readMoveLog, vaultDir } from '../read';
import type { RouteAnswer } from './answer';
import { readRouteSnapshot } from './snapshot';

/** A tier a move is counted under; id and name null for a tool the matrix lacks. */
export type TimelineTier = { id: string | null; name: string | null };

export type TimelineMonth = {
  /** YYYY-MM. */
  month: string;
  total: number;
  /** The moves of the month under each tier, in the order of `tiers`. */
  counts: number[];
};

export type Timeline = {
  /** Every tier of the snapshot in id order, then the no-tier entry when a move's tool is not in the matrix. */
  tiers: TimelineTier[];
  /** Every month from the first move's to the last's, a month with no move included, oldest first; empty when the log has no move. */
  months: TimelineMonth[];
  /** The moves counted. */
  moves: number;
  /** The list items of the log that do not read as a move, and so are not counted. */
  unreadable: number;
};

/** The month after a YYYY-MM. */
function nextMonth(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
}

/** The moves counted per month and tier, given each tool's tier. */
export function timelineOf(matrix: Matrix, moves: readonly Pick<Move, 'date' | 'toolId'>[], unreadable = 0): Timeline {
  const tierOf = new Map(matrix.tools.map((tool) => [tool.id, tool.tier]));
  const tiers: TimelineTier[] = [...matrix.tiers].sort(byId).map((tier) => ({ id: tier.id, name: tier.name }));
  const column = new Map(tiers.map((tier, index) => [tier.id as string, index]));
  const placed = moves.map((move) => ({ month: move.date.slice(0, 7), tier: tierOf.get(move.toolId) ?? null }));
  const noTier = placed.some((move) => move.tier === null || !column.has(move.tier));
  if (noTier) tiers.push({ id: null, name: null });

  const months: TimelineMonth[] = [];
  const sorted = placed.map((move) => move.month).sort();
  if (sorted.length > 0) {
    const last = sorted.at(-1) as string;
    for (let month = sorted[0] as string; month <= last; month = nextMonth(month)) months.push({ month, total: 0, counts: tiers.map(() => 0) });
  }
  const index = new Map(months.map((month, i) => [month.month, i]));
  for (const move of placed) {
    const month = months[index.get(move.month) as number] as TimelineMonth;
    const at = (move.tier === null ? undefined : column.get(move.tier)) ?? tiers.length - 1;
    month.counts[at] = (month.counts[at] ?? 0) + 1;
    month.total += 1;
  }
  return { tiers, months, moves: placed.length, unreadable };
}

/**
 * The timeline, or why it cannot be made: a snapshot that cannot be read or
 * fails matrix validation. A refusal is never kept, so a snapshot put right is
 * read on the next request.
 */
export function timelineAnswer(env: Env = process.env): RouteAnswer<Timeline> {
  const snapshotDir = matrixSnapshotDir(env);
  const vault = vaultDir(env);
  return cachedOnVault('timeline', snapshotDir, vault, () => build(snapshotDir, vault), (answer) => answer.status === 200);
}

function build(snapshotDir: string, vault: string): RouteAnswer<Timeline> {
  const snapshot = readRouteSnapshot(snapshotDir);
  if ('refusal' in snapshot) return snapshot.refusal;
  const log = readMoveLog(vault);
  const read = log === null ? { moves: [], unreadable: [] } : parseMoveLog(log);
  return { status: 200, body: timelineOf(snapshot.matrix, read.moves, read.unreadable.length) };
}
