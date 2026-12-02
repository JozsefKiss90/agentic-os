// normalise [<id>]: put a note into normal form, so that an edit made in
// Obsidian is brought back without anyone typing.
//
// With an id it puts that one note into normal form by splice (see
// engine/translate/normal-form.ts): every byte outside the keys that change is
// the byte that was there, the note's meaning is unchanged, and a second run
// changes no byte. With no id it lists the notes that are not in normal form
// and writes nothing. It never commits.
//
// A note must pass its schema first: normal form is defined on the keys and
// values the schema allows, and lint reports a note that fails it as an error.
import { isDeepStrictEqual } from 'node:util';
import { type CommandResult, type Env, count } from '../command-result';
import { FREE_NOTES_FOLDER, NOTE_FOLDERS, type NoteFile, parseNote, readNoteFiles, vaultDir } from '../read';
import { NORMAL_FORM, type NoteType } from '../schema/normal-form';
import { normaliseFrontmatter, readMeaning } from '../translate';
import { writeFiles } from '../write-files';

export const NORMALISE_USAGE = 'Usage: normalise [<id>]';

type TypedNote = NoteFile & { type: NoteType };

/** Every note with frontmatter of its own: the generated notes and the free notes, each with its note type. */
function readNotes(vault: string): TypedNote[] {
  const folders: [NoteType, string][] = [...(Object.entries(NOTE_FOLDERS) as [NoteType, string][]), ['note', FREE_NOTES_FOLDER]];
  return folders.flatMap(([type, folder]) => readNoteFiles(vault, folder).map((file) => ({ ...file, type })));
}

type Checked = { ok: true; problems: string[]; source: string } | { ok: false; problem: string };

/** The note through its schema, then in normal form. */
function check(file: TypedNote): Checked {
  const parsed = parseNote(file.source);
  if (!parsed.ok) return { ok: false, problem: `fails its schema: ${parsed.problem}` };
  const frontmatter = Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value]));
  const schema = NORMAL_FORM[file.type].schema.safeParse(frontmatter);
  if (!schema.success) {
    const [issue] = schema.error.issues;
    const where = issue !== undefined && issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
    return { ok: false, problem: `fails its schema${where}: ${issue?.message ?? 'it is not valid'}` };
  }
  return normaliseFrontmatter(parsed.note, file.type);
}

function refuse(problem: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `normalise refused: ${problem}\nNothing was written.\n` };
}

/** Lists the notes that pass their schema and are not in normal form. Writes nothing. */
function list(notes: TypedNote[]): CommandResult {
  const out: string[] = [];
  let unchecked = 0;
  const byPath = [...notes].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const file of byPath) {
    const checked = check(file);
    if (!checked.ok) unchecked += 1;
    else if (checked.problems.length > 0) out.push(`  ${file.path}: ${checked.problems.join('; ')}`);
  }
  const lines =
    out.length === 0
      ? ['Every note is in normal form.']
      : [`${count(out.length, 'note')} ${out.length === 1 ? 'is' : 'are'} not in normal form:`, ...out, 'Run `normalise <id>` to put one into normal form.'];
  if (unchecked > 0) {
    lines.push(`${count(unchecked, 'note')} could not be checked, since ${unchecked === 1 ? 'it fails its' : 'they fail their'} schema; run lint to see why.`);
  }
  lines[lines.length - 1] += ' Nothing was written.';
  return { exitCode: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
}

export function normalise(args: string[], env: Env = process.env): CommandResult {
  const [id, unknown] = args;
  if (unknown !== undefined || id?.startsWith('-')) {
    return { exitCode: 2, stdout: '', stderr: `normalise: it does not know "${unknown ?? id}".\n${NORMALISE_USAGE}\n` };
  }
  const vault = vaultDir(env);
  const notes = readNotes(vault);
  if (id === undefined) return list(notes);

  // Ids are compared without regard to case.
  const matches = notes.filter((file) => file.id.toLowerCase() === id.toLowerCase());
  const [file] = matches;
  if (file === undefined) return refuse(`the vault has no note ${id}.`);
  if (matches.length > 1) {
    const apartFromCase = matches.some((match) => match.id !== file.id) ? ', apart from case' : '';
    return refuse(`more than one note is named ${id}${apartFromCase}: ${matches.map((match) => match.path).join(', ')}.`);
  }

  const checked = check(file);
  if (!checked.ok) return refuse(`${file.path} cannot be put into normal form: ${checked.problem}.`);
  if (checked.problems.length === 0) {
    return { exitCode: 0, stdout: `${file.path} is already in normal form. Nothing was written.\n`, stderr: '' };
  }
  // The splice reads every value back; the meaning is compared as well, so nothing the round trip promises can change.
  if (!isDeepStrictEqual(readMeaning(checked.source), readMeaning(file.source))) {
    return refuse(`${file.path} would not mean the same in normal form.`);
  }
  try {
    writeFiles(vault, [{ path: file.path, content: checked.source }], 'normalise');
  } catch (error) {
    return refuse(`${file.path} could not be written: ${(error as Error).message}`);
  }
  return {
    exitCode: 0,
    stdout:
      `Put ${file.path} into normal form:\n${checked.problems.map((problem) => `  - ${problem}`).join('\n')}\n` +
      'Nothing is committed for you: review the change and commit it.\n',
    stderr: '',
  };
}
