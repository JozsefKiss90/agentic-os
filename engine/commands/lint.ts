// lint: is the vault sound? It reads the matrix snapshot and the vault and
// grades what it reports: an error fails the run, a finding is advice and a
// to-do count is the work ahead. It writes nothing, so it can run under
// pre-commit and in continuous integration.
import type { z } from 'zod';
import { type CommandResult, type Env, count } from '../command-result';
import {
  FREE_NOTES_FOLDER,
  INDEX_FILE,
  MOVE_LOG_FILE,
  type Matrix,
  type MatrixRead,
  NOTE_FOLDERS,
  matrixSnapshotDir,
  moveLogBase,
  parseNote,
  partnersFile,
  readKindFamilies,
  readIndexFile,
  readMatrix,
  readNoteFiles,
  readRootFileNames,
  readStrayMarkdownPaths,
  stem,
  vaultDir,
} from '../read';
import { type FreeNote, freeNoteSchema } from '../schema/free-note';
import { type ClusterNote, type NeedNote, type TierNote, clusterNoteSchema, needNoteSchema, tierNoteSchema } from '../schema/place-notes';
import { type ToolNote, toolNoteSchema } from '../schema/tool-note';
import { missingForStatus } from '../schema/tool-note-status';
import { checkFeatureList, normaliseNote, readWikilinks } from '../translate';
import { planGenerate } from './generate';
import { parseFlags } from './move';
import { checkMoves, checkReplacedBy, checkTriggeredActivity } from './lint-moves';
import { type RoadmapCheckout, checkRoadmap, readRoadmapCheckout } from './lint-roadmap';

export const LINT_USAGE = 'Usage: lint [--base <ref>] [--roadmap <roadmap checkout>]';

/** What lint reads beside the snapshot and the vault. Each check is skipped when its input is left out. */
export type LintOptions = {
  /** The commit the move log must still hold every line of. */
  moveLogBase?: string | null;
  /** The partner list's file, for the commit authors of the moves. */
  partnersFile?: string | null;
  /** Each kind's family, for the presence of a tool, or why the kind map cannot be read. */
  kindFamilies?: ReadonlyMap<string, string> | { problem: string } | null;
  /** A roadmap checkout to say how far the snapshot (in `snapshotDir`) and the tool state file are behind. */
  roadmap?: { at: RoadmapCheckout; snapshotDir: string } | null;
};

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

/** Ids are compared without regard to case. */
function idKey(id: string): string {
  return id.toLowerCase();
}

/** What the other checks need to know of check mode's plan, so nothing is reported twice. */
type PlanGraded = {
  /** The paths of the notes check mode skipped, already reported as errors. */
  skipped: ReadonlySet<string>;
  /** The ids and stemmed paths of the notes the vault lacks, by `idKey`. A link to one is not reported again. */
  missing: ReadonlySet<string>;
};

/**
 * What check mode reports, graded: a missing note and a note the generator
 * cannot read are errors; an edit to what the generator owns and a note whose
 * id has left the snapshot are findings.
 */
function gradePlan(matrix: Matrix, vault: string, report: LintReport): PlanGraded {
  const planned = planGenerate(matrix, vault);
  for (const note of planned.created) report.errors.push({ path: note.path, message: missingNote(note.path) });
  for (const note of planned.skipped) report.errors.push({ path: note.path, message: note.problem });
  for (const note of planned.changed) {
    report.findings.push({
      path: note.path,
      message: `an edit to what the generator owns (${note.parts.join(', ')}); the next generate puts it back`,
    });
  }
  // Whether the note holds state, which makes prune refuse it, is prune's to
  // judge (ticket 21); until then every such note is reported the same way.
  for (const notePath of planned.notInSnapshot) {
    report.findings.push({ path: notePath, message: 'not in the matrix snapshot; awaiting prune' });
  }
  const missing = new Set<string>();
  for (const note of planned.created) {
    const stemmed = stem(note.path);
    missing.add(idKey(stemmed));
    missing.add(idKey(stemmed.split('/').pop() ?? stemmed));
  }
  return { skipped: new Set(planned.skipped.map((note) => note.path)), missing };
}

type NoteKind = keyof typeof NOTE_FOLDERS | 'note';

/** The frontmatter as the schema of its kind reads it. */
type Parsed =
  | { kind: 'tool'; data: ToolNote }
  | { kind: 'cluster'; data: ClusterNote }
  | { kind: 'tier'; data: TierNote }
  | { kind: 'need'; data: NeedNote }
  | { kind: 'note'; data: FreeNote };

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
  parsed: Parsed | null;
};

