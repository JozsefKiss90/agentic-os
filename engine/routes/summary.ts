// The summary route's answer: the counts of catalogued, implemented and retired
// for the vault and for each tier and cluster, the lint grade with its three
// counts, and the snapshot's matrix commit. It reports and never changes
// anything. Lint runs in this process without its two git checks (the move
// log against a base commit, and each move's commit author), so the route
// starts no process; the pre-commit hook and continuous integration run those.
import type { Env } from '../core/command-result';
import { lintVault } from '../commands/lint';
import {
  type Matrix,
  cachedOnVault,
  matrixSnapshotDir,
  readKindFamilies,
  readMatrix,
  readTypedNoteFiles,
  validateNote,
  vaultDir,
} from '../read';
import { TOOL_STATUSES, type ToolNote } from '../schema/tool-note';
import type { RouteAnswer } from './answer';

type Status = (typeof TOOL_STATUSES)[number];

export type StatusCounts = Record<Status, number>;

/** The grade of the worst thing lint reports: an error, a finding, work to do, or nothing. */
export type LintGrade = 'error' | 'finding' | 'to do' | 'clean';

export type VaultSummary = {
  /** The roadmap commit of the matrix snapshot. */
  matrixCommit: string;
  counts: StatusCounts;
  /** Every tier of the snapshot, and any tier a tool note names that the snapshot lacks, in id order. */
  tiers: { id: string; name: string | null; counts: StatusCounts }[];
  /** Every cluster of the snapshot, and any cluster a tool note names that the snapshot lacks, in id order. */
  clusters: { id: string; name: string | null; tier: string | null; counts: StatusCounts }[];
  /** The tool notes that fail their schema, so their status is not counted; lint reports them as errors. */
  uncounted: string[];
  lint: { grade: LintGrade; errors: number; findings: number; toDo: number };
};

function noCounts(): StatusCounts {
  return Object.fromEntries(TOOL_STATUSES.map((status) => [status, 0])) as StatusCounts;
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function grade(errors: number, findings: number, toDo: number): LintGrade {
  if (errors > 0) return 'error';
  if (findings > 0) return 'finding';
  return toDo > 0 ? 'to do' : 'clean';
}

/** The summary of a vault against the matrix it was generated from. */
export function summarise(matrix: Matrix, vault: string, kindFamilies: ReadonlyMap<string, string> | { problem: string }): VaultSummary {
  const total = noCounts();
  const tiers = new Map(matrix.tiers.map((tier) => [tier.id, { id: tier.id, name: tier.name as string | null, counts: noCounts() }]));
  const clusters = new Map(
    matrix.clusters.map((cluster) => [
      cluster.id,
      { id: cluster.id, name: cluster.name as string | null, tier: cluster.tier as string | null, counts: noCounts() },
    ]),
  );
  const uncounted: string[] = [];
  for (const file of readTypedNoteFiles(vault)) {
    if (file.type !== 'tool') continue;
    const validated = validateNote(file);
    if (!validated.ok) {
      uncounted.push(file.path);
      continue;
    }
    const note = validated.frontmatter as ToolNote;
    total[note.status] += 1;
    if (!tiers.has(note.tier)) tiers.set(note.tier, { id: note.tier, name: null, counts: noCounts() });
    if (!clusters.has(note.cluster)) clusters.set(note.cluster, { id: note.cluster, name: null, tier: null, counts: noCounts() });
    (tiers.get(note.tier) as { counts: StatusCounts }).counts[note.status] += 1;
    (clusters.get(note.cluster) as { counts: StatusCounts }).counts[note.status] += 1;
  }
  const report = lintVault(matrix, vault, { moveLogBase: null, partnersFile: null, kindFamilies });
  const [errors, findings, toDo] = [report.errors.length, report.findings.length, report.coreV1Catalogued.length];
  return {
    matrixCommit: matrix.roadmapCommit,
    counts: total,
    tiers: [...tiers.values()].sort(byId),
    clusters: [...clusters.values()].sort(byId),
    uncounted,
    lint: { grade: grade(errors, findings, toDo), errors, findings, toDo },
  };
}

/**
 * The vault summary, or why it cannot be made: a snapshot that cannot be read
 * or fails matrix validation. Built in memory and kept by the read module's
 * cache until the snapshot or the vault changes; a refusal is never kept, so a
 * snapshot put right is read on the next request.
 */
export function summaryAnswer(env: Env = process.env): RouteAnswer<VaultSummary> {
  const snapshotDir = matrixSnapshotDir(env);
  const vault = vaultDir(env);
  return cachedOnVault('summary', snapshotDir, vault, () => buildSummary(snapshotDir, vault), (answer) => answer.status === 200);
}

function buildSummary(snapshotDir: string, vault: string): RouteAnswer<VaultSummary> {
  let read: ReturnType<typeof readMatrix>;
  try {
    read = readMatrix(snapshotDir);
  } catch (error) {
    return { status: 500, body: { error: `The matrix snapshot cannot be read: ${(error as Error).message}` } };
  }
  if (!read.ok) {
    return {
      status: 500,
      body: { error: `The matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation.`, problems: read.problems },
    };
  }
  let kindFamilies: ReadonlyMap<string, string> | { problem: string };
  try {
    kindFamilies = readKindFamilies(snapshotDir);
  } catch (error) {
    kindFamilies = { problem: (error as Error).message };
  }
  return { status: 200, body: summarise(read.matrix, vault, kindFamilies) };
}
