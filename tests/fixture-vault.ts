// Builds a small matrix snapshot and a vault folder in a temp folder, so the
// generator's tests never read the committed snapshot or a real vault.
import fs from 'node:fs';
import path from 'node:path';
import { MATRIX_INPUTS, SNAPSHOT_RECORD_FILE, serialiseSnapshotRecord, sha256 } from '@/engine/read';
import type { MatrixInputKey, SnapshotRecord } from '@/engine/read';
import { makeTempDir } from './fixture-roadmap';

export const FIXTURE_COMMIT = '0123456789abcdef0123456789abcdef01234567';

export const COLUMNS = [
  'Tool', 'Tier', 'Cluster', 'Decision class', 'Needs', 'Used by', 'Capability', 'Kind',
  'Best fit', 'Hosting', 'Operated by', 'Value stream', 'Gate', 'Decision as recorded',
  'Decision source', 'Origin', 'Repository', 'Stars', 'Last commit', 'Licence file',
  'Verification', 'Implements cluster', 'Note', 'Cluster ID', 'ID',
] as const;

export type Row = Record<(typeof COLUMNS)[number], string>;

/** One CSV row for a tool in cluster 0A; `changes` replaces columns by header. */
export function row(changes: Partial<Row> = {}): Row {
  return {
    Tool: 'Alpha', Tier: 'T0', Cluster: 'Models', 'Decision class': 'Core v1', Needs: '',
    'Used by': 'Architect', Capability: 'Does alpha things', Kind: 'Library', 'Best fit': '',
    Hosting: 'Hub', 'Operated by': 'Architect', 'Value stream': 'Hermes OS and RAG Factory',
    Gate: 'None', 'Decision as recorded': 'Core v1', 'Decision source': 'Proposed here',
    Origin: 'Discovery', Repository: '', Stars: '', 'Last commit': '', 'Licence file': '',
    Verification: 'Vendor docs read', 'Implements cluster': '', Note: '', 'Cluster ID': '0A',
    ID: 'alpha',
    ...changes,
  };
}

export const CLUSTERS = {
  tiers: [
    { id: 'T1', label: 'Upper', description: 'The upper tier.' },
    { id: 'T0', label: 'Lower', description: 'The lower tier.' },
  ],
  clusters: [
    { id: '0A', label: 'Models', tier: 'T0', operated_by: ['A'], used_by: ['A', 'D'], hosting: 'Cloud', stream: 'OS', gate: 'None' },
    { id: '0B', label: 'Hosts', tier: 'T0', operated_by: ['A'], used_by: ['A'], hosting: 'Hub', stream: 'OS', gate: 'None' },
    { id: '1A', label: 'Skills', tier: 'T1', operated_by: ['D'], used_by: ['M'], hosting: 'Hub', stream: 'Build', gate: 'None' },
  ],
};

export const NEEDS = [
  {
    id: 'N01', label: 'Review', domain: 'Engineering roles', phase: 'P1-P2', verdict: 'Adopt',
    lead_role: 'A', home_cluster: '1A', approach: 'Do it.', gap: 'None.', source: 'S1',
  },
];

function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function csv(rows: Row[], columns: readonly string[] = COLUMNS): string {
  const lines = [columns.join(',')];
  for (const r of rows) lines.push(columns.map((column) => cell((r as Record<string, string>)[column] ?? '')).join(','));
  return `${lines.join('\n')}\n`;
}

export type FixtureMatrix = {
  rows?: Row[];
  clusters?: unknown;
  needs?: unknown;
  overlaps?: unknown;
  /** Replaces the text of an input outright, for a file that is not what it should be. */
  raw?: Partial<Record<MatrixInputKey, string>>;
};

/** Writes a matrix snapshot whose record matches its files, as sync-matrix would. */
export function writeSnapshot(snapshotDir: string, matrix: FixtureMatrix = {}): void {
  const inputs: Record<MatrixInputKey, string> = {
    toolMatrix: csv(matrix.rows ?? [row()]),
    clusters: `${JSON.stringify(matrix.clusters ?? CLUSTERS)}\n`,
    needs: `${JSON.stringify({ needs: matrix.needs ?? NEEDS })}\n`,
    overlaps: `${JSON.stringify({ groups: matrix.overlaps ?? {} })}\n`,
    vocabulary: '{}\n',
    ...matrix.raw,
  };
  fs.mkdirSync(snapshotDir, { recursive: true });
  const files = {} as Record<MatrixInputKey, { name: string; sha256: string }>;
  for (const key of Object.keys(MATRIX_INPUTS) as MatrixInputKey[]) {
    const bytes = Buffer.from(inputs[key], 'utf8');
    fs.writeFileSync(path.join(snapshotDir, MATRIX_INPUTS[key]), bytes);
    files[key] = { name: MATRIX_INPUTS[key], sha256: sha256(bytes) };
  }
  const record = {
    version: 1,
    roadmapCommit: FIXTURE_COMMIT,
    roadmapCommitDate: '2026-12-02T00:00:00+01:00',
    files,
  } as SnapshotRecord;
  fs.writeFileSync(path.join(snapshotDir, SNAPSHOT_RECORD_FILE), serialiseSnapshotRecord(record));
}

/** A repo folder in a temp folder, with the environment that points the engine at it. */
export function makeRepo(matrix: FixtureMatrix = {}): {
  snapshotDir: string;
  vaultDir: string;
  env: Record<string, string>;
} {
  const repo = makeTempDir('repo');
  const snapshotDir = path.join(repo, 'matrix-snapshot');
  const vaultDir = path.join(repo, 'vault');
  writeSnapshot(snapshotDir, matrix);
  return {
    snapshotDir,
    vaultDir,
    env: { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir, AGENTIC_OS_VAULT_DIR: vaultDir },
  };
}

export function readNote(vaultDir: string, relative: string): string {
  return fs.readFileSync(path.join(vaultDir, relative), 'utf8');
}

export function writeNote(vaultDir: string, relative: string, content: string): void {
  const file = path.join(vaultDir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
