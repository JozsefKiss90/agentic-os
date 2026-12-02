// generate [--check]: write the vault's generated notes from the matrix snapshot:
// a note per tool, cluster, tier and need.
//
// The generator owns its frontmatter keys and the text between the two fence
// comments, and nothing else. In a note that exists it splices new text over
// those ranges only, so every other byte of the file is the byte that was there.
// It writes `status: catalogued` when it creates a tool note and never reads or
// writes the key again. It never deletes a file, and it leaves alone a note
// whose id the snapshot does not have.
//
// Everything is read, checked and planned before the first byte is written.
import fs from 'node:fs';
import path from 'node:path';
import type { CommandResult, Env } from '../command-result';
import { wantedVault } from '../note/vault-notes';
import { type WantedNote, generatorEntries, newNote } from '../note/wanted-note';
import {
  type Matrix,
  type MatrixRead,
  type NoteFile,
  type ParsedNote,
  NOTE_FOLDERS,
  findGeneratedBlock,
  matrixSnapshotDir,
  parseNote,
  readMatrix,
  readIndexFile,
  readNoteFiles,
  vaultDir,
} from '../read';

export const GENERATE_USAGE = 'Usage: generate [--check]';

/** What the generator calls its block in a report, beside the names of its keys. */
const BLOCK = 'generated block';

type Edit = { start: number; end: number; text: string };

