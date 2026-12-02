// sync-matrix --from <roadmap checkout>: take the matrix snapshot.
//
// The five matrix inputs are read from the checkout's commit, not from its
// working files, and the command refuses a checkout with uncommitted changes, so
// the commit the snapshot records is always the commit its files came from.
// Everything is read and checked before the first byte is written.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CommandResult, Env } from '../command-result';
import {
  MATRIX_INPUTS,
  MATRIX_INPUT_KEYS,
  SNAPSHOT_RECORD_FILE,
  type MatrixInputKey,
  type SnapshotRecord,
  matrixSnapshotDir,
  readSnapshotFile,
  readSnapshotRecord,
  serialiseSnapshotRecord,
  sha256,
} from '../read/matrix-snapshot';

export const SYNC_MATRIX_USAGE = 'Usage: sync-matrix --from <roadmap checkout>';

/** The folder of a roadmap checkout that holds the matrix inputs. */
const ROADMAP_INPUT_DIR = 'tool-discovery';

/** How many changed paths a refusal lists before it only counts the rest. */
const LISTED_CHANGES = 10;

/** The matrix a run is about to take, before anything is written. */
export type IncomingMatrix = {
  roadmapCommit: string;
  roadmapCommitDate: string;
  inputs: Record<MatrixInputKey, Buffer>;
};

/**
 * A check on the incoming matrix that can refuse the run. It returns one line
 * per problem, or none.
 *
 * Seam for a later ticket: the spec's second refusal ("an incoming matrix that
 * lacks the id of any note that holds state") is one more entry in
 * INCOMING_CHECKS. It needs the vault, which does not exist yet, so nothing is
 * registered here.
 */
export type IncomingCheck = (incoming: IncomingMatrix) => string[];

const INCOMING_CHECKS: IncomingCheck[] = [];

function refuse(problem: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `sync-matrix refused: ${problem}\nNothing was copied.\n` };
}

function usage(problem: string): CommandResult {
  return { exitCode: 2, stdout: '', stderr: `sync-matrix: ${problem}\n${SYNC_MATRIX_USAGE}\n` };
}

/**
 * The variables that tie a git process to one repo: git's own list, as printed
 * by `git rev-parse --local-env-vars`. git sets them for hooks, for
 * `git rebase --exec` and for `!` aliases, and they win over `-C`.
 */
const GIT_REPO_ENV_VARS = [
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_CONFIG',
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_COUNT',
  'GIT_OBJECT_DIRECTORY',
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_GRAFT_FILE',
  'GIT_INDEX_FILE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE',
  'GIT_PREFIX',
  'GIT_SHALLOW_FILE',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
];

/**
 * The caller's environment without the variables that name a repo, so git reads
 * the checkout `-C` names and no other, also when the command runs inside a hook.
 */
function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
  for (const name of GIT_REPO_ENV_VARS) delete env[name];
  return env;
}

