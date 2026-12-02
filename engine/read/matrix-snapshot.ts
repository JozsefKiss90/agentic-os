// The read module's view of the matrix snapshot. Every read of the snapshot goes
// through here: nothing else in the repo knows where it lives or what its files
// are called, so a derived index can replace this later.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/** The five matrix inputs, by the name they have in the roadmap repo's tool-discovery folder. */
export const MATRIX_INPUTS = {
  toolMatrix: 'tool-matrix.csv',
  clusters: 'clusters.json',
  needs: 'needs.json',
  overlaps: 'overlaps.json',
  vocabulary: 'vocabulary.json',
} as const;

export type MatrixInputKey = keyof typeof MATRIX_INPUTS;

export const MATRIX_INPUT_KEYS = Object.keys(MATRIX_INPUTS) as MatrixInputKey[];

/** The file that says which roadmap commit the snapshot was taken from. */
export const SNAPSHOT_RECORD_FILE = 'snapshot.json';

const SNAPSHOT_DIR_ENV = 'AGENTIC_OS_MATRIX_SNAPSHOT_DIR';
const DEFAULT_SNAPSHOT_DIR = 'matrix-snapshot';

export const snapshotRecordSchema = z.strictObject({
  version: z.literal(1),
  roadmapCommit: z.string().regex(/^[0-9a-f]{40,64}$/),
  roadmapCommitDate: z.string().min(1),
  files: z.strictObject({
    toolMatrix: z.strictObject({ name: z.literal(MATRIX_INPUTS.toolMatrix), sha256: z.string() }),
    clusters: z.strictObject({ name: z.literal(MATRIX_INPUTS.clusters), sha256: z.string() }),
    needs: z.strictObject({ name: z.literal(MATRIX_INPUTS.needs), sha256: z.string() }),
    overlaps: z.strictObject({ name: z.literal(MATRIX_INPUTS.overlaps), sha256: z.string() }),
    vocabulary: z.strictObject({ name: z.literal(MATRIX_INPUTS.vocabulary), sha256: z.string() }),
  }),
});

export type SnapshotRecord = z.infer<typeof snapshotRecordSchema>;

export type MatrixSnapshot = {
  /** The roadmap commit the five inputs were taken from. */
  roadmapCommit: string;
  /** That commit's date, ISO 8601. */
  roadmapCommitDate: string;
  /** The text of each input, exactly as committed in the roadmap repo. */
  inputs: Record<MatrixInputKey, string>;
};

/**
 * Where the snapshot lives. Commands are run from the repo root, so the default
 * is relative to the working folder; the environment variable lets a test or a
 * second checkout point somewhere else.
 */
export function matrixSnapshotDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const override = env[SNAPSHOT_DIR_ENV];
  return path.resolve(override && override.length > 0 ? override : DEFAULT_SNAPSHOT_DIR);
}

export function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The exact bytes of the record file, so two runs from one commit write the same file. */
export function serialiseSnapshotRecord(record: SnapshotRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

/** The snapshot's record, or null when no snapshot has been taken yet. */
export function readSnapshotRecord(snapshotDir: string = matrixSnapshotDir()): SnapshotRecord | null {
  const file = path.join(snapshotDir, SNAPSHOT_RECORD_FILE);
  if (!fs.existsSync(file)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  const result = snapshotRecordSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(`${file} is not a snapshot record this version can read: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** The bytes of one file of the snapshot as they are on disk, unchecked; null when it is not there. */
export function readSnapshotFile(snapshotDir: string, name: string): Buffer | null {
  const file = path.join(snapshotDir, name);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

/**
 * The whole snapshot. Throws when there is none, when a file is missing, or when
 * a file is not the one the record describes (a snapshot is only ever changed by
 * sync-matrix, never by hand).
 */
export function readMatrixSnapshot(snapshotDir: string = matrixSnapshotDir()): MatrixSnapshot {
  const record = readSnapshotRecord(snapshotDir);
  if (record === null) {
    throw new Error(`No matrix snapshot at ${snapshotDir}. Take one with sync-matrix --from <roadmap checkout>.`);
  }
  const inputs = {} as Record<MatrixInputKey, string>;
  for (const key of MATRIX_INPUT_KEYS) {
    const file = path.join(snapshotDir, MATRIX_INPUTS[key]);
    if (!fs.existsSync(file)) {
      throw new Error(`The matrix snapshot lacks ${MATRIX_INPUTS[key]}. Take it again with sync-matrix.`);
    }
    const bytes = fs.readFileSync(file);
    if (sha256(bytes) !== record.files[key].sha256) {
      throw new Error(
        `${MATRIX_INPUTS[key]} in the matrix snapshot is not the file taken at roadmap commit ${record.roadmapCommit}. ` +
          'The snapshot is not edited by hand: take it again with sync-matrix.',
      );
    }
    inputs[key] = bytes.toString('utf8');
  }
  return { roadmapCommit: record.roadmapCommit, roadmapCommitDate: record.roadmapCommitDate, inputs };
}
