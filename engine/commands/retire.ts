// retire <id> --reason <text> [--replaced-by <id>]
//
// Moves a tool from implemented to retired. The partner gives a written reason
// and, where one exists, the tool that replaces it. The command writes the
// partner keys to the tool note by splice and appends one line to the move log.
// It leaves the commit to the partner. A retired tool can be promoted again;
// no command returns a tool to catalogued.
//
// Everything is read and checked before the first byte is written.
import type { CommandResult, Env } from '../core/command-result';
import { moveLogLine } from '../note/move-log';
import { MOVE_LOG_FILE, parseNote } from '../read';
import type { FrontmatterChange } from '../translate';
import {
  entry,
  findToolNoteFile,
  parseFlags,
  partnerOf,
  readToolNoteAt,
  refuse as refuseFor,
  removal,
  spliceToolNote,
  today,
  usage as usageFor,
  writeToolNote,
} from './move';

export const RETIRE_USAGE = 'Usage: retire <id> --reason <why it is retired> [--replaced-by <id of the tool that replaces it>]';

function refuse(problem: string): CommandResult {
  return refuseFor('retire', problem);
}

/** The replacing tool's id as its note spells it, and its name; or why it cannot replace this one. */
function replacingTool(vault: string, toolId: string, wanted: string): { id: string; name: string } | { problem: string } {
  if (wanted.toLowerCase() === toolId.toLowerCase()) return { problem: `replaced_by: ${toolId} cannot replace itself` };
  const file = findToolNoteFile(vault, wanted);
  if (file === null) return { problem: `replaced_by: there is no tool ${wanted} in the vault` };
  const note = parseNote(file.source);
  const name = note.ok ? note.note.entries.find((found) => found.key === 'name')?.value : undefined;
  return { id: file.id, name: typeof name === 'string' ? name : file.id };
}

export function retire(args: string[], env: Env = process.env): CommandResult {
  const flags = parseFlags(args, ['--reason', '--replaced-by'], []);
  if ('problem' in flags) return usageFor('retire', RETIRE_USAGE, flags.problem);
  const [id, extra] = flags.positionals;
  if (extra !== undefined) return usageFor('retire', RETIRE_USAGE, `it does not know "${extra}".`);
  if (id === undefined) return usageFor('retire', RETIRE_USAGE, 'it needs the id of the tool to retire.');
  const date = today(env);
  if (typeof date !== 'string') return refuse(date.problem);

  const at = readToolNoteAt(env, id);
  if ('problem' in at) return refuse(at.problem);
  const { tool, file } = at;

  const problems: string[] = [];
  const reason = flags.values.get('--reason')?.trim();
  if (reason === undefined || reason === '') problems.push('retired_reason is missing: give --reason and why the tool is retired');
  else if (/[\r\n]/.test(reason)) problems.push('retired_reason: must be on one line');
  const wanted = flags.values.get('--replaced-by');
  const replacement = wanted === undefined ? null : replacingTool(at.vault, tool.id, wanted);
  if (replacement !== null && 'problem' in replacement) problems.push(replacement.problem);
  if (problems.length > 0) {
    return refuse(`${tool.id} cannot be retired with what was given:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }

  const partner = partnerOf(at.vault, env);
  if ('problem' in partner) return refuse(partner.problem);

  const status = at.value('status');
  if (status !== 'implemented') {
    return refuse(`retire moves an implemented tool to retired, and ${tool.id} is ${typeof status === 'string' ? status : 'without a status'}.`);
  }

  const replacedBy = replacement as { id: string; name: string } | null;
  const replacedByChange: FrontmatterChange[] =
    replacedBy !== null ? [entry('replaced_by', replacedBy.id)] : at.value('replaced_by') !== undefined ? [removal('replaced_by')] : [];
  const spliced = spliceToolNote(at, [
    entry('status', 'retired'),
    entry('moved_by', partner.handle),
    entry('moved_on', date),
    entry('moved_from', 'implemented'),
    entry('retired_reason', reason as string),
    ...replacedByChange,
  ]);
  if ('problem' in spliced) return refuse(spliced.problem);

  const line = moveLogLine({
    date,
    tool,
    from: 'implemented',
    to: 'retired',
    handle: partner.handle,
    note: reason as string,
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