/** Runs git in the checkout; null when git exits non-zero. Never takes a lock there. */
function git(checkout: string, args: string[]): Buffer | null {
  try {
    return execFileSync('git', ['-C', checkout, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: gitEnv(),
      maxBuffer: 256 * 1024 * 1024,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('git is not installed or not on PATH');
    return null;
  }
}

function parseArgs(args: string[]): { from: string } | { problem: string } {
  if (args.length === 0) return { problem: 'it needs a roadmap checkout to copy from.' };
  if (args[0] !== '--from') return { problem: `it does not know "${args[0]}".` };
  if (args.length === 1 || args[1] === '') return { problem: '--from needs the path of a roadmap checkout.' };
  if (args.length > 2) return { problem: `it does not know "${args[2]}".` };
  return { from: args[1] as string };
}

type Write = { name: string; bytes: Buffer };

/**
 * Writes every file under a temporary name first and renames them into place
 * only once all of them are on disk, so a write that fails leaves the snapshot
 * as it was.
 */
function writeAll(dir: string, writes: Write[]): void {
  fs.mkdirSync(dir, { recursive: true });
  const staged: { temp: string; final: string }[] = [];
  try {
    for (const write of writes) {
      const temp = path.join(dir, `.${write.name}.sync-matrix-${process.pid}.tmp`);
      staged.push({ temp, final: path.join(dir, write.name) });
      fs.writeFileSync(temp, write.bytes);
    }
  } catch (error) {
    for (const { temp } of staged) fs.rmSync(temp, { force: true });
    throw error;
  }
  for (const { temp, final } of staged) fs.renameSync(temp, final);
}

export function syncMatrix(args: string[], env: Env = process.env): CommandResult {
  const parsed = parseArgs(args);
  if ('problem' in parsed) return usage(parsed.problem);

  const from = path.resolve(parsed.from);
  if (!fs.existsSync(from) || !fs.statSync(from).isDirectory()) {
    return refuse(`there is no folder at ${from}.`);
  }
  const toplevel = git(from, ['rev-parse', '--show-toplevel']);
  if (toplevel === null) return refuse(`${from} is not a git checkout.`);
  const checkout = toplevel.toString('utf8').replace(/\n$/, '');

  const head = git(checkout, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (head === null) return refuse(`the roadmap checkout at ${checkout} has no commit yet.`);
  const roadmapCommit = head.toString('utf8').trim();

  // Tracked changes, staged changes and untracked files all count: with any of
  // them the checkout is not the commit the snapshot would record.
  const status = git(checkout, ['status', '--porcelain', '--untracked-files=all']);
  if (status === null) return refuse(`git could not read the state of the checkout at ${checkout}.`);
  const changes = status
    .toString('utf8')
    .split('\n')
    .filter((line) => line.length > 0);
  if (changes.length > 0) {
    const listed = changes.slice(0, LISTED_CHANGES).map((line) => `  ${line}`);
    if (changes.length > LISTED_CHANGES) listed.push(`  and ${changes.length - LISTED_CHANGES} more`);
    return refuse(
      `the roadmap checkout at ${checkout} has uncommitted changes, so no commit describes its files:\n` +
        `${listed.join('\n')}\n` +
        'Commit or stash them, or take the snapshot from a clean worktree of the commit you want.',
    );
  }

  const commitDate = git(checkout, ['show', '-s', '--format=%cI', roadmapCommit]);
  if (commitDate === null) return refuse(`git could not read commit ${roadmapCommit} in ${checkout}.`);

  const inputs = {} as Record<MatrixInputKey, Buffer>;
  const missing: string[] = [];
  for (const key of MATRIX_INPUT_KEYS) {
    const inRepo = `${ROADMAP_INPUT_DIR}/${MATRIX_INPUTS[key]}`;
    const blob = git(checkout, ['cat-file', 'blob', `${roadmapCommit}:${inRepo}`]);
    if (blob === null) missing.push(inRepo);
    else inputs[key] = blob;
  }
  if (missing.length > 0) {
    return refuse(
      `roadmap commit ${roadmapCommit} lacks ${missing.length === 1 ? 'a matrix input' : 'matrix inputs'}:\n` +
        missing.map((name) => `  ${name}`).join('\n'),
    );
  }

  const incoming: IncomingMatrix = {
    roadmapCommit,
    roadmapCommitDate: commitDate.toString('utf8').trim(),
    inputs,
  };
  const problems = INCOMING_CHECKS.flatMap((check) => check(incoming));
  if (problems.length > 0) {
    return refuse(`the matrix at roadmap commit ${roadmapCommit} cannot be taken:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  }

  const snapshotDir = matrixSnapshotDir(env);
  let previous: SnapshotRecord | null;
  try {
    previous = readSnapshotRecord(snapshotDir);
  } catch (error) {
    return refuse(`the snapshot that is already there cannot be read. ${(error as Error).message}`);
  }

  const record: SnapshotRecord = {
    version: 1,
    roadmapCommit: incoming.roadmapCommit,
    roadmapCommitDate: incoming.roadmapCommitDate,
    files: Object.fromEntries(
      MATRIX_INPUT_KEYS.map((key) => [key, { name: MATRIX_INPUTS[key], sha256: sha256(inputs[key]) }]),
    ) as SnapshotRecord['files'],
  };
  const wanted: Write[] = [
    ...MATRIX_INPUT_KEYS.map((key) => ({ name: MATRIX_INPUTS[key], bytes: inputs[key] })),
    // The record goes last: it is renamed into place after the files it describes.
    { name: SNAPSHOT_RECORD_FILE, bytes: Buffer.from(serialiseSnapshotRecord(record), 'utf8') },
  ];
  // Only files whose bytes differ are written, so a second run from the same
  // commit touches nothing.
  const writes = wanted.filter((write) => {
    const current = readSnapshotFile(snapshotDir, write.name);
    return current === null || !current.equals(write.bytes);
  });

  const at = `roadmap commit ${incoming.roadmapCommit} (${incoming.roadmapCommitDate})`;
  if (writes.length === 0) {
    return {
      exitCode: 0,
      stdout: `The matrix snapshot in ${snapshotDir} is already at ${at}. Nothing changed.\n`,
      stderr: '',
    };
  }

  try {
    writeAll(snapshotDir, writes);
  } catch (error) {
    return refuse(`the snapshot could not be written to ${snapshotDir}: ${(error as Error).message}`);
  }

  const changedInputs = writes.filter((write) => write.name !== SNAPSHOT_RECORD_FILE).map((write) => write.name);
  const lines = [`Matrix snapshot taken from ${at}.`];
  if (previous !== null && previous.roadmapCommit !== incoming.roadmapCommit) {
    lines.push(`It replaces the snapshot of roadmap commit ${previous.roadmapCommit}.`);
  }
  lines.push(
    `5 files are in ${snapshotDir}; ${changedInputs.length} changed` +
      (changedInputs.length > 0 ? `: ${changedInputs.join(', ')}.` : '.'),
    'Nothing is committed for you: review the change and commit it.',
  );
  return { exitCode: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
}
