// Lint's checks of the moves and of what they wrote: the move log is
// append-only from its merge base, each note's last-move keys agree with its
// last line in the log, each move's commit author maps to its handle on the
// partner list, `replaced_by` names another tool of the vault, and a triggered
// tool has no probe or declared activity.
import {
  MOVE_LOG_FILE,
  type Move,
  logLines,
  parseMoveLog,
  readMoveLog,
  readMoveLogAt,
  readMoveLogAuthors,
  readPartners,
  TOOLS_FOLDER,
} from '../read';
import { partnerHandle } from '../schema/partners';
import { derivedPresence } from '../schema/presence';
import type { ToolNote } from '../schema/tool-note';

type Problem = { path: string; message: string };

type Report = { errors: Problem[]; findings: Problem[] };

/** A tool note that passes its schema. */
export type LintedToolNote = { path: string; note: ToolNote };

export type MoveChecks = {
  /** The commit the move log must still hold every line of; null to skip that check. */
  base: string | null;
  /** The partner list's file; null to skip the commit author check. */
  partnersFile: string | null;
};

/** Ids are compared without regard to case. */
function idKey(id: string): string {
  return id.toLowerCase();
}

/**
 * Every line the move log had at the merge base must still be there, in
 * order: a line changed or removed is an error. Lines added after it are not.
 * Blank lines are passed over.
 */
function checkAppendOnly(log: string | null, before: string | null, report: Report): void {
  if (before === null) return;
  const old = logLines(before).map((text, index) => ({ text, line: index + 1 })).filter(({ text }) => text.trim() !== '');
  if (old.length === 0) return;
  if (log === null) {
    report.errors.push({ path: MOVE_LOG_FILE, message: `the move log was removed; it had ${old.length} lines at the merge base` });
    return;
  }
  const now = logLines(log);
  let cursor = 0;
  for (const { text, line } of old) {
    const found = now.indexOf(text, cursor);
    if (found === -1) {
      report.errors.push({ path: MOVE_LOG_FILE, message: `line ${line} of the move log at the merge base was changed or removed: ${text}` });
    } else {
      cursor = found + 1;
    }
  }
}

/** Where a note's last-move keys and its last line in the log disagree. */
function disagreements(note: ToolNote, move: Move): string[] {
  const pairs: [string, unknown, string][] = [
    ['status', note.status, move.to],
    ['moved_by', note.moved_by, move.handle],
    ['moved_on', note.moved_on, move.date],
    ['moved_from', note.moved_from, move.from],
  ];
  return pairs
    .filter(([, noted, logged]) => noted !== logged)
    .map(([key, noted, logged]) => `${key} is ${noted === undefined ? 'missing' : String(noted)} and the log says ${logged}`);
}

function checkLastMoves(moves: Move[], notes: LintedToolNote[], report: Report): void {
  const last = new Map<string, Move>();
  for (const move of moves) last.set(idKey(move.toolId), move);
  for (const { path, note } of notes) {
    const move = last.get(idKey(note.id));
    if (move === undefined) {
      if (note.moved_by !== undefined || note.moved_on !== undefined || note.moved_from !== undefined) {
        report.errors.push({ path, message: 'it has last-move keys and the move log has no line for it' });
      }
      continue;
    }
    const differ = disagreements(note, move);
    if (differ.length > 0) {
      report.errors.push({
        path,
        message: `its last-move keys disagree with its last line in the move log (line ${move.line}): ${differ.join('; ')}`,
      });
    }
  }
}

/** A committed move whose commit author is not the partner its line names. */
function checkAuthors(vault: string, moves: Move[], partnersFile: string, report: Report): void {
  const authors = readMoveLogAuthors(vault);
  const committed = moves.filter((move) => authors.has(move.line));
  if (committed.length === 0) return;
  let handleOf: (email: string) => string | null;
  try {
    const list = readPartners(partnersFile);
    handleOf = (email) => partnerHandle(list, email);
  } catch (error) {
    report.findings.push({ path: MOVE_LOG_FILE, message: `the commit authors of the moves were not checked: ${(error as Error).message}` });
    return;
  }
  for (const move of committed) {
    const email = authors.get(move.line) as string;
    const handle = handleOf(email);
    if (handle === move.handle) continue;
    const who = handle === null ? 'is not on the partner list' : `is ${handle} on the partner list`;
    report.findings.push({
      path: MOVE_LOG_FILE,
      message: `the move on line ${move.line} is recorded as ${move.handle}, and its commit author ${email} ${who}`,
    });
  }
}

/** The move log checks. Lint reads the log only through here. */
export function checkMoves(vault: string, notes: LintedToolNote[], checks: MoveChecks, report: Report): void {
  let log: string | null;
  try {
    log = readMoveLog(vault);
  } catch (error) {
    report.errors.push({ path: MOVE_LOG_FILE, message: `the move log cannot be read: ${(error as Error).message}` });
    return;
  }
  if (checks.base !== null) checkAppendOnly(log, readMoveLogAt(vault, checks.base), report);
  const read = parseMoveLog(log ?? '');
  for (const line of read.unreadable) report.errors.push({ path: MOVE_LOG_FILE, message: `line ${line} does not read as a move` });
  checkLastMoves(read.moves, notes, report);
  if (checks.partnersFile !== null) checkAuthors(vault, read.moves, checks.partnersFile, report);
}

/** `replaced_by` must name a tool of the vault other than the note's own. */
export function checkReplacedBy(notes: LintedToolNote[], toolIds: readonly string[], report: Report): void {
  const ids = new Set(toolIds.map(idKey));
  for (const { path, note } of notes) {
    if (note.replaced_by === undefined) continue;
    if (idKey(note.replaced_by) === idKey(note.id)) {
      report.errors.push({ path, message: 'replaced_by names the note\'s own id' });
    } else if (!ids.has(idKey(note.replaced_by))) {
      report.errors.push({ path, message: `replaced_by names ${note.replaced_by}, which is not a tool of the vault` });
    }
  }
}

/**
 * A probe or declared activity on a triggered tool, by the note's override or
 * else its kind family. A kind with no family is not judged. When the kind map
 * cannot be read, only an override decides, and a finding says the rest went unjudged.
 */
export function checkTriggeredActivity(
  notes: LintedToolNote[],
  kindMap: ReadonlyMap<string, string> | { problem: string },
  report: Report,
): void {
  if ('problem' in kindMap) {
    report.findings.push({ path: `${TOOLS_FOLDER}/`, message: `the presence of a tool without an override was not judged: ${kindMap.problem}` });
  }
  const families: ReadonlyMap<string, string> = 'problem' in kindMap ? new Map() : kindMap;
  for (const { path, note } of notes) {
    const presence = note.presence ?? derivedPresence(note.kind, families.get(note.kind) ?? null);
    if (presence !== 'triggered') continue;
    for (const key of ['probe', 'active_declared'] as const) {
      if (note[key] !== undefined) report.findings.push({ path, message: `${key} on a triggered tool, which has no activity to watch` });
    }
  }
}
