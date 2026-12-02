// Every note of the vault with frontmatter of its own, each with its note type,
// and a note read through the one schema of its type. The routes read notes
// through here, so an agent or Jarvis never parses frontmatter by guesswork.
import { NORMAL_FORM, type NoteType } from '../schema/normal-form';
import type { ToolNote } from '../schema/tool-note';
import { missingForStatus } from '../schema/tool-note-status';
import { parseNote } from './note';
import { FREE_NOTES_FOLDER, NOTE_FOLDERS, type NoteFile, readNoteFiles } from './vault';

export type TypedNoteFile = NoteFile & { type: NoteType };

/** The folder of each note type, generated notes first, then the free notes. */
const FOLDERS: readonly [NoteType, string][] = [...(Object.entries(NOTE_FOLDERS) as [NoteType, string][]), ['note', FREE_NOTES_FOLDER]];

/** Every tool, cluster, tier, need and free note of the vault, folder by folder, each in id order. */
export function readTypedNoteFiles(vault: string): TypedNoteFile[] {
  return FOLDERS.flatMap(([type, folder]) => readNoteFiles(vault, folder).map((file) => ({ ...file, type })));
}

export type ValidatedNote =
  | { ok: true; frontmatter: Record<string, unknown> }
  /** Each line names one way the note fails its schema. */
  | { ok: false; problems: string[] };

/**
 * The note's frontmatter through the schema of its type, as lint reads it: a
 * note without readable frontmatter fails, an unknown key fails, and a tool
 * whose status lacks the keys it requires fails.
 */
export function validateNote(file: Pick<TypedNoteFile, 'source' | 'type'>): ValidatedNote {
  const parsed = parseNote(file.source);
  if (!parsed.ok) return { ok: false, problems: [parsed.problem] };
  const frontmatter = Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value]));
  const read = NORMAL_FORM[file.type].schema.safeParse(frontmatter);
  if (!read.success) {
    return {
      ok: false,
      problems: read.error.issues.map((issue) => {
        if (issue.code === 'unrecognized_keys') return `an unknown frontmatter key: ${issue.keys.join(', ')}`;
        return issue.path.length > 0 ? `at ${issue.path.join('.')}: ${issue.message}` : issue.message;
      }),
    };
  }
  const data = read.data as Record<string, unknown>;
  if (file.type === 'tool') {
    const note = data as ToolNote;
    const missing = missingForStatus(note);
    if (missing.length > 0) return { ok: false, problems: [`status ${note.status} requires ${missing.join(', ')}`] };
  }
  return { ok: true, frontmatter: data };
}
