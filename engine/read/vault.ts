// The read module's view of the vault. Every read of a note goes through here:
// nothing else in the repo opens a file under the vault, so a derived index can
// replace the in-memory parse later.
import fs from 'node:fs';
import path from 'node:path';

const VAULT_DIR_ENV = 'AGENTIC_OS_VAULT_DIR';
const DEFAULT_VAULT_DIR = 'vault';

/** The folder of the vault that holds the tool notes, one `<id>.md` per tool. */
export const TOOLS_FOLDER = 'tools';

const NOTE_EXTENSION = '.md';

/**
 * Where the vault lives. Commands are run from the repo root, so the default is
 * relative to the working folder; the environment variable lets a test point
 * somewhere else.
 */
export function vaultDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const override = env[VAULT_DIR_ENV];
  return path.resolve(override && override.length > 0 ? override : DEFAULT_VAULT_DIR);
}

export type NoteFile = {
  /** The file name without its extension: the note's id, as the file spells it. */
  id: string;
  /** The path inside the vault, with forward slashes: `tools/<id>.md`. */
  path: string;
  /** The whole file, as text. */
  source: string;
};

/** The path of a tool note inside the vault. */
export function toolNotePath(id: string): string {
  return `${TOOLS_FOLDER}/${id}${NOTE_EXTENSION}`;
}

/** Every tool note in the vault, in the order of their file names. None when the vault is not there yet. */
export function readToolNoteFiles(vault: string = vaultDir()): NoteFile[] {
  const folder = path.join(vault, TOOLS_FOLDER);
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(NOTE_EXTENSION))
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const id = name.slice(0, -NOTE_EXTENSION.length);
      return { id, path: toolNotePath(id), source: fs.readFileSync(path.join(folder, name), 'utf8') };
    });
}