/** The source with every edit applied. The edits do not overlap. */
function splice(source: string, edits: Edit[]): string {
  // At one offset an insertion goes before a replacement, and insertions keep their order.
  const ordered = [...edits].sort((a, b) => a.start - b.start || a.end - a.start - (b.end - b.start));
  let out = '';
  let cursor = 0;
  for (const edit of ordered) {
    out += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return out + source.slice(cursor);
}

/** The value of each frontmatter key as text that can be compared. */
function valuesByKey(note: ParsedNote): Map<string, string> {
  return new Map(note.entries.map((entry) => [entry.key, JSON.stringify(entry.value)]));
}

/**
 * Whether the planned text of a note reads back as intended: the generator's
 * keys hold what the matrix says and every other key holds what it held. It
 * guards the splice against YAML it does not foresee, such as an anchor on a
 * replaced value that another key refers to.
 */
function readsBackAsPlanned(next: string, before: ParsedNote, wanted: WantedNote): boolean {
  const parsed = parseNote(next);
  if (!parsed.ok || !parsed.note.keyPerLine || !findGeneratedBlock(parsed.note).ok) return false;
  const expected = new Map(valuesByKey(before));
  for (const [key, value] of Object.entries(wanted.values)) expected.set(key, JSON.stringify(value));
  const got = valuesByKey(parsed.note);
  return (
    parsed.note.entries.length === got.size &&
    got.size === expected.size &&
    [...expected].every(([key, value]) => got.get(key) === value)
  );
}

type NotePlan = { ok: true; next: string; changed: string[] } | { ok: false; problem: string };

/** What a run would make of a note that exists: its new text and the parts that differ. */
function planExistingNote(source: string, wanted: WantedNote): NotePlan {
  const parsed = parseNote(source);
  if (!parsed.ok) return parsed;
  const { note } = parsed;
  if (!note.keyPerLine) return { ok: false, problem: 'its frontmatter is not written one key to a line' };
  const found = findGeneratedBlock(note);
  if (!found.ok) return found;

  const entries = generatorEntries(wanted);
  const repeatedKey = entries.find(({ key }) => note.entries.filter((entry) => entry.key === key).length > 1);
  if (repeatedKey !== undefined) return { ok: false, problem: `its frontmatter has ${repeatedKey.key} more than once` };

  const edits: Edit[] = [];
  const changed: string[] = [];
  // Where a missing key goes: on the line after the generator key before it, or first.
  let insertAt = note.frontmatter.start;
  for (const { key, text } of entries) {
    const entry = note.entries.find((candidate) => candidate.key === key);
    if (entry === undefined) {
      edits.push({ start: insertAt, end: insertAt, text: `${text}\n` });
      changed.push(key);
      continue;
    }
    if (source.slice(entry.start, entry.end) !== text) {
      edits.push({ start: entry.start, end: entry.end, text });
      changed.push(key);
    }
    const lineEnd = source.indexOf('\n', entry.end);
    insertAt = lineEnd === -1 || lineEnd >= note.frontmatter.end ? note.frontmatter.end : lineEnd + 1;
  }

  if (source.slice(found.block.start, found.block.end) !== wanted.block) {
    edits.push({ start: found.block.start, end: found.block.end, text: wanted.block });
    changed.push(BLOCK);
  }
  const next = splice(source, edits);
  if (edits.length > 0 && !readsBackAsPlanned(next, note, wanted)) {
    return { ok: false, problem: 'its frontmatter would not read as the same keys after the change' };
  }
  return { ok: true, next, changed };
}

/**
 * What a run would make of the index. It has no frontmatter of its own; like
 * every note, only its generated block is the generator's.
 */
function planIndex(source: string, block: string): NotePlan {
  let bodyStart = 0;
  if (/^---\r?\n/.test(source)) {
    const parsed = parseNote(source);
    if (!parsed.ok) return parsed;
    bodyStart = parsed.note.bodyStart;
  }
  const found = findGeneratedBlock({ source, bodyStart });
  if (!found.ok) return found;
  if (source.slice(found.block.start, found.block.end) === block) return { ok: true, next: source, changed: [] };
  return { ok: true, next: splice(source, [{ ...found.block, text: block }]), changed: [BLOCK] };
}

export type Plan = {
  created: { path: string; content: string }[];
  changed: { path: string; content: string; parts: string[] }[];
  unchanged: number;
  /** Notes that could not be read safely. They are left as they are. */
  skipped: { path: string; problem: string }[];
  /** Generated notes whose id the snapshot does not have. They are left as they are. */
  notInSnapshot: string[];
};

/** Puts what a run would make of a note that exists where the report sorts it. */
function record(result: Plan, notePath: string, notePlan: NotePlan): void {
  if (!notePlan.ok) result.skipped.push({ path: notePath, problem: notePlan.problem });
  else if (notePlan.changed.length === 0) result.unchanged += 1;
  else result.changed.push({ path: notePath, content: notePlan.next, parts: notePlan.changed });
}

function planNotes(wanted: WantedNote[], files: NoteFile[]): Plan {
  // Ids are compared without regard to case, and so are the paths built from them.
  const byPath = new Map<string, NoteFile[]>();
  for (const file of files) {
    const key = file.path.toLowerCase();
    byPath.set(key, [...(byPath.get(key) ?? []), file]);
  }
  const result: Plan = { created: [], changed: [], unchanged: 0, skipped: [], notInSnapshot: [] };
  const inSnapshot = new Set<string>();

  for (const note of wanted) {
    const key = note.path.toLowerCase();
    inSnapshot.add(key);
    const existing = byPath.get(key) ?? [];
    const [file] = existing;
    if (file === undefined) {
      result.created.push({ path: note.path, content: newNote(note) });
    } else if (existing.length > 1) {
      for (const twin of existing) {
        result.skipped.push({ path: twin.path, problem: `more than one note is named ${note.path}, apart from case` });
      }
    } else {
      record(result, file.path, planExistingNote(file.source, note));
    }
  }
  for (const file of files) {
    if (!inSnapshot.has(file.path.toLowerCase())) result.notInSnapshot.push(file.path);
  }
  return result;
}

/** Writes each file under a temporary name and renames it into place, so no note is ever half written. */
function writeNotes(vault: string, writes: { path: string; content: string }[]): void {
  for (const write of writes) {
    const file = path.join(vault, write.path);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = path.join(path.dirname(file), `.${path.basename(file)}.generate-${process.pid}.tmp`);
    try {
      fs.writeFileSync(temp, write.content);
      fs.renameSync(temp, file);
    } catch (error) {
      fs.rmSync(temp, { force: true });
      throw error;
    }
  }
}

/**
 * What a run would do to the vault: the notes it would create and change, the
 * notes it would skip and those whose id the snapshot does not have. Check mode
 * and lint report this; it writes nothing.
 */
export function planGenerate(matrix: Matrix, vault: string): Plan {
  const files = Object.values(NOTE_FOLDERS).flatMap((folder) => readNoteFiles(vault, folder));
  const { notes, index } = wantedVault(matrix);
  const planned = planNotes(notes, files);
  const indexSource = readIndexFile(vault);
  if (indexSource === null) planned.created.push({ path: index.path, content: `${index.block}\n` });
  else record(planned, index.path, planIndex(indexSource, index.block));
  return planned;
}

function count(number: number, noun: string): string {
  return `${number} ${noun}${number === 1 ? '' : 's'}`;
}

function refuse(problem: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `generate refused: ${problem}\nNothing was written.\n` };
}

