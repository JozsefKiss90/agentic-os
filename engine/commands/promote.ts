// promote <id> --evidence <pointer> --attest [--probe <probe> | --active-declared yes|no] -- <invoke call…>
//
// Moves a tool from catalogued or retired to implemented. The partner gives the
// evidence, the side-effect-free call (everything after `--`, one argument per
// word) and the attestation of real use; for a standing tool also a probe or a
// declared activity. The command writes the partner keys to the tool note by
// splice and appends one line to the move log. It leaves the commit to the
// partner. A retired tool promoted again loses its retirement keys, which the
// move log keeps.
//
// It checks the shape of what it is given, not the thing itself: whether the
// tool can be found, reached and called is the health check's to say.
//
// Everything is read and checked before the first byte is written.
import type { CommandResult, Env } from '../core/command-result';
import { MOVE_LOG_FILE } from '../read';
import { moveLogLine } from '../note/move-log';
import type { FrontmatterChange } from '../translate';
import {
  effectivePresence,
  entry,
  parseFlags,
  partnerOf,
  readToolNoteAt,
  refuse as refuseFor,
  removal,
  schemaProblem,
  spliceToolNote,
  today,
  usage as usageFor,
  writeToolNote,
} from './move';

export const PROMOTE_USAGE =
  'Usage: promote <id> --evidence <path:…|config:…|url:…> --attest [--probe <process:…|port:…|http:…|file:…> | --active-declared yes|no] -- <invoke call…>';

/** The statuses promote moves a tool from. */
const PROMOTABLE: readonly string[] = ['catalogued', 'retired'];

type Args = {
  id: string;
  evidence?: string;
  probe?: string;
  activeDeclared?: string;
  attest: boolean;
  invoke: string[];
};

function parseArgs(args: string[]): Args | { problem: string } {
  const split = args.indexOf('--');
  const flags = parseFlags(split === -1 ? args : args.slice(0, split), ['--evidence', '--probe', '--active-declared'], ['--attest']);
  if ('problem' in flags) return flags;
  const [id, extra] = flags.positionals;
  if (extra !== undefined) return { problem: `it does not know "${extra}".` };
  if (id === undefined) return { problem: 'it needs the id of the tool to promote.' };
  return {
    id,
    evidence: flags.values.get('--evidence'),
    probe: flags.values.get('--probe'),
    activeDeclared: flags.values.get('--active-declared'),
    attest: flags.switches.has('--attest'),
    invoke: split === -1 ? [] : args.slice(split + 1),
  };
}

function refuse(problem: string): CommandResult {
  return refuseFor('promote', problem);
}

function usage(problem: string): CommandResult {
  return usageFor('promote', PROMOTE_USAGE, problem);
}

/** The values the partner gave, checked for shape. Each problem names its key. */
function checkValues(args: Args): string[] {
  const problems: string[] = [];
  if (args.evidence === undefined) problems.push('evidence is missing: give --evidence path:…, config:… or url:…');
  else if (/[\r\n]/.test(args.evidence)) problems.push('evidence: must be on one line');
  else {
    const problem = schemaProblem('evidence', args.evidence);
    if (problem !== null) problems.push(problem);
  }
  if (args.invoke.length === 0) problems.push('invoke is missing: give the call after --, one argument per word');
  else if (args.invoke.some((arg) => arg === '')) problems.push('invoke: an argument is empty');
  if (!args.attest) problems.push('usable_by and usable_on are missing: give --attest to attest that you have used the tool for real');
  if (args.probe !== undefined) {
    const problem = /[\r\n]/.test(args.probe) ? 'probe: must be on one line' : schemaProblem('probe', args.probe);
    if (problem !== null) problems.push(problem);
  }
  if (args.activeDeclared !== undefined) {
    const problem = schemaProblem('active_declared', args.activeDeclared);
    if (problem !== null) problems.push(`${problem} (yes or no)`);
  }
  return problems;
}

export function promote(args: string[], env: Env = process.env): CommandResult {
  const parsed = parseArgs(args);
  if ('problem' in parsed) return usage(parsed.problem);
  const date = today(env);
  if (typeof date !== 'string') return refuse(date.problem);

  const problems = checkValues(parsed);
  if (problems.length > 0) {
    return refuse(`${parsed.id} cannot be promoted with what was given:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
  const evidence = parsed.evidence as string;

  const at = readToolNoteAt(env, parsed.id);
  if ('problem' in at) return refuse(at.problem);
  const partner = partnerOf(at.vault, env);
  if ('problem' in partner) return refuse(partner.problem);
  const { tool, file } = at;

  const status = at.value('status');
  if (typeof status !== 'string' || !PROMOTABLE.includes(status)) {
    return refuse(
      `promote moves a catalogued or retired tool to implemented, and ${tool.id} is ${typeof status === 'string' ? status : 'without a status'}.`,
    );
  }

  const presence = effectivePresence(at, at.value('presence'));
  if ('problem' in presence) return refuse(presence.problem);
  const activity: FrontmatterChange[] = [];
  const removed: string[] = [];
  if (presence.presence === 'standing') {
    if (parsed.probe !== undefined && parsed.activeDeclared !== undefined) {
      return refuse(`${tool.id} is a standing tool, which has exactly one of probe and active_declared: give --probe or --active-declared, not both.`);
    }
    if (parsed.probe === undefined && parsed.activeDeclared === undefined) {
      return refuse(`${tool.id} is a standing tool, which needs a probe or active_declared: give --probe or --active-declared.`);
    }
    const [givenKey, otherKey] = parsed.probe !== undefined ? (['probe', 'active_declared'] as const) : (['active_declared', 'probe'] as const);
    activity.push(entry(givenKey, (parsed.probe ?? parsed.activeDeclared) as string));
    const stale = at.value(otherKey);
    if (stale !== undefined) {
      activity.push(removal(otherKey));
      removed.push(
        `Removed ${otherKey} (${JSON.stringify(stale)}) from ${tool.id}: a standing tool has exactly one of probe and active_declared.\n`,
      );
    }
  } else if (parsed.probe !== undefined || parsed.activeDeclared !== undefined) {
    return refuse(`${tool.id} is a triggered tool, which takes neither a probe nor active_declared.`);
  }

  // A retirement's keys say why the tool left; the move log keeps them once it is back.
  const retirement = (['retired_reason', 'replaced_by'] as const).filter((key) => at.value(key) !== undefined).map(removal);

  const spliced = spliceToolNote(at, [
    entry('status', 'implemented'),
    entry('evidence', evidence),
    entry('invoke', parsed.invoke),
    entry('usable_by', partner.handle),
    entry('usable_on', date),
    ...activity,
    entry('moved_by', partner.handle),
    entry('moved_on', date),
    entry('moved_from', status),
    ...retirement,
  ]);
  if ('problem' in spliced) return refuse(spliced.problem);

  const line = moveLogLine({ date, tool, from: status, to: 'implemented', handle: partner.handle, note: evidence });
  const failed = writeToolNote('promote', at, spliced.source, line);
  if (failed !== null) return refuse(failed.problem);

  return {
    exitCode: 0,
    stdout:
      `Promoted ${tool.id} from ${status} to implemented, as ${partner.handle}.\n` +
      `Wrote ${file.path} and ${MOVE_LOG_FILE} in ${at.vault}.\n` +
      removed.join('') +
      'Findable, available and invokable were not checked: the tool reads as "not checked" until the health check runs.\n' +
      'Nothing is committed for you: review the change and commit it.\n',
    stderr: '',
  };
}
