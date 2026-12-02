// The read module's view of the vault. Every read of a note goes through here:
// nothing else in the repo opens a file under the vault, so a derived index can
// replace the in-memory parse later.
import fs from 'node:fs';
import path from 'node:path';

const VAULT_DIR_ENV = 'AGENTIC_OS_VAULT_DIR';
const DEFAULT_VAULT_DIR = 'vault';

/** The folder of each kind of generated note. Folders are flat by note type. */
export const NOTE_FOLDERS = {
  tool: 'tools',
  cluster: 'clusters',
  tier: 'tiers',
  need: 'needs',
} as const;

/** The folder of the tool notes, one `<id>.md` per tool. */
export const TOOLS_FOLDER = NOTE_FOLDERS.tool;

/** The folder of the free notes, the only notes the generator never writes. */
export const FREE_NOTES_FOLDER = 'notes';

/** The vault's index, at its root. */
export const INDEX_FILE = 'index.md';

/** The move log, at the vault's root. */
export const MOVE_LOG_FILE = 'log.md';

const NOTE_EXTENSION = '.md';

/** A file name or path without its `.md` extension. */
export function stem(name: string): string {
  return name.endsWith(NOTE_EXTENSION) ? name.slice(0, -NOTE_EXTENSION.length) : name;
}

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

/** The path of a note inside the vault: `<folder>/<id>.md`. */
export function notePath(folder: string, id: string): string {
  return `${folder}/${id}${NOTE_EXTENSION}`;
}

/** Every note in one folder of the vault, in the order of their ids. None when the folder is not there. */
export function readNoteFiles(vault: string, folder: string): NoteFile[] {
  const dir = path.join(vault, folder);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(NOTE_EXTENSION))
    .map((entry) => entry.name.slice(0, -NOTE_EXTENSION.length))
    .sort()
    .map((id) => ({ id, path: notePath(folder, id), source: fs.readFileSync(path.join(dir, `${id}${NOTE_EXTENSION}`), 'utf8') }));
}

/** The names of the markdown files at the vault's root, such as the index and the move log. */
export function readRootFileNames(vault: string = vaultDir()): string[] {
  if (!fs.existsSync(vault)) return [];
  return fs
    .readdirSync(vault, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(NOTE_EXTENSION))
    .map((entry) => entry.name)
    .sort();
}

/** Every tool note in the vault, in the order of their ids. None when the vault is not there yet. */
export function readToolNoteFiles(vault: string = vaultDir()): NoteFile[] {
  return readNoteFiles(vault, TOOLS_FOLDER);
}

/** The vault's index as text, or null when there is none yet. */
export function readIndexFile(vault: string = vaultDir()): string | null {
  const file = path.join(vault, INDEX_FILE);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/**
 * Every markdown file the vault layout does not have, as a path inside the
 * vault: a file at the root other than the index and the move log, and a file
 * in a folder other than the note folders, or below one, since folders are
 * flat by note type. Folders whose name starts with a dot, such as Obsidian's
 * `.obsidian` and `.trash`, are not part of the layout and are passed over.
 */
export function readStrayMarkdownPaths(vault: string = vaultDir()): string[] {
  if (!fs.existsSync(vault)) return [];
  const flatFolders = new Set<string>([...Object.values(NOTE_FOLDERS), FREE_NOTES_FOLDER]);
  const rootFiles = new Set([INDEX_FILE, MOVE_LOG_FILE]);
  const stray: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of fs.readdirSync(path.join(vault, relative), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile() && entry.name.endsWith(NOTE_EXTENSION)) {
        const parts = child.split('/');
        const expected = parts.length === 1 ? rootFiles.has(child) : parts.length === 2 && flatFolders.has(parts[0] ?? '');
        if (!expected) stray.push(child);
      }
    }
  };
  walk('');
  return stray.sort();
}
