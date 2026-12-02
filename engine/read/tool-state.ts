// The read module's view of what the tool state file is built from: the tool
// notes that pass their schema, and the vault's commit. Also the tool state
// file itself, as a roadmap checkout holds it.
import fs from 'node:fs';
import { type Refusable } from '../core/command-result';
import { git, gitToplevel, runGit, unreadableRepo } from '../core/git';
import { type ToolNote, toolNoteSchema } from '../schema/tool-note';
import { type ToolState, toolStateSchema } from '../schema/tool-state';
import { parseNote } from './note';
import { readToolNoteFiles } from './vault';

/** Where the roadmap repo keeps the tool state file, inside its checkout. */
export const ROADMAP_TOOL_STATE_FILE = 'tool-discovery/tool-state.json';

/** Every tool note that passes its schema, in the order of their ids. Lint reports the others. */
export function readToolNotes(vault: string): ToolNote[] {
  return readToolNoteFiles(vault).flatMap((file) => {
    const parsed = parseNote(file.source);
    if (!parsed.ok) return [];
    const note = toolNoteSchema.safeParse(Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value])));
    return note.success ? [note.data] : [];
  });
}

/**
 * The last commit that changed the vault folder, so a commit elsewhere in the
 * repo does not change it. Null when the vault is not in a git checkout or has
 * no commit.
 */
export function readVaultCommit(vault: string): string | null {
  const log = git(vault, ['log', '-1', '--format=%H', '--', '.']);
  const commit = log?.toString('utf8').trim() ?? '';
  return commit === '' ? null : commit;
}

/**
 * The paths of the vault's uncommitted changes, untracked files among them, as
 * `git status --porcelain` lists them; null when the vault is not in a git
 * checkout, and git's reason when it cannot read the checkout.
 */
export function readVaultChanges(vault: string): Refusable<string[] | null> {
  const what = `the vault at ${vault}`;
  const checkout = gitToplevel(vault, what);
  if ('problem' in checkout) return checkout;
  if (checkout.toplevel === null) return null;
  const status = runGit(vault, ['status', '--porcelain', '--untracked-files=all', '--', '.']);
  if ('stderr' in status) return { problem: unreadableRepo(what, status.stderr) };
  return status.stdout
    .toString('utf8')
    .split('\n')
    .filter((line) => line.length > 0);
}

/** A tool state file's text read through its schema, or why it cannot be. */
export function parseToolState(text: string): { state: ToolState } | { problem: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { problem: `it is not valid JSON: ${(error as Error).message}` };
  }
  const parsed = toolStateSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue !== undefined && issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    return { problem: `it is not a tool state file this version can read: ${where}${issue?.message ?? 'unknown problem'}` };
  }
  return { state: parsed.data };
}

/**
 * The text of a file a command is about to write, or null when there is none,
 * so the command writes only bytes that differ and a second run changes no byte.
 */
export function readFileToReplace(file: string): string | null {
  return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
}
