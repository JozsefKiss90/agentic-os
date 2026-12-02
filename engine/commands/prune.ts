// prune [<id>…]: delete a note that has left the matrix and holds nothing.
//
// A tool note is deleted only when its id is absent from the snapshot, it does
// not hold state (see stateHeld) and no other note links to it. A cluster, tier
// or need note is deleted only when its id is absent, its body outside the
// generated block is empty and no other note links to it. With ids, prune
// deletes those notes, all or none, or refuses and names each condition that
// fails; a link from a note named in the same run does not count, so a removed
// cluster and its removed tool, which link to each other, go in one run. With
// no id it lists every note that qualifies and deletes nothing.
//
// It never writes to the move log: a prune is not a move. It commits nothing.
import fs from 'node:fs';
import path from 'node:path';
import { type CommandResult, type Env, count, failure, problemList, refuse as refuseFor, usage as usageFor } from '../core/command-result';
import { type GeneratedNoteKind, stateHeld } from '../note/holds-state';
import {
  FREE_NOTES_FOLDER,
  INDEX_FILE,
  MOVE_LOG_FILE,
  type Matrix,
  type MatrixRead,
  NOTE_FOLDERS,
  type NoteFile,
  matrixSnapshotDir,
  readIndexFile,
  readMatrix,
  readMoveLog,
  readNoteFiles,
  stem,
  vaultDir,
} from '../read';
import { readWikilinks } from '../translate';

export const PRUNE_USAGE = 'Usage: prune [<id>…]';

/** A note the generator writes, as prune judges it. */
type GeneratedNote = NoteFile & { kind: GeneratedNoteKind };

/** A note whose id has left the snapshot, and the conditions that keep prune from deleting it. */
export type PruneJudgement = {
  path: string;
  /** Each condition that fails, as a reason; none when the note qualifies. */
  failed: string[];
  /**
   * For a note that qualifies: the notes it must be pruned with, because they
   * link to it and qualify only with it, such as a removed cluster and its
   * removed tool, which link to each other.
   */
  together: string[];
};

/** Ids are compared without regard to case. */
function idKey(id: string): string {
  return id.toLowerCase();
}

function readGeneratedNotes(vault: string): GeneratedNote[] {
  return (Object.entries(NOTE_FOLDERS) as [GeneratedNoteKind, string][]).flatMap(([kind, folder]) =>
    readNoteFiles(vault, folder).map((file) => ({ ...file, kind })),
  );
}

/** The ids the snapshot has for each kind of note. */
function snapshotIds(matrix: Matrix): Record<GeneratedNoteKind, ReadonlySet<string>> {
  const ids = (items: readonly { id: string }[]) => new Set(items.map((item) => idKey(item.id)));
  return { tool: ids(matrix.tools), cluster: ids(matrix.clusters), tier: ids(matrix.tiers), need: ids(matrix.needs) };
}

/** A markdown file whose wikilinks count: every note, every free note, the index and the move log. */
type Linker = { path: string; source: string };

function readLinkers(vault: string, notes: readonly GeneratedNote[]): Linker[] {
  const linkers: Linker[] = [...notes, ...readNoteFiles(vault, FREE_NOTES_FOLDER)];
  const index = readIndexFile(vault);
  if (index !== null) linkers.push({ path: INDEX_FILE, source: index });
  const log = readMoveLog(vault);
  if (log !== null) linkers.push({ path: MOVE_LOG_FILE, source: log });
  return linkers;
}

/**
 * The paths of the other files that link to the note. A link resolves on its
 * note part, as Obsidian and lint resolve it: by file name or by path inside
 * the vault, with or without `.md`, without regard to case.
 */
function linkersOf(note: GeneratedNote, linkers: readonly Linker[], targets: Map<string, string[]>): string[] {
  const names = new Set([idKey(note.id), idKey(stem(note.path))]);
  return linkers
    .filter((linker) => linker.path !== note.path)
    .filter((linker) => (targets.get(linker.path) ?? []).some((target) => names.has(idKey(stem(target)))))
    .map((linker) => linker.path);
}

/** The note part of every wikilink of each linker, by its path. */
function readTargets(linkers: readonly Linker[]): Map<string, string[]> {
  return new Map(
    linkers.map((linker) => [linker.path, readWikilinks(linker.source).map((link) => link.target).filter((target) => target !== '')]),
  );
}

function linkCondition(from: readonly string[]): string {
  return `${count(from.length, 'other note')} ${from.length === 1 ? 'links' : 'link'} to it: ${from.join(', ')}`;
}

/** What prune needs to know of the vault: its generated notes, the snapshot's ids and who links to whom. */
type VaultLinks = { notes: GeneratedNote[]; ids: Record<GeneratedNoteKind, ReadonlySet<string>>; linkersOf: (note: GeneratedNote) => string[] };

function readVaultLinks(matrix: Matrix, vault: string): VaultLinks {
  const notes = readGeneratedNotes(vault);
  const linkers = readLinkers(vault, notes);
  let targets: Map<string, string[]> | null = null;
  return {
    notes,
    ids: snapshotIds(matrix),
    // The wikilinks are read once, and only when a note is judged.
    linkersOf: (note) => linkersOf(note, linkers, (targets ??= readTargets(linkers))),
  };
}

function inSnapshot(links: VaultLinks, note: GeneratedNote): boolean {
  return links.ids[note.kind].has(idKey(note.id));
}

/**
 * Every note whose id has left the snapshot, with the conditions that keep
 * prune from deleting it. A link from a note that qualifies too does not keep
 * a note, but the two must be pruned together: deleting one alone would leave
 * the other linking to nothing. Reads only; writes nothing.
 */
