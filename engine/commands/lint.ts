// lint: is the vault sound? It reads the matrix snapshot and the vault and
// grades what it reports: an error fails the run, a finding is advice and a
// to-do count is the work ahead. It writes nothing, so it can run under
// pre-commit and in continuous integration.
import type { z } from 'zod';
import type { CommandResult, Env } from '../command-result';
import {
  FREE_NOTES_FOLDER,
  INDEX_FILE,
  type Matrix,
  type MatrixRead,
  NOTE_FOLDERS,
  matrixSnapshotDir,
  parseNote,
  readIndexFile,
  readMatrix,
  readNoteFiles,
  readRootFileNames,
  vaultDir,
} from '../read';
import { freeNoteSchema } from '../schema/free-note';
import { clusterNoteSchema, needNoteSchema, tierNoteSchema } from '../schema/place-notes';
import { toolNoteSchema } from '../schema/tool-note';
import { missingForStatus } from '../schema/tool-note-status';
import { checkFeatureList, readWikilinks } from '../translate';
import { planGenerate } from './generate';

export const LINT_USAGE = 'Usage: lint';

/** One thing lint reports, with the vault path of the note it is about. */
export type LintProblem = { path: string; message: string };

export type LintReport = {
  /** The roadmap commit of the snapshot the vault was checked against. */
  matrixCommit: string;
  /** Fail the run. */
  errors: LintProblem[];
  /** Advice: reported, never failing. */
  findings: LintProblem[];
  /** "Core v1" tools still catalogued. */
  coreV1Catalogued: string[];
};

/** The kind of note each folder holds, by folder. */
const KIND_BY_FOLDER: ReadonlyMap<string, string> = new Map(Object.entries(NOTE_FOLDERS).map(([kind, folder]) => [folder, kind]));

/** Why a note the generator would create is missing. */
function missingNote(notePath: string): string {
  if (notePath === INDEX_FILE) return 'the vault has no index';
  const kind = KIND_BY_FOLDER.get(notePath.split('/')[0] ?? '') ?? 'note';
  return `the matrix has this ${kind} and the vault has no note for it`;
}

/**
 * What check mode reports, graded: a missing note and a note the generator
 * cannot read are errors; an edit to what the generator owns and a note whose
 * id has left the snapshot are findings.
 */
function checkMode(matrix: Matrix, vault: string, report: LintReport): void {
  const planned = planGenerate(matrix, vault);
  for (const note of planned.created) report.errors.push({ path: note.path, message: missingNote(note.path) });
  for (const note of planned.skipped) report.errors.push({ path: note.path, message: note.problem });
  for (const note of planned.changed) {
    report.findings.push({
      path: note.path,
      message: `an edit to what the generator owns (${note.parts.join(', ')}); the next generate puts it back`,
    });
  }
  for (const notePath of planned.notInSnapshot) {
    report.findings.push({ path: notePath, message: 'not in the matrix snapshot; awaiting prune' });
  }
}

type NoteKind = keyof typeof NOTE_FOLDERS | 'note';

/** The schema each kind of note is read through. */
const SCHEMAS: Readonly<Record<NoteKind, z.ZodType>> = {
  tool: toolNoteSchema,
  cluster: clusterNoteSchema,
  tier: tierNoteSchema,
  need: needNoteSchema,
  note: freeNoteSchema,
};

/** A markdown file of the vault as lint sees it. */
type VaultFile = {
  path: string;
  /** The file name without its extension. */
  id: string;
  /** Null for the index, which has no frontmatter of its own. */
  kind: NoteKind | null;
  source: string;
  /** The frontmatter as plain data, when the note has frontmatter lint can read. */
  frontmatter: Record<string, unknown> | null;
  /** Why the frontmatter cannot be read, when it cannot. */
  unreadable: string | null;
  /** The frontmatter as its schema reads it, when it passes. */
  valid: unknown;
};

/** Every note of the vault, the free notes and the index. */
function readVault(vault: string): VaultFile[] {
  const folders: [NoteKind, string][] = [...(Object.entries(NOTE_FOLDERS) as [NoteKind, string][]), ['note', FREE_NOTES_FOLDER]];
  const files: VaultFile[] = folders.flatMap(([kind, folder]) =>
    readNoteFiles(vault, folder).map((file) => ({ ...file, kind, frontmatter: null, unreadable: null, valid: null })),
  );
  const index = readIndexFile(vault);
  if (index !== null) {
    files.push({ path: INDEX_FILE, id: INDEX_FILE.replace(/\.md$/, ''), kind: null, source: index, frontmatter: null, unreadable: null, valid: null });
  }
  for (const file of files) {
    if (file.kind === null) continue;
    const parsed = parseNote(file.source);
    if (parsed.ok) file.frontmatter = Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value]));
    else file.unreadable = parsed.problem;
  }
  return files;
}

