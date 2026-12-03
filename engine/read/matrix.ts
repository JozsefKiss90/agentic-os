// The read module's view of the matrix: the snapshot's five inputs parsed and
// checked. The checks are the ones the roadmap repo's graph generator applies
// (tool-discovery/generate_graph.py: read_rows, read_json and build_graph), in
// the same order, so a matrix that generator refuses never reaches the vault.
//
// That generator's tool state guard is not repeated here: it protects the
// roadmap repo from deleting a row the vault still needs, and its counterpart on
// this side is sync-matrix's second refusal.
import { z } from 'zod';
import { parseCsv } from './csv';
import { MATRIX_INPUTS, type MatrixSnapshot, matrixSnapshotDir, readMatrixSnapshot } from './matrix-snapshot';

/** The columns the tool matrix CSV must have. It may have more. */
export const MATRIX_COLUMNS = [
  'Tool', 'Tier', 'Cluster', 'Decision class', 'Needs', 'Used by', 'Capability', 'Kind',
  'Best fit', 'Hosting', 'Operated by', 'Value stream', 'Gate', 'Decision as recorded',
  'Decision source', 'Origin', 'Repository', 'Stars', 'Last commit', 'Licence file',
  'Verification', 'Implements cluster', 'Note', 'Cluster ID', 'ID',
] as const;

type Column = (typeof MATRIX_COLUMNS)[number];

/** A partner role: the name the CSV uses and the code every generated file uses. */
export const ROLE_CODES: Readonly<Record<string, string>> = {
  Architect: 'A',
  Designer: 'D',
  Analyst: 'M',
  Trader: 'T',
};

const VALUE_STREAMS: ReadonlySet<string> = new Set([
  'Hermes OS and RAG Factory',
  'Product build and ship',
  'Client delivery',
  'Go-to-market',
  'Enablement and training',
  'Personal resilience',
  'Trading',
]);

export type MatrixTool = {
  /** The immutable matrix id. */
  id: string;
  name: string;
  tier: string;
  /** The cluster's id. */
  cluster: string;
  kind: string;
  capability: string;
  decisionClass: string;
  /** Need ids, in the order the matrix lists them. */
  needs: string[];
  /** Role codes, in the order the matrix lists them. */
  usedBy: string[];
  /** `owner/name` on GitHub, or null when the tool has no repository. */
  repository: string | null;
  /** Whether the matrix marks the tool the best fit for the needs it serves. */
  bestFit: boolean;
  /** The ids of the clusters the `Implements cluster` column names, in its order. */
  implementsClusters: string[];
};

export type Matrix = {
  /** The roadmap commit the snapshot was taken from. */
  roadmapCommit: string;
  /** The tools, in the order of the CSV rows. */
  tools: MatrixTool[];
  tiers: { id: string; name: string; description: string }[];
  /** Each cluster with its value stream and the role codes of its `used_by`. */
  clusters: { id: string; name: string; tier: string; stream: string; usedBy: string[] }[];
  needs: { id: string; name: string; homeCluster: string; phases: string[] }[];
  /** Overlap group name to the ids of its tools. */
  overlaps: Record<string, string[]>;
};

export type MatrixRead =
  | { ok: true; matrix: Matrix }
  /** The matrix fails validation. Each line names one problem. */
  | { ok: false; roadmapCommit: string; problems: string[] };

const text = z.string();

const clustersFileSchema = z.looseObject({
  tiers: z.array(
    z.looseObject({ id: text.regex(/^T[0-9]+$/, 'must be T and a number'), label: text, description: text }),
  ),
  clusters: z.array(
    z.looseObject({
      id: text,
      label: text,
      tier: text,
      operated_by: z.array(text),
      used_by: z.array(text),
      hosting: text,
      stream: text,
      gate: text,
    }),
  ),
});

const needsFileSchema = z.looseObject({
  needs: z.array(z.looseObject({ id: text, label: text.optional(), phase: text, home_cluster: text })),
});

