// The read module's view of the move log: `log.md` at the vault root, one line
// per move, newest last, as engine/note/move-log.ts writes it. Also the log as
// it stood at a commit, and the commit author of each of its lines, which lint
// reads to keep the log append-only and its moves made by partners.
import fs from 'node:fs';
import path from 'node:path';
import { git, gitToplevel, runGit, unreadableRepo } from '../core/git';
import { MOVE_LOG_FILE } from './vault';

/** The move log as text, or null when no move has been made yet. */
export function readMoveLog(vault: string): string | null {
  const file = path.join(vault, MOVE_LOG_FILE);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** One move, as its line in the log records it. */
export type Move = {
  /** The line's number in the log, from 1. */
  line: number;
  date: string;
  /** The tool's id, as the wikilink spells it. */
  toolId: string;
  from: string;
  to: string;
  handle: string;
};

export type MoveLogRead = {
  moves: Move[];
  /** The numbers of the list items that do not read as a move. */
  unreadable: number[];
};

/** The lines of a text, without their line breaks. A final line break does not start a line. */
export function logLines(text: string): string[] {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

const MOVE_LINE = /^- (\d{4}-\d{2}-\d{2}) · \[\[([^\]|\\#]+)(?:\\?\|[^\]]*)?\]\] · ([a-z]+) → ([a-z]+) · ([a-z][a-z0-9-]*) · .+$/;

/** The moves of a move log. Every list item is a move; other lines (the heading, blank lines) are passed over. */
export function parseMoveLog(text: string): MoveLogRead {
  const read: MoveLogRead = { moves: [], unreadable: [] };
  logLines(text).forEach((line, index) => {
    if (!/^[-*+]\s/.test(line)) return;
    const match = MOVE_LINE.exec(line);
    if (match === null) {
      read.unreadable.push(index + 1);
      return;
    }
    const [, date, toolId, from, to, handle] = match as unknown as [string, string, string, string, string, string];
    read.moves.push({ line: index + 1, date, toolId: toolId.trim(), from, to, handle });
  });
  return read;
}

/**
 * The commit the vault's move log is compared with: the merge base of HEAD and
 * `ref` when one is given, else HEAD. Null when no ref is given and the vault
 * is not in a git checkout with a commit, so there is nothing to compare with.
 * `problem` is a wrong `ref`; `failed` is a git that cannot read the vault's
 * repo, which leaves nothing known about the move log's history.
 */
export function moveLogBase(vault: string, ref?: string): { commit: string | null } | { problem: string } | { failed: string } {
  const checkout = gitToplevel(vault, `the vault at ${vault}`);
  if ('problem' in checkout) return { failed: checkout.problem };
  if (checkout.toplevel === null) {
    return ref === undefined ? { commit: null } : { problem: `the vault at ${vault} is not in a git checkout, so --base cannot be used` };
  }
  // --quiet makes a missing HEAD exit without a message, so a message means git failed.
  const read = runGit(vault, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if ('stderr' in read && read.stderr.trim() !== '') return { failed: unreadableRepo(`the vault at ${vault}`, read.stderr) };
  const head = 'stdout' in read ? read.stdout : null;
  if (ref === undefined) return { commit: head === null ? null : head.toString('utf8').trim() };
  const named = git(vault, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  if (named === null) return { problem: `--base ${ref} does not name a commit` };
  if (head === null) return { problem: 'the vault\'s repo has no commit yet, so it has no merge base with --base' };
  const base = git(vault, ['merge-base', 'HEAD', named.toString('utf8').trim()]);
  if (base === null) return { problem: `HEAD and --base ${ref} have no merge base` };
  return { commit: base.toString('utf8').trim() };
}

/** The move log as it stood at `commit`, or null when the commit has none. */
export function readMoveLogAt(vault: string, commit: string): string | null {
  const shown = git(vault, ['show', `${commit}:./${MOVE_LOG_FILE}`]);
  return shown === null ? null : shown.toString('utf8');
}

/**
 * The commit author email of each committed line of the move log as it is in
 * the working tree, by line number. A line not committed yet has none. Empty
 * when the log is not in git.
 */
export function readMoveLogAuthors(vault: string): Map<number, string> {
  const authors = new Map<number, string>();
  const blame = git(vault, ['blame', '--line-porcelain', '--', MOVE_LOG_FILE]);
  if (blame === null) return authors;
  let line = 0;
  let committed = false;
  for (const text of blame.toString('utf8').split('\n')) {
    const header = /^([0-9a-f]{40,64}) \d+ (\d+)/.exec(text);
    if (header !== null) {
      line = Number(header[2]);
      committed = !/^0+$/.test(header[1] as string);
      continue;
    }
    const mail = /^author-mail <(.*)>$/.exec(text);
    if (mail !== null && committed) authors.set(line, mail[1] as string);
  }
  return authors;
}