/**
 * Each note through the schema of its kind. An unknown key is reported on its
 * own; a status without the keys it requires fails the schema. A generated
 * note whose frontmatter cannot be read is already reported by check mode.
 */
function checkSchemas(files: VaultFile[], report: LintReport): void {
  for (const file of files) {
    if (file.kind === null) continue;
    if (file.frontmatter === null) {
      if (file.kind === 'note') report.errors.push({ path: file.path, message: `fails its schema: ${file.unreadable}` });
      continue;
    }
    const result = SCHEMAS[file.kind].safeParse(file.frontmatter);
    if (result.success) {
      file.valid = result.data;
      if (file.kind === 'tool') {
        const note = result.data as z.infer<typeof toolNoteSchema>;
        const missing = missingForStatus(note);
        if (missing.length > 0) {
          report.errors.push({ path: file.path, message: `fails its schema: status ${note.status} requires ${missing.join(', ')}` });
        }
      }
      continue;
    }
    for (const issue of result.error.issues) {
      if (issue.code === 'unrecognized_keys') {
        for (const key of issue.keys) report.errors.push({ path: file.path, message: `an unknown frontmatter key: ${key}` });
      } else {
        const where = issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
        report.errors.push({ path: file.path, message: `fails its schema${where}: ${issue.message}` });
      }
    }
  }
}

/**
 * The move log's file name at the vault root. The move log itself is written by
 * the moves; here only its name is reserved.
 */
const MOVE_LOG_FILE = 'log.md';

/** Ids are compared without regard to case. */
function idKey(id: string): string {
  return id.toLowerCase();
}

/**
 * Every id a generated note claims: its file name, and the `id` in its
 * frontmatter when that says something else.
 */
function claimedIds(file: VaultFile): string[] {
  const written = file.frontmatter?.id;
  const ids = [file.id];
  if (typeof written === 'string' && idKey(written) !== idKey(file.id)) ids.push(written);
  return ids;
}

/**
 * An id that two generated notes claim, apart from case, and a free note named
 * like an id, the index or the move log.
 */
function checkNames(files: VaultFile[], report: LintReport): void {
  const generated = files.filter((file) => file.kind !== null && file.kind !== 'note');
  const owners = new Map<string, VaultFile[]>();
  for (const file of generated) {
    for (const id of claimedIds(file)) {
      const list = owners.get(idKey(id)) ?? [];
      if (!list.includes(file)) list.push(file);
      owners.set(idKey(id), list);
    }
  }
  for (const file of generated) {
    for (const id of claimedIds(file)) {
      const others = (owners.get(idKey(id)) ?? []).filter((other) => other !== file);
      if (others.length === 0) continue;
      report.errors.push({
        path: file.path,
        message: `the id ${id} is also the id of ${others.map((other) => other.path).join(', ')}, apart from case`,
      });
    }
  }

  const reserved = new Map([
    [idKey(INDEX_FILE.replace(/\.md$/, '')), 'the index'],
    [idKey(MOVE_LOG_FILE.replace(/\.md$/, '')), 'the move log'],
  ]);
  for (const file of files.filter((candidate) => candidate.kind === 'note')) {
    const owner = owners.get(idKey(file.id))?.[0];
    const like = owner !== undefined ? `the id of ${owner.path}` : reserved.get(idKey(file.id));
    if (like !== undefined) report.errors.push({ path: file.path, message: `a free note named like ${like}` });
  }
}

/** Where a construct starts, as a report states it. */
function at(position: { line: number; column: number }): string {
  return `line ${position.line}, column ${position.column}`;
}

/**
 * Every construct outside the closed feature list, with its line and column,
 * and every wikilink that resolves to nothing. A link resolves on its note part
 * only: by file name, without regard to case, to any note, free note, the index
 * or the move log. Its alias is not checked, so a hand-written link that shows
 * an old name still resolves.
 */
function checkBodies(files: VaultFile[], rootFiles: string[], report: LintReport): void {
  const names = new Set([...files.map((file) => idKey(file.id)), ...rootFiles.map((name) => idKey(name.replace(/\.md$/, '')))]);
  for (const file of files) {
    for (const finding of checkFeatureList(file.source)) {
      report.errors.push({ path: file.path, message: `${finding.construct} at ${at(finding)} is outside the closed feature list` });
    }
    for (const link of readWikilinks(file.source)) {
      // A link to a heading of the same note has no note part.
      if (link.target === '' || names.has(idKey(link.target))) continue;
      report.errors.push({ path: file.path, message: `the wikilink to ${link.target} at ${at(link)} resolves to nothing` });
    }
  }
}