const overlapsFileSchema = z.looseObject({
  groups: z.record(text, z.array(text)),
});

/** Python's repr of a string, near enough for a message. */
function quote(value: string): string {
  return `'${value}'`;
}

/** A comma-separated cell as a list of trimmed, non-empty items. */
function splitList(cell: string): string[] {
  return cell
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** The items that appear more than once, each named once. */
function repeated(items: string[]): string[] {
  return items.filter((item, index) => items.indexOf(item) < index && items.lastIndexOf(item) === index);
}

/** 'P2', 'P2-P3' or 'P1, P3' as a sorted list of phases; null if the text is not one of those. */
function parsePhases(phase: string): string[] | null {
  const numbers = new Set<number>();
  for (const part of splitList(phase)) {
    const match = /^P([0-4])(?:-P([0-4]))?$/.exec(part);
    if (!match) return null;
    const first = Number(match[1]);
    let last = first;
    if (match[2] !== undefined) {
      last = Number(match[2]);
      if (last <= first) return null;
    }
    for (let number = first; number <= last; number += 1) numbers.add(number);
  }
  if (numbers.size === 0) return null;
  return [...numbers].sort((a, b) => a - b).map((number) => `P${number}`);
}

function readJson<T>(file: string, content: string, schema: z.ZodType<T>, problems: string[]): T | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    problems.push(`${file}: cannot be read: ${(error as Error).message}`);
    return null;
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      problems.push(`${file}: ${where}${issue.message}.`);
    }
    return null;
  }
  return result.data;
}

type CsvRow = { number: number; cells: Record<Column, string> | null; label: string };

function readRows(file: string, content: string, problems: string[]): CsvRow[] | null {
  const [header, ...lines] = parseCsv(content.replace(/^﻿/, ''));
  const missing = MATRIX_COLUMNS.filter((column) => header === undefined || !header.includes(column));
  if (header === undefined || missing.length > 0) {
    problems.push(`${file}: missing column(s): ${missing.join(', ')}.`);
    return null;
  }
  return lines.map((line, index) => {
    const number = index + 2; // row 1 is the header
    const cell = (column: Column): string => line[header.lastIndexOf(column)] ?? '';
    const label = quote(cell('ID') || cell('Tool'));
    if (line.length !== header.length) return { number, cells: null, label };
    const cells = Object.fromEntries(MATRIX_COLUMNS.map((column) => [column, cell(column)])) as Record<Column, string>;
    return { number, cells, label };
  });
}

type ClustersFile = z.infer<typeof clustersFileSchema>;
type NeedsFile = z.infer<typeof needsFileSchema>;
type OverlapsFile = z.infer<typeof overlapsFileSchema>;

type ParsedInputs = { rows: CsvRow[]; clustersFile: ClustersFile; needsFile: NeedsFile; overlapsFile: OverlapsFile };

type Cells = Record<Column, string>;

/** The four inputs parsed, or null when any of them cannot be; each is read, so every one's problems are kept. */
function readInputs(snapshot: MatrixSnapshot, problems: string[]): ParsedInputs | null {
  const rows = readRows(MATRIX_INPUTS.toolMatrix, snapshot.inputs.toolMatrix, problems);
  const clustersFile = readJson(MATRIX_INPUTS.clusters, snapshot.inputs.clusters, clustersFileSchema, problems);
  const needsFile = readJson(MATRIX_INPUTS.needs, snapshot.inputs.needs, needsFileSchema, problems);
  const overlapsFile = readJson(MATRIX_INPUTS.overlaps, snapshot.inputs.overlaps, overlapsFileSchema, problems);
  if (rows === null || clustersFile === null || needsFile === null || overlapsFile === null) return null;
  return { rows, clustersFile, needsFile, overlapsFile };
}