export function judgePrune(matrix: Matrix, vault: string): PruneJudgement[] {
  const links = readVaultLinks(matrix, vault);
  const outside = links.notes.filter((note) => !inSnapshot(links, note));
  const held = new Map(outside.map((note) => [note.path, stateHeld(note.kind, note.source)]));
  const from = new Map(outside.map((note) => [note.path, links.linkersOf(note)]));
  // The notes that qualify: hold nothing, and are linked to only by notes that qualify.
  const qualify = new Set(outside.filter((note) => held.get(note.path)?.length === 0).map((note) => note.path));
  for (let changed = true; changed; ) {
    changed = false;
    for (const notePath of qualify) {
      if ((from.get(notePath) ?? []).some((linker) => !qualify.has(linker))) {
        qualify.delete(notePath);
        changed = true;
      }
    }
  }
  return outside.map((note) => {
    const linkers = from.get(note.path) ?? [];
    if (qualify.has(note.path)) return { path: note.path, failed: [], together: linkers };
    const failed = [...(held.get(note.path) ?? [])];
    if (linkers.some((linker) => !qualify.has(linker))) failed.push(linkCondition(linkers));
    return { path: note.path, failed, together: [] };
  });
}

function refuse(problem: string): CommandResult {
  return refuseFor('prune', problem, 'Nothing was deleted.');
}

function usage(problem: string): CommandResult {
  return usageFor('prune', PRUNE_USAGE, problem);
}

/** prune with no id: the notes that qualify, and those outside the snapshot that do not. */
function list(matrix: Matrix, vault: string): CommandResult {
  const judged = judgePrune(matrix, vault);
  const qualify = judged.filter((note) => note.failed.length === 0);
  const kept = judged.filter((note) => note.failed.length > 0);
  const lines = [`Matrix snapshot of roadmap commit ${matrix.roadmapCommit}.`];
  if (qualify.length === 0) lines.push('No note qualifies for prune.');
  else {
    lines.push(`${count(qualify.length, 'note')} ${qualify.length === 1 ? 'qualifies' : 'qualify'} for prune:`);
    for (const note of qualify) {
      lines.push(`  ${note.path}${note.together.length > 0 ? ` (together with ${note.together.join(', ')})` : ''}`);
    }
  }
  if (kept.length > 0) {
    lines.push(`${count(kept.length, 'note')} outside the snapshot that prune would refuse:`);
    for (const note of kept) lines.push(`  ${note.path}: ${note.failed.join('; ')}`);
  }
  lines.push('Nothing was deleted. Prune with prune <id>…; notes that link to each other are pruned in one run.');
  return { exitCode: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
}

/**
 * prune <id>…: delete the named notes, all or none, or refuse and name each
 * condition that fails. A link from a note named in the same run does not
 * count, since it goes with the note it links to.
 */
function pruneNamed(matrix: Matrix, vault: string, ids: readonly string[]): CommandResult {
  const links = readVaultLinks(matrix, vault);
  const named: GeneratedNote[] = [];
  const problems: string[] = [];
  for (const id of ids) {
    const matches = links.notes.filter((note) => idKey(note.id) === idKey(id));
    const [note] = matches;
    if (note === undefined) problems.push(`the vault has no tool, cluster, tier or need note with the id ${id}.`);
    else if (matches.length > 1) {
      problems.push(`more than one note has the id ${id}, apart from case: ${matches.map((match) => match.path).join(', ')}.`);
    } else if (!named.includes(note)) named.push(note);
  }
  if (problems.length > 0) return refuse(problems.join('\n'));

  const going = new Set(named.map((note) => note.path));
  for (const note of named) {
    const failed: string[] = [];
    if (inSnapshot(links, note)) failed.push(`its id ${note.id} is in the matrix snapshot`);
    failed.push(...stateHeld(note.kind, note.source));
    const from = links.linkersOf(note).filter((linker) => !going.has(linker));
    if (from.length > 0) failed.push(linkCondition(from));
    if (failed.length > 0) problems.push(`${note.path} is kept, because:\n${problemList(failed)}`);
  }
  if (problems.length > 0) return refuse(problems.join('\n'));

  const deleted: GeneratedNote[] = [];
  try {
    for (const note of named) {
      fs.rmSync(path.join(vault, note.path));
      deleted.push(note);
    }
  } catch (error) {
    // All or none: the notes already deleted are written back as they were.
    const lost: string[] = [];
    for (const note of deleted) {
      try {
        fs.writeFileSync(path.join(vault, note.path), note.source);
      } catch {
        lost.push(note.path);
      }
    }
    const problem = `the notes could not be deleted: ${(error as Error).message}`;
    if (lost.length === 0) return refuse(problem);
    return failure(
      'prune',
      `${problem}, and these notes were deleted and could not be written back: ${lost.join(', ')}`,
      'Only the notes named were deleted; git can restore them.',
    );
  }
  return {
    exitCode: 0,
    stdout: `Deleted ${count(deleted.length, 'note')}:\n${deleted.map((note) => `  ${note.path}`).join('\n')}\nNothing is committed for you: review the change and commit it.\n`,
    stderr: '',
  };
}

export function prune(args: string[], env: Env = process.env): CommandResult {
  const flag = args.find((arg) => arg === '' || arg.startsWith('-'));
  if (flag !== undefined) return usage(`it does not know "${flag}".`);

  let read: MatrixRead;
  try {
    read = readMatrix(matrixSnapshotDir(env));
  } catch (error) {
    return refuse((error as Error).message);
  }
  if (!read.ok) {
    return refuse(
      `the matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation, ` +
        `with ${count(read.problems.length, 'problem')}:\n${problemList(read.problems)}`,
    );
  }
  const vault = vaultDir(env);
  return args.length === 0 ? list(read.matrix, vault) : pruneNamed(read.matrix, vault, args);
}
