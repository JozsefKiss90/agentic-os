// The text of the move log, `log.md` at the vault root: one line per move,
// newest last. engine/read/move-log.ts reads these lines back.
import { wikilink } from './text';

/** The heading a new move log starts with. */
export const MOVE_LOG_HEADING = '# Move log\n\n';

/** A code span holding `text` exactly, whatever backticks it has. */
export function codeSpan(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

export type MoveLine = {
  date: string;
  tool: { id: string; name: string };
  from: string;
  to: string;
  handle: string;
  /** The evidence of a promotion, the reason of a retirement. */
  note: string;
  /** The tool that replaces a retired one, when the partner named it. */
  replacedBy?: { id: string; name: string };
};

/**
 * One move log line: date, wikilink to the tool, from and to, partner handle,
 * and the evidence or reason in a code span, so no text of the partner's can
 * start a construct outside the feature list. A retirement may end with the
 * replacing tool.
 */
export function moveLogLine(move: MoveLine): string {
  const replaced = move.replacedBy === undefined ? '' : ` · replaced by ${wikilink(move.replacedBy.id, move.replacedBy.name)}`;
  return `- ${move.date} · ${wikilink(move.tool.id, move.tool.name)} · ${move.from} → ${move.to} · ${move.handle} · ${codeSpan(move.note)}${replaced}`;
}

/** The move log with `line` appended, or a new log holding only it. */
export function appendMoveLine(log: string | null, line: string): string {
  if (log === null) return `${MOVE_LOG_HEADING}${line}\n`;
  return `${log}${log === '' || log.endsWith('\n') ? '' : '\n'}${line}\n`;
}