/** What is wrong with a row's ID: not a slug, or taken by an earlier row. */
function idProblem(id: string, seen: ReadonlySet<string>): string | null {
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
    return `ID is ${quote(id)}; it must be lower-case letters, digits, '.', '_' or '-'.`;
  }
  if (seen.has(id)) return `ID ${quote(id)} is used by an earlier row.`;
  return null;
}

/** What is wrong with a row's cluster: an unknown Cluster ID, or a Cluster name that is not that cluster's. */
function clusterProblem(cells: Cells, clusterLabels: ReadonlyMap<string, string>): string | null {
  const cluster = cells['Cluster ID'];
  const clusterLabel = clusterLabels.get(cluster);
  if (clusterLabel === undefined) return `Cluster ID ${quote(cluster)} is not in the clusters file.`;
  if (cells.Cluster !== clusterLabel) {
    return `Cluster is ${quote(cells.Cluster)}, but the clusters file names ${cluster} ${quote(clusterLabel)}.`;
  }
  return null;
}

/** The problems of a row's cells up to its roles, in column-check order. */
function cellProblems(cells: Cells, clusterLabels: ReadonlyMap<string, string>, seen: ReadonlySet<string>): string[] {
  const found: string[] = [];
  const id = idProblem(cells.ID, seen);
  if (id !== null) found.push(id);
  const cluster = clusterProblem(cells, clusterLabels);
  if (cluster !== null) found.push(cluster);
  if (cells['Best fit'] !== '' && cells['Best fit'] !== 'Yes') {
    found.push(`Best fit is ${quote(cells['Best fit'])}; it must be 'Yes' or empty.`);
  }
  if (!VALUE_STREAMS.has(cells['Value stream'])) {
    found.push(`Value stream ${quote(cells['Value stream'])} is not a value stream.`);
  }
  for (const column of ['Needs', 'Implements cluster'] as const) {
    for (const item of repeated(splitList(cells[column]))) found.push(`${column} lists ${quote(item)} more than once.`);
  }
  if (cells.Stars !== '' && !/^[0-9]+$/.test(cells.Stars)) {
    found.push(`Stars is ${quote(cells.Stars)}; it must be a whole number or empty.`);
  }
  return found;
}

/** The role codes a roles column names, with a problem for each name that is not a role. */
function roleCodes(cells: Cells, column: 'Operated by' | 'Used by'): { codes: string[]; found: string[] } {
  const codes: string[] = [];
  const found: string[] = [];
  for (const name of splitList(cells[column])) {
    const code = Object.hasOwn(ROLE_CODES, name) ? ROLE_CODES[name] : undefined;
    if (code === undefined) found.push(`${column} names ${quote(name)}, which is not a role.`);
    else codes.push(code);
  }
  return { codes, found };
}

/** The tool a checked row describes. */
function toolOf(cells: Cells, usedBy: string[]): MatrixTool {
  return {
    id: cells.ID,
    name: cells.Tool,
    tier: cells.Tier,
    cluster: cells['Cluster ID'],
    kind: cells.Kind,
    capability: cells.Capability,
    decisionClass: cells['Decision class'],
    needs: splitList(cells.Needs),
    usedBy,
    repository: cells.Repository === '' ? null : cells.Repository,
    bestFit: cells['Best fit'] === 'Yes',
    implementsClusters: splitList(cells['Implements cluster']),
  };
}

/**
 * The tools of the CSV rows; the ID of every row with all its cells, a malformed
 * one included; and each row's problems under its row number.
 */