export function generate(args: string[], env: Env = process.env): CommandResult {
  const unknown = args.find((arg) => arg !== '--check');
  if (unknown !== undefined || args.length > 1) {
    const problem = unknown !== undefined ? `it does not know "${unknown}".` : '--check is given once.';
    return { exitCode: 2, stdout: '', stderr: `generate: ${problem}\n${GENERATE_USAGE}\n` };
  }
  const check = args.length === 1;

  let read: MatrixRead;
  try {
    read = readMatrix(matrixSnapshotDir(env));
  } catch (error) {
    return refuse((error as Error).message);
  }
  if (!read.ok) {
    return refuse(
      `the matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation, ` +
        `with ${count(read.problems.length, 'problem')}:\n${read.problems.map((problem) => `  - ${problem}`).join('\n')}`,
    );
  }
  const { matrix } = read;

  const vault = vaultDir(env);
  const planned = planGenerate(matrix, vault);
  if (!check) {
    try {
      writeNotes(vault, [...planned.created, ...planned.changed]);
    } catch (error) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `generate failed while writing to ${vault}: ${(error as Error).message}\nRun it again: a second run finishes the work.\n`,
      };
    }
  }

  const lines = [`Matrix snapshot of roadmap commit ${matrix.roadmapCommit}: ${count(matrix.tools.length, 'tool')}.`];
  if (planned.created.length > 0) {
    lines.push(`${check ? 'Would create' : 'Created'} ${count(planned.created.length, 'note')}:`);
    lines.push(...planned.created.map((note) => `  ${note.path}`));
  }
  if (planned.changed.length > 0) {
    lines.push(`${check ? 'Would change' : 'Changed'} ${count(planned.changed.length, 'note')}:`);
    lines.push(...planned.changed.map((note) => `  ${note.path}: ${note.parts.join(', ')}`));
  }
  if (planned.notInSnapshot.length > 0) {
    lines.push(
      `${count(planned.notInSnapshot.length, 'note')} not in the snapshot, ` +
        `${check ? 'which a run leaves' : 'left'} as ${planned.notInSnapshot.length === 1 ? 'it is' : 'they are'}:`,
    );
    lines.push(...planned.notInSnapshot.map((notePath) => `  ${notePath}`));
  }
  if (planned.created.length + planned.changed.length === 0) {
    lines.push(check ? 'A run would change nothing.' : 'Nothing changed.');
  } else {
    lines.push(`${count(planned.unchanged, 'note')} already up to date.`);
  }
  if (check) lines.push('Check mode: nothing was written.');

  const skipped = planned.skipped.map((note) => `  ${note.path}: ${note.problem}`);
  return {
    exitCode: skipped.length > 0 ? 1 : 0,
    stdout: `${lines.join('\n')}\n`,
    stderr:
      skipped.length > 0
        ? `generate ${check ? 'would skip' : 'skipped'} ${count(skipped.length, 'note')} it cannot read safely:\n` +
          `${skipped.join('\n')}\n${check ? 'A run would write the rest.' : 'The rest was written.'}\n`
        : '',
  };
}
