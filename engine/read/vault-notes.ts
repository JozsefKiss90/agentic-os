// Every note of the vault with frontmatter of its own, each with its note type,
// and a note read through the one schema of its type. Lint, normalise and the
// routes all read notes through here, so each reports a note that fails its
// schema in the same words, and an agent or Jarvis never parses frontmatter by
// guesswork.
import type { z } from 'zod';
import type { FreeNote } from '../schema/free-note';
import { NORMAL_FORM, type NoteType } from '../schema/normal-form';
import type { ClusterNote, NeedNote, TierNote } from '../schema/place-notes';
import type { ToolNote } from '../schema/tool-note';
import { missingForStatus } from '../schema/tool-note-status';
import { type ParsedNote, parseNote } from './note';
import { FREE_NOTES_FOLDER, NOTE_FOLDERS, type NoteFile, readNoteFiles } from './vault';

export type TypedNoteFile = NoteFile & { type: NoteType };

/** The folder of each note type, generated notes first, then the free notes. */
const FOLDERS: readonly [NoteType, string][] = [...(Object.entries(NOTE_FOLDERS) as [NoteType, string][]), ['note', FREE_NOTES_FOLDER]];

/** Every tool, cluster, tier, need and free note of the vault, folder by folder, each in id order. */
export function readTypedNoteFiles(vault: string): TypedNoteFile[] {
  return FOLDERS.flatMap(([type, folder]) => readNoteFiles(vault, folder).map((file) => ({ ...file, type })));
}

/** The frontmatter as the schema of its note type reads it. */
export type TypedFrontmatter =
  | { kind: 'tool'; data: ToolNote }
  | { kind: 'cluster'; data: ClusterNote }
  | { kind: 'tier'; data: TierNote }
  | { kind: 'need'; data: NeedNote }
  | { kind: 'note'; data: FreeNote };

export type SchemaCheck = {
  /** The frontmatter as its schema read it, when the schema passes; a tool whose status lacks keys still reads. */
  parsed: TypedFrontmatter | null;
  /** Each way the note fails its schema, in the words lint reports it; empty when it passes. */
  problems: string[];
};

function issueProblems(issue: z.core.$ZodIssue): string[] {
  if (issue.code === 'unrecognized_keys') return issue.keys.map((key) => `an unknown frontmatter key: ${key}`);
  const where = issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
  return [`fails its schema${where}: ${issue.message}`];
}

/**
 * The frontmatter through the schema of its note type: each unknown key is a
 * problem of its own, and a tool whose status lacks the keys it requires fails
 * its schema.
 */
export function checkFrontmatter(type: NoteType, frontmatter: Record<string, unknown>): SchemaCheck {
  const read = NORMAL_FORM[type].schema.safeParse(frontmatter);
  if (!read.success) return { parsed: null, problems: read.error.issues.flatMap(issueProblems) };
  const parsed = { kind: type, data: read.data } as TypedFrontmatter;
  if (parsed.kind !== 'tool') return { parsed, problems: [] };
  const missing = missingForStatus(parsed.data);
  return { parsed, problems: missing.length > 0 ? [`fails its schema: status ${parsed.data.status} requires ${missing.join(', ')}`] : [] };
}

/** The note's frontmatter as plain data, keyed as written. */
export function frontmatterOf(note: ParsedNote): Record<string, unknown> {
  return Object.fromEntries(note.entries.map((entry) => [entry.key, entry.value]));
}

export type ValidatedNote =
  | { ok: true; frontmatter: Record<string, unknown> }
  /** Each line names one way the note fails its schema, as lint reports it. */
  | { ok: false; problems: string[] };

/**
 * The note's frontmatter through the schema of its type, as lint reads it: a
 * note without readable frontmatter fails, an unknown key fails, and a tool
 * whose status lacks the keys it requires fails.
 */
export function validateNote(file: Pick<TypedNoteFile, 'source' | 'type'>): ValidatedNote {
  const parsed = parseNote(file.source);
  if (!parsed.ok) return { ok: false, problems: [`fails its schema: ${parsed.problem}`] };
  const checked = checkFrontmatter(file.type, frontmatterOf(parsed.note));
  if (checked.parsed === null || checked.problems.length > 0) return { ok: false, problems: checked.problems };
  return { ok: true, frontmatter: checked.parsed.data };
}
