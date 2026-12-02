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
import { type CommandResult, type Env, count } from '../core/command-result';
import { type TypedNoteFile, checkFrontmatter, frontmatterOf, parseNote, readTypedNoteFiles, vaultDir } from '../read';
import { normaliseFrontmatter, readMeaning } from '../translate';
import { writeFiles } from '../core/write-files';

export const NORMALISE_USAGE = 'Usage: normalise [<id>]';

type Checked = { ok: true; problems: string[]; source: string } | { ok: false; problem: string };

/** The note through its schema, as lint reads it, then in normal form. */
function check(file: TypedNoteFile): Checked {
  const parsed = parseNote(file.source);
  if (!parsed.ok) return { ok: false, problem: `fails its schema: ${parsed.problem}` };
  const { problems } = checkFrontmatter(file.type, frontmatterOf(parsed.note));
  if (problems.length > 0) return { ok: false, problem: problems.join('; ') };
  return normaliseFrontmatter(parsed.note, file.type);
}

function refuse(problem: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `normalise refused: ${problem}\nNothing was written.\n` };
}

/** Lists the notes that pass their schema and are not in normal form. Writes nothing. */
function list(notes: TypedNoteFile[]): CommandResult {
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
  const notes = readTypedNoteFiles(vault);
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
