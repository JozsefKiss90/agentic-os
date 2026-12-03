// retire <id> --reason <text> [--replaced-by <id>]
//
// Moves a tool from implemented to retired. The partner gives a written reason
// and, where one exists, the tool that replaces it. The command writes the
// partner keys to the tool note by splice and appends one line to the move log.
// It leaves the commit to the partner. A retired tool can be promoted again;
// no command returns a tool to catalogued.
//
// Everything is read and checked before the first byte is written.
import { type CommandResult, type Env, problemList, type Refusable, refuse as refuseFor, usage } from '../core/command-result';
import { today } from '../core/today';
import { moveLogLine } from '../note/move-log';
import { MOVE_LOG_FILE, parseNote } from '../read';
import type { FrontmatterChange } from '../translate';
import {
  entry,
  findToolNoteFile,
  parseFlags,
  partnerOf,
  readToolNoteAt,
  removal,
  spliceToolNote,
  type ToolNoteAt,
  writeToolNote,
} from './move';

export const RETIRE_USAGE = 'Usage: retire <id> --reason <why it is retired> [--replaced-by <id of the tool that replaces it>]';

function refuse(problem: string): CommandResult {
  return refuseFor('retire', problem);
}

/** The tool that replaces a retired one: its id as its note spells it, and its name. */
type Replacement = { id: string; name: string };

/** What the call asked for, once its shape is checked. */
type RetireArgs = { id: string; reason: string | undefined; wanted: string | undefined };

/** The id, reason and replacing tool the call names, or why its shape is wrong. */
function retireArgs(args: string[]): Refusable<RetireArgs> {
  const flags = parseFlags(args, ['--reason', '--replaced-by'], []);
  if ('problem' in flags) return flags;
  const [id, extra] = flags.positionals;
  if (extra !== undefined) return { problem: `it does not know "${extra}".` };
  if (id === undefined) return { problem: 'it needs the id of the tool to retire.' };
  return { id, reason: flags.values.get('--reason')?.trim(), wanted: flags.values.get('--replaced-by') };
}

/** The replacing tool, or why it cannot replace this one. */
function replacingTool(vault: string, toolId: string, wanted: string): Refusable<Replacement> {
  if (wanted.toLowerCase() === toolId.toLowerCase()) return { problem: `replaced_by: ${toolId} cannot replace itself` };
  const file = findToolNoteFile(vault, wanted);
  if (file === null) return { problem: `replaced_by: there is no tool ${wanted} in the vault` };
  const note = parseNote(file.source);
  const name = note.ok ? note.note.entries.find((found) => found.key === 'name')?.value : undefined;
  return { id: file.id, name: typeof name === 'string' ? name : file.id };
}

/** The reason and the replacing tool given, or every problem with them, one to a line. */
function retireValues(at: ToolNoteAt, { reason, wanted }: RetireArgs): Refusable<{ reason: string; replacedBy: Replacement | null }> {
  const problems: string[] = [];
  if (reason === undefined || reason === '') problems.push('retired_reason is missing: give --reason and why the tool is retired');
  else if (/[\r\n]/.test(reason)) problems.push('retired_reason: must be on one line');
  let replacedBy: Replacement | null = null;
  if (wanted !== undefined) {
    const found = replacingTool(at.vault, at.tool.id, wanted);
    if ('problem' in found) problems.push(found.problem);
    else replacedBy = found;
  }
  if (problems.length > 0) return { problem: `${at.tool.id} cannot be retired with what was given:\n${problemList(problems)}` };
  return { reason: reason as string, replacedBy };
}

export function retire(args: string[], env: Env = process.env): CommandResult {
  const call = retireArgs(args);
  if ('problem' in call) return usage('retire', RETIRE_USAGE, call.problem);
  const date = today(env);
  if (typeof date !== 'string') return refuse(date.problem);

  const at = readToolNoteAt(env, call.id);
  if ('problem' in at) return refuse(at.problem);
  const { tool, file } = at;

  const values = retireValues(at, call);
  if ('problem' in values) return refuse(values.problem);
  const { reason, replacedBy } = values;

  const partner = partnerOf(at.vault, env);
  if ('problem' in partner) return refuse(partner.problem);

  const status = at.value('status');
  if (status !== 'implemented') {
    return refuse(`retire moves an implemented tool to retired, and ${tool.id} is ${typeof status === 'string' ? status : 'without a status'}.`);
  }

  const replacedByChange: FrontmatterChange[] =
    replacedBy !== null ? [entry('replaced_by', replacedBy.id)] : at.value('replaced_by') !== undefined ? [removal('replaced_by')] : [];
  const spliced = spliceToolNote(at, [
    entry('status', 'retired'),
    entry('moved_by', partner.handle),
    entry('moved_on', date),
    entry('moved_from', 'implemented'),
    entry('retired_reason', reason),
    ...replacedByChange,
  ]);
  if ('problem' in spliced) return refuse(spliced.problem);

  const line = moveLogLine({
    date,
    tool,
    from: 'implemented',
    to: 'retired',
    handle: partner.handle,
    note: reason,
    ...(replacedBy !== null ? { replacedBy } : {}),
  });
  const failed = writeToolNote('retire', at, spliced.source, line);
  if (failed !== null) return refuse(failed.problem);

  return {
    exitCode: 0,
    stdout:
      `Retired ${tool.id}${replacedBy !== null ? `, replaced by ${replacedBy.id},` : ''} as ${partner.handle}.\n` +
      `Wrote ${file.path} and ${MOVE_LOG_FILE} in ${at.vault}.\n` +
      'Nothing is committed for you: review the change and commit it.\n',
    stderr: '',
  };
}
