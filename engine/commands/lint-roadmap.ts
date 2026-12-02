// What `lint --roadmap <path>` adds: how far the matrix snapshot and the tool
// state file are behind a roadmap checkout, as findings. It reads the
// checkout's commit with git, never its working files, and writes nothing to it.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { count } from '../core/command-result';
import { git } from '../core/git';
import { toolStateEntries } from '../note/tool-state';
import { MATRIX_INPUTS, MATRIX_INPUT_KEYS, readSnapshotRecord } from '../read';
import { ROADMAP_TOOL_STATE_FILE, parseToolState, readToolNotes, readVaultCommit } from '../read/tool-state';
import type { ToolStateEntry } from '../schema/tool-state';
import { ROADMAP_INPUT_DIR } from './sync-matrix';

/** A roadmap checkout and the commit at its HEAD. */
export type RoadmapCheckout = { checkout: string; head: string };

type Report = { findings: { path: string; message: string }[] };

/** The checkout at `given`, or why it cannot be read. */
export function readRoadmapCheckout(given: string): RoadmapCheckout | { problem: string } {
  const toplevel = git(path.resolve(given), ['rev-parse', '--show-toplevel']);
  if (toplevel === null) return { problem: `--roadmap ${given} is not a git checkout` };
  const checkout = toplevel.toString('utf8').replace(/\n$/, '');
  const head = git(checkout, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (head === null) return { problem: `the roadmap checkout at ${checkout} has no commit yet` };
  return { checkout, head: head.toString('utf8').trim() };
}

function text(checkout: string, args: string[]): string | null {
  return git(checkout, args)?.toString('utf8').trim() ?? null;
}

/** The snapshot is behind when an input at the checkout's HEAD is not the file it took. */
function checkSnapshot({ checkout, head }: RoadmapCheckout, snapshotDir: string, report: Report): void {
  const record = readSnapshotRecord(snapshotDir);
  if (record === null) return; // lint reports a missing snapshot already
  const where = `${path.basename(snapshotDir)}/`;
  const differing = MATRIX_INPUT_KEYS.filter((key) => {
    const blob = git(checkout, ['cat-file', 'blob', `${head}:${ROADMAP_INPUT_DIR}/${MATRIX_INPUTS[key]}`]);
    return blob === null || createHash('sha256').update(blob).digest('hex') !== record.files[key].sha256;
  }).map((key) => MATRIX_INPUTS[key]);
  const snapshot = record.roadmapCommit;
  if (text(checkout, ['cat-file', '-t', `${snapshot}^{commit}`]) === null || text(checkout, ['merge-base', '--is-ancestor', snapshot, head]) === null) {
    report.findings.push({
      path: where,
      message: `the snapshot's roadmap commit ${snapshot} is not in the history of the roadmap checkout at ${head}, so how far behind it is cannot be told` +
        (differing.length > 0 ? `; ${differing.join(', ')} ${differing.length === 1 ? 'differs' : 'differ'}.` : '.'),
    });
    return;
  }
  if (differing.length === 0) return;
  const behind = Number(text(checkout, ['rev-list', '--count', `${snapshot}..${head}`]) ?? 0);
  const inputPaths = Object.values(MATRIX_INPUTS).map((name) => `${ROADMAP_INPUT_DIR}/${name}`);
  const changing = Number(text(checkout, ['rev-list', '--count', `${snapshot}..${head}`, '--', ...inputPaths]) ?? 0);
  report.findings.push({
    path: where,
    message:
      `the snapshot of roadmap commit ${snapshot} is ${count(behind, 'commit')} behind the roadmap checkout at ${head}; ` +
      `${changing} of them ${changing === 1 ? 'changes' : 'change'} the matrix inputs, and ${differing.join(', ')} ${differing.length === 1 ? 'differs' : 'differ'}. ` +
      'Take it again with sync-matrix.',
  });
}

function sameEntry(a: ToolStateEntry | undefined, b: ToolStateEntry | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The tool state file committed at the checkout's HEAD is behind when its
 * entries are not what `export-state` would write from the vault now. A file
 * that differs only in its vault commit lists the same state and is not behind.
 */
function checkToolState(
  { checkout, head }: RoadmapCheckout,
  vault: string,
  families: ReadonlyMap<string, string> | null,
  report: Report,
): void {
  const where = path.join(checkout, ROADMAP_TOOL_STATE_FILE);
  const rerun = `Run export-state --out ${where} and commit it there.`;
  if (families === null) {
    report.findings.push({ path: where, message: 'whether the tool state file is behind was not judged: the kind map cannot be read' });
    return;
  }
  const wanted = toolStateEntries(readToolNotes(vault), families);
  if ('problems' in wanted) {
    report.findings.push({ path: where, message: `whether the tool state file is behind was not judged: ${wanted.problems.join(' ')}` });
    return;
  }
  const holding = Object.keys(wanted.tools);
  const committed = git(checkout, ['cat-file', 'blob', `${head}:${ROADMAP_TOOL_STATE_FILE}`]);
  if (committed === null) {
    if (holding.length === 0) return; // no file means no tool holds state, which is true
    report.findings.push({
      path: where,
      message: `the roadmap checkout has no tool state file, and ${count(holding.length, 'tool')} ${holding.length === 1 ? 'holds' : 'hold'} state (${holding.join(', ')}). ${rerun}`,
    });
    return;
  }
  const parsed = parseToolState(committed.toString('utf8'));
  if ('problem' in parsed) {
    report.findings.push({ path: where, message: `the tool state file cannot be read: ${parsed.problem}. ${rerun}` });
    return;
  }
  const listed = parsed.state.tools;
  const ids = [...new Set([...holding, ...Object.keys(listed)])].sort();
  const differ = ids.filter((id) => !sameEntry(wanted.tools[id], listed[id]));
  if (differ.length === 0) return;
  const vaultCommit = readVaultCommit(vault) ?? 'with no commit';
  report.findings.push({
    path: where,
    message:
      `the tool state file of vault commit ${parsed.state.vault_commit} is behind the vault at ${vaultCommit}: ` +
      `${count(differ.length, 'tool')} ${differ.length === 1 ? 'differs' : 'differ'} (${differ.join(', ')}). ${rerun}`,
  });
}

/** Findings for how far the snapshot and the tool state file are behind the checkout. */
export function checkRoadmap(
  roadmap: RoadmapCheckout,
  snapshotDir: string,
  vault: string,
  kindFamilies: ReadonlyMap<string, string> | { problem: string } | null,
  report: Report,
): void {
  checkSnapshot(roadmap, snapshotDir, report);
  const families = kindFamilies === null || 'problem' in kindFamilies ? null : kindFamilies;
  checkToolState(roadmap, vault, families, report);
}
