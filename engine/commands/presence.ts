// presence <id> standing|triggered [--probe <probe> | --active-declared yes|no]
// presence <id> --clear [--probe <probe> | --active-declared yes|no]
//
// Sets or clears the `presence` override on a tool note, for a tool its kind
// family misjudges. It is not a move, so the move log gains no line. The
// override changes what an implemented tool needs: a standing one has exactly
// one of a probe and a declared activity, so making it standing takes one
// (unless the note has one already), and making it triggered removes them.
//
// The key is written by splice; everything is read and checked before the
// first byte is written; the commit is left to the partner.
import type { CommandResult, Env } from '../core/command-result';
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
  usage as usageFor,
  writeToolNote,
} from './move';

export const PRESENCE_USAGE =
  'Usage: presence <id> standing|triggered|--clear [--probe <process:…|port:…|http:…|file:…> | --active-declared yes|no]';

const ACTIVITY_KEYS = ['probe', 'active_declared'] as const;

function refuse(problem: string): CommandResult {
  return refuseFor('presence', problem);
}

function usage(problem: string): CommandResult {
  return usageFor('presence', PRESENCE_USAGE, problem);
}

export function presence(args: string[], env: Env = process.env): CommandResult {
  const flags = parseFlags(args, ['--probe', '--active-declared'], ['--clear']);
  if ('problem' in flags) return usage(flags.problem);
  const [id, value, extra] = flags.positionals;
  if (extra !== undefined) return usage(`it does not know "${extra}".`);
  if (id === undefined) return usage('it needs the id of the tool whose presence to set.');
  const clear = flags.switches.has('--clear');
  if (value === undefined && !clear) return usage('give standing, triggered or --clear.');
  if (value !== undefined && clear) return usage('give standing, triggered or --clear, not more than one.');
  const probe = flags.values.get('--probe');
  const activeDeclared = flags.values.get('--active-declared');

  const problems: string[] = [];
  if (value !== undefined) {
    if (schemaProblem('presence', value) !== null) problems.push(`presence: must be standing or triggered, and "${value}" is neither`);
  }
  if (probe !== undefined) {
    const problem = /[\r\n]/.test(probe) ? 'probe: must be on one line' : schemaProblem('probe', probe);
    if (problem !== null) problems.push(problem);
  }
  if (activeDeclared !== undefined) {
    const problem = schemaProblem('active_declared', activeDeclared);
    if (problem !== null) problems.push(`${problem} (yes or no)`);
  }
  if (problems.length > 0) {
    return refuse(`the presence of ${id} cannot be set with what was given:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }

  const at = readToolNoteAt(env, id);
  if ('problem' in at) return refuse(at.problem);
  const partner = partnerOf(at.vault, env);
  if ('problem' in partner) return refuse(partner.problem);
  const { tool, file } = at;
  const current = at.value('presence');

  const after = effectivePresence(at, value);
  if ('problem' in after) return refuse(after.problem);
  const implemented = at.value('status') === 'implemented';
  const given = probe !== undefined || activeDeclared !== undefined;
  const changes: FrontmatterChange[] = [];
  const removed: string[] = [];

  if (value !== undefined) changes.push(entry('presence', value));
  else if (current !== undefined) changes.push(removal('presence'));

  if (after.presence === 'triggered') {
    if (given) return refuse(`${tool.id} would be a triggered tool, which takes neither a probe nor active_declared.`);
    for (const key of ACTIVITY_KEYS) {
      const stale = at.value(key);
      if (stale === undefined) continue;
      changes.push(removal(key));
      removed.push(`Removed ${key} (${JSON.stringify(stale)}) from ${tool.id}: a triggered tool takes neither a probe nor active_declared.\n`);
    }
  } else if (given) {
    if (!implemented) return refuse(`only an implemented tool takes a probe or active_declared, and ${tool.id} is ${String(at.value('status'))}.`);
    if (probe !== undefined && activeDeclared !== undefined) {
      return refuse(`${tool.id} would be a standing tool, which has exactly one of probe and active_declared: give --probe or --active-declared, not both.`);
    }
    const [givenKey, otherKey] = probe !== undefined ? (['probe', 'active_declared'] as const) : (['active_declared', 'probe'] as const);
    changes.push(entry(givenKey, (probe ?? activeDeclared) as string));
    const stale = at.value(otherKey);
    if (stale !== undefined) {
      changes.push(removal(otherKey));
      removed.push(`Removed ${otherKey} (${JSON.stringify(stale)}) from ${tool.id}: a standing tool has exactly one of probe and active_declared.\n`);
    }
  } else if (implemented) {
    const held = ACTIVITY_KEYS.filter((key) => at.value(key) !== undefined);
    if (held.length === 0) {
      return refuse(`${tool.id} would be an implemented standing tool, which needs a probe or active_declared: give --probe or --active-declared.`);
    }
    if (held.length > 1) {
      return refuse(`${tool.id} would be a standing tool, which has exactly one of probe and active_declared, and its note has both: give the one to keep with --probe or --active-declared.`);
    }
  }

  const spliced = spliceToolNote(at, changes);
  if ('problem' in spliced) return refuse(spliced.problem);
  if (spliced.source === file.source) {
    const unchanged = current === undefined && value === undefined ? `${tool.id} has no presence override` : `${tool.id} is already ${String(current)}`;
    return { exitCode: 0, stdout: `${unchanged}; nothing was changed.\n`, stderr: '' };
  }

  const failed = writeToolNote('presence', at, spliced.source, null);
  if (failed !== null) return refuse(failed.problem);

  // --clear on a note with no override changed only the activity given with it.
  const what =
    value !== undefined
      ? `Set the presence of ${tool.id} to ${value}`
      : current !== undefined
        ? `Cleared the presence override of ${tool.id}; it is ${after.presence}, from its kind family`
        : `${tool.id} has no presence override; it is ${after.presence}, from its kind family. ` +
          `Set its ${probe !== undefined ? 'probe' : 'active_declared'} to ${JSON.stringify(probe ?? activeDeclared)}`;
  return {
    exitCode: 0,
    stdout: `${what}, as ${partner.handle}.\nWrote ${file.path} in ${at.vault}.\n${removed.join('')}Nothing is committed for you: review the change and commit it.\n`,
    stderr: '',
  };
}
