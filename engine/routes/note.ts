// The note route's answer: one note by id, as validated frontmatter, rendered
// HTML and its vault path. It reports and never changes anything: it reads
// through the read module and renders through the translate functions.
import type { Env } from '../core/command-result';
import { type TypedNoteFile, cachedOnVault, matrixSnapshotDir, readTypedNoteFiles, validateNote, vaultDir } from '../read';
import { markdownToHtml } from '../translate';
import type { RouteAnswer } from './answer';

export type NoteView = {
  /** The note's path inside the vault: `tools/<id>.md`. */
  path: string;
  /** The note type: tool, cluster, tier, need or note. */
  type: string;
  /** The frontmatter as its schema read it. */
  frontmatter: Record<string, unknown>;
  /** The note as HTML; a wikilink carries its target, alias and heading as data attributes. */
  html: string;
};

/**
 * The note whose file name is `id`, matched as written or else without regard
 * to case. An unknown id and a note that fails its schema are refused whole,
 * never answered with part of a note. Built in memory and kept by the read
 * module's cache until the snapshot or the vault changes.
 */
export function noteAnswer(id: string, env: Env = process.env): RouteAnswer<NoteView> {
  const vault = vaultDir(env);
  const notes = cachedOnVault('notes', matrixSnapshotDir(env), vault, () => readNotes(vault));
  const file = notes.byId.get(id) ?? notes.byKey.get(id.toLowerCase());
  if (file === undefined) return { status: 404, body: { error: `The vault has no note with the id ${id}.` } };
  let answer = notes.answers.get(file.path);
  if (answer === undefined) {
    answer = answerFor(file);
    notes.answers.set(file.path, answer);
  }
  return answer;
}

/** The vault's notes by id, and each note's answer once it has been asked for. */
type Notes = {
  byId: Map<string, TypedNoteFile>;
  /** By id without regard to case; the first note in folder order wins. */
  byKey: Map<string, TypedNoteFile>;
  answers: Map<string, RouteAnswer<NoteView>>;
};

function readNotes(vault: string): Notes {
  const notes: Notes = { byId: new Map(), byKey: new Map(), answers: new Map() };
  for (const file of readTypedNoteFiles(vault)) {
    if (!notes.byId.has(file.id)) notes.byId.set(file.id, file);
    if (!notes.byKey.has(file.id.toLowerCase())) notes.byKey.set(file.id.toLowerCase(), file);
  }
  return notes;
}

function answerFor(file: TypedNoteFile): RouteAnswer<NoteView> {
  const validated = validateNote(file);
  if (!validated.ok) {
    return { status: 422, body: { error: `The note ${file.path} fails its schema.`, path: file.path, problems: validated.problems } };
  }
  return { status: 200, body: { path: file.path, type: file.type, frontmatter: validated.frontmatter, html: markdownToHtml(file.source) } };
}