/** Every note of the vault, the free notes and the index. */
function readVault(vault: string): VaultFile[] {
  const folders: [NoteKind, string][] = [...(Object.entries(NOTE_FOLDERS) as [NoteKind, string][]), ['note', FREE_NOTES_FOLDER]];
  const files: VaultFile[] = folders.flatMap(([kind, folder]) =>
    readNoteFiles(vault, folder).map((file) => ({ ...file, kind, frontmatter: null, unreadable: null, parsed: null })),
  );
  const index = readIndexFile(vault);
  if (index !== null) {
    files.push({ path: INDEX_FILE, id: stem(INDEX_FILE), kind: null, source: index, frontmatter: null, unreadable: null, parsed: null });
  }
  for (const file of files) {
    if (file.kind === null) continue;
    const parsed = parseNote(file.source);
    if (parsed.ok) file.frontmatter = Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value]));
    else file.unreadable = parsed.problem;
  }
  return files;
}

type SchemaRead = { ok: true; parsed: Parsed } | { ok: false; issues: z.core.$ZodIssue[] };

function through<T>(schema: z.ZodType<T>, frontmatter: Record<string, unknown>, typed: (data: T) => Parsed): SchemaRead {
  const result = schema.safeParse(frontmatter);
  return result.success ? { ok: true, parsed: typed(result.data) } : { ok: false, issues: result.error.issues };
}

/** The frontmatter through the schema of its kind. */
function readThroughSchema(kind: NoteKind, frontmatter: Record<string, unknown>): SchemaRead {
  switch (kind) {
    case 'tool':
      return through(toolNoteSchema, frontmatter, (data) => ({ kind, data }));
    case 'cluster':
      return through(clusterNoteSchema, frontmatter, (data) => ({ kind, data }));
    case 'tier':
      return through(tierNoteSchema, frontmatter, (data) => ({ kind, data }));
    case 'need':
      return through(needNoteSchema, frontmatter, (data) => ({ kind, data }));
    case 'note':
      return through(freeNoteSchema, frontmatter, (data) => ({ kind, data }));
  }
}

/**
 * Each note through the schema of its kind. An unknown key is reported on its
 * own; a status without the keys it requires fails the schema. A note whose
 * frontmatter cannot be read fails its schema too, unless check mode skipped
 * it and so has reported it already.
 */