function readTools(
  rows: CsvRow[],
  clustersFile: ClustersFile,
): { tools: MatrixTool[]; ids: Set<string>; found: string[] } {
  const clusterLabels = new Map(clustersFile.clusters.map((cluster) => [cluster.id, cluster.label]));
  const tools: MatrixTool[] = [];
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const row of rows) {
    const where = `CSV row ${row.number} (${row.label})`;
    const cells = row.cells;
    if (cells === null) {
      problems.push(`${where}: the row does not have ${MATRIX_COLUMNS.length} cells, one per column.`);
      continue;
    }
    const found = cellProblems(cells, clusterLabels, seen);
    seen.add(cells.ID);
    const operatedBy = roleCodes(cells, 'Operated by');
    const usedBy = roleCodes(cells, 'Used by');
    for (const problem of [...found, ...operatedBy.found, ...usedBy.found]) problems.push(`${where}: ${problem}`);
    tools.push(toolOf(cells, usedBy.codes));
  }
  return { tools, ids: seen, found: problems };
}

/** The needs, each with its phases, and a problem for each phase that does not parse. */
function readNeeds(needsFile: NeedsFile): { needs: Matrix['needs']; found: string[] } {
  const problems: string[] = [];
  const needs = needsFile.needs.map((need) => {
    const phases = parsePhases(need.phase);
    if (phases === null) {
      problems.push(`Need ${need.id}: phase ${quote(need.phase)} is not a list of phases P0 to P4.`);
    }
    return { id: need.id, name: need.label ?? need.id, homeCluster: need.home_cluster, phases: phases ?? [] };
  });
  return { needs, found: problems };
}

/** Each overlap member must be a tool ID in the CSV, and named once in its group. */
function overlapProblems(overlapsFile: OverlapsFile, toolIds: ReadonlySet<string>): string[] {
  const found: string[] = [];
  for (const [group, members] of Object.entries(overlapsFile.groups)) {
    for (const member of members) {
      if (!toolIds.has(member)) found.push(`Overlap group ${quote(group)}: ${quote(member)} is not a tool ID in the CSV.`);
    }
    for (const member of repeated(members)) {
      found.push(`Overlap group ${quote(group)}: ${quote(member)} is listed more than once.`);
    }
  }
  return found;
}

/** Each cluster's tier must be a tier of the clusters file. */
function tierProblems(clustersFile: ClustersFile): string[] {
  const tierIds = new Set(clustersFile.tiers.map((tier) => tier.id));
  return clustersFile.clusters
    .filter((cluster) => !tierIds.has(cluster.tier))
    .map((cluster) => `Cluster ${cluster.id}: tier ${quote(cluster.tier)} is not in the clusters file.`);
}

/** Parses and checks the five inputs of a snapshot. Reads no file. */
export function parseMatrix(snapshot: MatrixSnapshot): MatrixRead {
  const problems: string[] = [];
  const failed = (): MatrixRead => ({ ok: false, roadmapCommit: snapshot.roadmapCommit, problems });

  const inputs = readInputs(snapshot, problems);
  if (inputs === null) return failed();
  const { rows, clustersFile, needsFile, overlapsFile } = inputs;

  const { tools, ids, found: rowProblems } = readTools(rows, clustersFile);
  const { needs, found: needProblems } = readNeeds(needsFile);
  problems.push(...rowProblems, ...needProblems, ...overlapProblems(overlapsFile, ids), ...tierProblems(clustersFile));

  if (problems.length > 0) return failed();
  return {
    ok: true,
    matrix: {
      roadmapCommit: snapshot.roadmapCommit,
      tools,
      tiers: clustersFile.tiers.map((tier) => ({ id: tier.id, name: tier.label, description: tier.description })),
      clusters: clustersFile.clusters.map((cluster) => ({
        id: cluster.id,
        name: cluster.label,
        tier: cluster.tier,
        stream: cluster.stream,
        usedBy: cluster.used_by,
      })),
      needs,
      overlaps: overlapsFile.groups,
    },
  };
}

/**
 * The matrix in the snapshot, or the reasons it fails validation. Throws, as
 * readMatrixSnapshot does, when there is no snapshot or its files are not the
 * ones its record describes.
 */
export function readMatrix(snapshotDir: string = matrixSnapshotDir()): MatrixRead {
  return parseMatrix(readMatrixSnapshot(snapshotDir));
}
