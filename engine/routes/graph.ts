// The knowledge-graph route's answer: the Knowledge Visualizer's graph of the
// catalogue, built in memory through the read module and kept by its cache
// until the snapshot's matrix commit or the vault's file count or newest
// modification time moves. It reports and never changes anything.
import { today } from '../commands/move';
import type { Env } from '../core/command-result';
import { type BuiltGraph, buildGraph } from '../graph/build';
import { cachedOnVault, matrixSnapshotDir, readKindFamilies, readMatrix, vaultDir } from '../read';
import type { KnowledgeGraph } from '../schema/graph';
import type { RouteAnswer } from './answer';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from one YYYY-MM-DD to another. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * The graph, or why it cannot be made: a snapshot that cannot be read or fails
 * matrix validation. A refusal is never kept, so a snapshot put right is read
 * on the next request. Days since the last move are worked out on each request
 * from the cached graph, so the cache never holds yesterday's count.
 */
export function graphAnswer(env: Env = process.env): RouteAnswer<KnowledgeGraph> {
  const day = today(env);
  if (typeof day !== 'string') return { status: 500, body: { error: `Today cannot be read: ${day.problem}` } };
  const snapshotDir = matrixSnapshotDir(env);
  const vault = vaultDir(env);
  const built = cachedOnVault('graph', snapshotDir, vault, () => build(snapshotDir, vault), (answer) => 'graph' in answer);
  if (!('graph' in built)) return built;
  const { graph, movedOn } = built;
  const nodes = graph.nodes.map((node) => {
    const moved = node.kind === 'tool' ? movedOn.get(node.id) : undefined;
    return moved === undefined ? node : { ...node, days: daysBetween(moved, day) };
  });
  return { status: 200, body: { ...graph, nodes } };
}

function build(snapshotDir: string, vault: string): BuiltGraph | RouteAnswer<never> {
  let read: ReturnType<typeof readMatrix>;
  let kindFamilies: ReadonlyMap<string, string>;
  try {
    read = readMatrix(snapshotDir);
    kindFamilies = readKindFamilies(snapshotDir);
  } catch (error) {
    return { status: 500, body: { error: `The matrix snapshot cannot be read: ${(error as Error).message}` } };
  }
  if (!read.ok) {
    return {
      status: 500,
      body: { error: `The matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation.`, problems: read.problems },
    };
  }
  return buildGraph(read.matrix, vault, kindFamilies);
}