function checkSchemas(files: VaultFile[], skipped: ReadonlySet<string>, report: LintReport): void {
  for (const file of files) {
    if (file.kind === null) continue;
    if (file.frontmatter === null) {
      if (!skipped.has(file.path)) report.errors.push({ path: file.path, message: `fails its schema: ${file.unreadable}` });
      continue;
    }
    const read = readThroughSchema(file.kind, file.frontmatter);
    if (read.ok) {
      file.parsed = read.parsed;
      if (read.parsed.kind === 'tool') {
        const note = read.parsed.data;
        const missing = missingForStatus(note);
        if (missing.length > 0) {
          report.errors.push({ path: file.path, message: `fails its schema: status ${note.status} requires ${missing.join(', ')}` });
        }
      }
      continue;
    }
    for (const issue of read.issues) {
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
 * Every id a generated note claims: its file name, and the `id` in its
 * frontmatter when that says something else.
 */
function claimedIds(file: VaultFile): string[] {
  const written = file.frontmatter?.id;
  const ids = [file.id];
  if (typeof written === 'string' && idKey(written) !== idKey(file.id)) ids.push(written);
  return ids;
}

/** Two files whose paths differ only in case, which check mode reports already. */
function twins(a: VaultFile, b: VaultFile): boolean {
  return a.path.toLowerCase() === b.path.toLowerCase();
}

/** Each file, by every id it claims, compared without regard to case. */
function ownersById(files: VaultFile[], ids: (file: VaultFile) => string[]): Map<string, VaultFile[]> {
  const owners = new Map<string, VaultFile[]>();
  for (const file of files) {
    for (const id of ids(file)) {
      const list = owners.get(idKey(id)) ?? [];
      if (!list.includes(file)) list.push(file);
      owners.set(idKey(id), list);
    }
  }
  return owners;
}

/** An id that two notes of `files` claim, apart from case. */
function reportClaimedTwice(files: VaultFile[], ids: (file: VaultFile) => string[], skipTwins: boolean, report: LintReport): void {
  const owners = ownersById(files, ids);
  for (const file of files) {
    for (const id of ids(file)) {
      const others = (owners.get(idKey(id)) ?? []).filter((other) => other !== file && !(skipTwins && twins(file, other)));
      if (others.length === 0) continue;
      report.errors.push({
        path: file.path,
        message: `the id ${id} is also the id of ${others.map((other) => other.path).join(', ')}, apart from case`,
      });
    }
  }
}

/**
 * An id that two generated notes claim, apart from case; two free notes whose
 * names differ only in case; and a free note named like an id, the index or
 * the move log. Generated notes whose paths differ only in case are left to
 * check mode, which reports them.
 */
function checkNames(files: VaultFile[], report: LintReport): void {
  const generated = files.filter((file) => file.kind !== null && file.kind !== 'note');
  const free = files.filter((file) => file.kind === 'note');
  reportClaimedTwice(generated, claimedIds, true, report);
  reportClaimedTwice(free, (file) => [file.id], false, report);

  const owners = ownersById(generated, claimedIds);
  const reserved = new Map([
    [idKey(stem(INDEX_FILE)), 'the index'],
    [idKey(stem(MOVE_LOG_FILE)), 'the move log'],
  ]);
  for (const file of free) {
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
 * only, as Obsidian resolves it: by file name or by path inside the vault, with
 * or without `.md`, without regard to case, to any note, free note, the index
 * or the move log. Its alias is not checked, so a hand-written link that shows
 * an old name still resolves. A link to a note the vault lacks is not reported,
 * since the missing note is.
 */
function checkBodies(files: VaultFile[], hasMoveLog: boolean, missing: ReadonlySet<string>, report: LintReport): void {
  const names = new Set(files.map((file) => idKey(file.id)));
  const paths = new Set(files.map((file) => idKey(stem(file.path))));
  if (hasMoveLog) {
    names.add(idKey(stem(MOVE_LOG_FILE)));
    paths.add(idKey(stem(MOVE_LOG_FILE)));
  }
  const resolves = (target: string): boolean => {
    const key = idKey(stem(target));
    return (key.includes('/') ? paths : names).has(key) || missing.has(key);
  };
  for (const file of files) {
    for (const finding of checkFeatureList(file.source)) {
      report.errors.push({ path: file.path, message: `${finding.construct} at ${at(finding)} is outside the closed feature list` });
    }
    for (const link of readWikilinks(file.source)) {
      // A link to a heading of the same note has no note part.
      if (link.target === '' || resolves(link.target)) continue;
      report.errors.push({ path: file.path, message: `the wikilink to ${link.target} at ${at(link)} resolves to nothing` });
    }
  }
}

/** A markdown file where the vault layout has none: folders are flat by note type. */
function checkLayout(vault: string, report: LintReport): void {
  for (const stray of readStrayMarkdownPaths(vault)) {
    report.errors.push({ path: stray, message: 'a file the vault layout does not have; folders are flat by note type' });
  }
}

/**
 * Decision classes that say a tool should not be in use. Matched as whole words
 * in the matrix text, without regard to case, since the matrix writes them
 * inside longer classes such as "Reference / concept" and "Delay / guarded";
 * "Unguarded" does not count.
 */
const HOLD_BACK_CLASSES: readonly RegExp[] = ['out of scope', 'unverified', 'reference', 'guarded'].map(
  (words) => new RegExp(`\\b${words}\\b`, 'i'),
);

/** The decision class of the tools the to-do count follows. */
const CORE_V1 = 'Core v1';

/** The tool notes that pass their schema. */
function validToolNotes(files: VaultFile[]): { file: VaultFile; note: ToolNote }[] {
  return files.flatMap((file) => (file.parsed?.kind === 'tool' ? [{ file, note: file.parsed.data }] : []));
}

/**
 * The decision-class conflicts, which a person reconciles, and an alias that
 * is another note's id, which makes a bare link read two ways.
 */
function checkAdvice(files: VaultFile[], report: LintReport): void {
  for (const { file, note } of validToolNotes(files)) {
    if (note.status === 'implemented' && HOLD_BACK_CLASSES.some((words) => words.test(note.decision_class))) {
      report.findings.push({ path: file.path, message: `implemented while its decision class is ${note.decision_class}` });
    }
  }
  const byId = new Map<string, VaultFile>();
  for (const file of files) if (file.kind !== null && file.kind !== 'note') byId.set(idKey(file.id), file);
  for (const file of files) {
    if (file.parsed === null || file.parsed.kind === 'note') continue;
    for (const alias of file.parsed.data.aliases) {
      const other = byId.get(idKey(alias));
      if (other !== undefined && other !== file && !twins(file, other)) {
        report.findings.push({ path: file.path, message: `its alias ${alias} is the id of ${other.path}` });
      }
    }
  }
}

/**
 * A note that passes its schema and is not in normal form: a finding, which
 * `normalise` puts right. A note that fails its schema, or that check mode
 * skipped, is reported as an error already.
 */
function checkNormalForm(files: VaultFile[], skipped: ReadonlySet<string>, report: LintReport): void {
  for (const file of files) {
    if (file.parsed === null || skipped.has(file.path)) continue;
    const normal = normaliseNote(file.source, file.parsed.kind);
    if (!normal.ok) {
      report.findings.push({ path: file.path, message: `not in normal form, and normalise cannot put it right: ${normal.problem}` });
    } else if (normal.problems.length > 0) {
      const problems = normal.problems.join('; ');
      report.findings.push({ path: file.path, message: `not in normal form (${problems}); \`normalise ${file.id}\` puts it right` });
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
export function lintVault(matrix: Matrix, vault: string, options: LintOptions = {}): LintReport {
  const report: LintReport = { matrixCommit: matrix.roadmapCommit, errors: [], findings: [], coreV1Catalogued: [] };
  const plan = gradePlan(matrix, vault, report);
  const files = readVault(vault);
  checkSchemas(files, plan.skipped, report);
  checkNames(files, report);
  checkBodies(files, readRootFileNames(vault).includes(MOVE_LOG_FILE), plan.missing, report);
  checkLayout(vault, report);
  checkAdvice(files, report);
  const toolNotes = validToolNotes(files).map(({ file, note }) => ({ path: file.path, note }));
  checkMoves(vault, toolNotes, { base: options.moveLogBase ?? null, partnersFile: options.partnersFile ?? null }, report);
  checkReplacedBy(toolNotes, files.filter((file) => file.kind === 'tool').map((file) => file.id), report);
  if (options.kindFamilies) checkTriggeredActivity(toolNotes, options.kindFamilies, report);
  checkNormalForm(files, plan.skipped, report);
  report.coreV1Catalogued = coreV1Catalogued(files);
  if (options.roadmap) checkRoadmap(options.roadmap.at, options.roadmap.snapshotDir, vault, options.kindFamilies ?? null, report);
  const byPath = (a: LintProblem, b: LintProblem) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  report.errors.sort(byPath);
  report.findings.sort(byPath);
  return report;
}

function section(title: string, problems: LintProblem[]): string[] {
  if (problems.length === 0) return [];
  return [`${title}:`, ...problems.map((problem) => `  ${problem.path}: ${problem.message}`)];
}

export function lint(args: string[], env: Env = process.env): CommandResult {
  const wrongCall = (problem: string): CommandResult => ({ exitCode: 2, stdout: '', stderr: `lint: ${problem}\n${LINT_USAGE}\n` });
  const flags = parseFlags(args, ['--base', '--roadmap'], []);
  if ('problem' in flags) return wrongCall(flags.problem);
  const [unknown] = flags.positionals;
  if (unknown !== undefined) return wrongCall(`it does not know "${unknown}".`);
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

  const vault = vaultDir(env);
  const base = moveLogBase(vault, flags.values.get('--base'));
  if ('problem' in base) return wrongCall(`${base.problem}.`);
  const roadmapGiven = flags.values.get('--roadmap');
  const roadmap = roadmapGiven === undefined ? null : readRoadmapCheckout(roadmapGiven);
  if (roadmap !== null && 'problem' in roadmap) return wrongCall(`${roadmap.problem}.`);
  let kindFamilies: Map<string, string> | { problem: string };
  try {
    kindFamilies = readKindFamilies(matrixSnapshotDir(env));
  } catch (error) {
    // The kind map cannot be read: only an override decides presence, and lint says so.
    kindFamilies = { problem: (error as Error).message };
  }
  const report = lintVault(read.matrix, vault, {
    moveLogBase: base.commit,
    partnersFile: partnersFile(env),
    kindFamilies,
    roadmap: roadmap === null ? null : { at: roadmap, snapshotDir: matrixSnapshotDir(env) },
  });
  const { errors, findings, coreV1Catalogued } = report;
  const lines = [
    `Matrix snapshot of roadmap commit ${report.matrixCommit}.`,
    ...(roadmap === null ? [] : [`Roadmap checkout at commit ${roadmap.head}.`]),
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