/**
 * Decision classes that say a tool should not be in use. Matched as words in
 * the matrix text, without regard to case, since the matrix writes them inside
 * longer classes such as "Reference / concept" and "Delay / guarded".
 */
const HOLD_BACK_CLASSES = ['out of scope', 'unverified', 'reference', 'guarded'] as const;

/** The decision class of the tools the to-do count follows. */
const CORE_V1 = 'Core v1';

type ToolNoteData = z.infer<typeof toolNoteSchema>;

/** The tool notes that pass their schema. */
function validToolNotes(files: VaultFile[]): { file: VaultFile; note: ToolNoteData }[] {
  return files.filter((file) => file.kind === 'tool' && file.valid !== null).map((file) => ({ file, note: file.valid as ToolNoteData }));
}

/**
 * The decision-class conflicts, which a person reconciles, and an alias that
 * is another note's id, which makes a bare link read two ways.
 */
function checkAdvice(files: VaultFile[], report: LintReport): void {
  for (const { file, note } of validToolNotes(files)) {
    const decision = note.decision_class.toLowerCase();
    if (note.status === 'implemented' && HOLD_BACK_CLASSES.some((word) => decision.includes(word))) {
      report.findings.push({ path: file.path, message: `implemented while its decision class is ${note.decision_class}` });
    }
  }
  const byId = new Map<string, VaultFile>();
  for (const file of files) if (file.kind !== null && file.kind !== 'note') byId.set(idKey(file.id), file);
  for (const file of files) {
    const aliases = (file.valid as { aliases?: unknown } | null)?.aliases;
    if (!Array.isArray(aliases)) continue;
    for (const alias of aliases as string[]) {
      const other = byId.get(idKey(alias));
      if (other !== undefined && other !== file) {
        report.findings.push({ path: file.path, message: `its alias ${alias} is the id of ${other.path}` });
      }
    }
  }
}

/** The "Core v1" tools whose notes say catalogued, by id. */
function coreV1Catalogued(files: VaultFile[]): string[] {
  return validToolNotes(files)
    .filter(({ note }) => note.decision_class === CORE_V1 && note.status === 'catalogued')
    .map(({ note }) => note.id);
}

/** Lints the vault against the matrix snapshot. Writes nothing. */
export function lintVault(matrix: Matrix, vault: string): LintReport {
  const report: LintReport = { matrixCommit: matrix.roadmapCommit, errors: [], findings: [], coreV1Catalogued: [] };
  checkMode(matrix, vault, report);
  const files = readVault(vault);
  checkSchemas(files, report);
  checkNames(files, report);
  checkBodies(files, readRootFileNames(vault), report);
  checkAdvice(files, report);
  report.coreV1Catalogued = coreV1Catalogued(files);
  const byPath = (a: LintProblem, b: LintProblem) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  report.errors.sort(byPath);
  report.findings.sort(byPath);
  return report;
}

function count(number: number, noun: string): string {
  return `${number} ${noun}${number === 1 ? '' : 's'}`;
}

function section(title: string, problems: LintProblem[]): string[] {
  if (problems.length === 0) return [];
  return [`${title}:`, ...problems.map((problem) => `  ${problem.path}: ${problem.message}`)];
}

export function lint(args: string[], env: Env = process.env): CommandResult {
  const [unknown] = args;
  if (unknown !== undefined) {
    return { exitCode: 2, stdout: '', stderr: `lint: it does not know "${unknown}".\n${LINT_USAGE}\n` };
  }
  let read: MatrixRead;
  try {
    read = readMatrix(matrixSnapshotDir(env));
  } catch (error) {
    return { exitCode: 1, stdout: '', stderr: `lint failed: ${(error as Error).message}\n` };
  }
  if (!read.ok) {
    return {
      exitCode: 1,
      stdout: '',
      stderr:
        `lint failed: the matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation:\n` +
        `${read.problems.map((problem) => `  - ${problem}`).join('\n')}\n`,
    };
  }

  const report = lintVault(read.matrix, vaultDir(env));
  const { errors, findings, coreV1Catalogued } = report;
  const lines = [
    `Matrix snapshot of roadmap commit ${report.matrixCommit}.`,
    ...section('Errors', errors),
    ...section('Findings', findings),
    `To do: ${count(coreV1Catalogued.length, '"Core v1" tool')} still catalogued.`,
    `${count(errors.length, 'error')}, ${count(findings.length, 'finding')}, ${coreV1Catalogued.length} to do.`,
  ];
  return {
    exitCode: errors.length > 0 ? 1 : 0,
    stdout: `${lines.join('\n')}\n`,
    stderr: errors.length > 0 ? `lint failed: ${count(errors.length, 'error')}.\n` : '',
  };
}
