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
import { type CommandResult, type Env, problemList, type Refusable, refuse as refuseFor, usage as usageFor } from '../core/command-result';
import type { Presence } from '../schema/presence';
import {
  ACTIVITY_KEYS,
  type Activity,
  type ActivityChanges,
  activityGiven,
  activityProblems,
  effectivePresence,
  entry,
  givenStandingActivity,
  parseFlags,
  partnerOf,
  readToolNoteAt,
  removal,
  schemaProblem,
  spliceToolNote,
  type ToolNoteAt,
  triggeredActivityProblem,
  writeToolNote,
} from './move';

export const PRESENCE_USAGE =
  'Usage: presence <id> standing|triggered|--clear [--probe <process:…|port:…|http:…|file:…> | --active-declared yes|no]';

function refuse(problem: string): CommandResult {
  return refuseFor('presence', problem);
}

function usage(problem: string): CommandResult {
  return usageFor('presence', PRESENCE_USAGE, problem);
}

/** What the call asked for, once its shape is checked. */
type PresenceArgs = { id: string; value: string | undefined; activity: Activity };

function presenceArgs(args: string[]): Refusable<PresenceArgs> {
  const flags = parseFlags(args, ['--probe', '--active-declared'], ['--clear']);
  if ('problem' in flags) return flags;
  const [id, value, extra] = flags.positionals;
  if (extra !== undefined) return { problem: `it does not know "${extra}".` };
  if (id === undefined) return { problem: 'it needs the id of the tool whose presence to set.' };
  const clear = flags.switches.has('--clear');
  if (value === undefined && !clear) return { problem: 'give standing, triggered or --clear.' };
  if (value !== undefined && clear) return { problem: 'give standing, triggered or --clear, not more than one.' };
  return { id, value, activity: { probe: flags.values.get('--probe'), activeDeclared: flags.values.get('--active-declared') } };
}

/** Every schema problem with the values given, before any file is read. */
function valueProblems(value: string | undefined, activity: Activity): string[] {
  const presenceProblem =
    value !== undefined && schemaProblem('presence', value) !== null ? [`presence: must be standing or triggered, and "${value}" is neither`] : [];
  return [...presenceProblem, ...activityProblems(activity)];
}

/** A triggered tool takes no activity: refuse one given, remove any the note holds. */
function triggeredChanges(at: ToolNoteAt, given: boolean): Refusable<ActivityChanges> {
  const id = at.tool.id;
  if (given) return { problem: triggeredActivityProblem(id, 'would be') };
  const result: ActivityChanges = { changes: [], removed: [] };
  for (const key of ACTIVITY_KEYS) {
    const stale = at.value(key);
    if (stale === undefined) continue;
    result.changes.push(removal(key));
    result.removed.push(`Removed ${key} (${JSON.stringify(stale)}) from ${id}: a triggered tool takes neither a probe nor active_declared.\n`);
  }
  return result;
}

/** A standing tool given an activity takes it, if it is implemented. */
function givenStandingChanges(at: ToolNoteAt, implemented: boolean, activity: Activity): Refusable<ActivityChanges> {
  if (!implemented) {
    return { problem: `only an implemented tool takes a probe or active_declared, and ${at.tool.id} is ${String(at.value('status'))}.` };
  }
  return givenStandingActivity(at, activity, 'would be');
}

/** An implemented standing tool given no activity must already hold exactly one. */
function heldStandingProblem(at: ToolNoteAt): { problem: string } | null {
  const id = at.tool.id;
  const held = ACTIVITY_KEYS.filter((key) => at.value(key) !== undefined);
  if (held.length === 0) {
    return { problem: `${id} would be an implemented standing tool, which needs a probe or active_declared: give --probe or --active-declared.` };
  }
  if (held.length > 1) {
    return {
      problem: `${id} would be a standing tool, which has exactly one of probe and active_declared, and its note has both: give the one to keep with --probe or --active-declared.`,
    };
  }
  return null;
}

/** The activity changes the tool's presence after the call needs. */
function activityChanges(at: ToolNoteAt, after: Presence, activity: Activity): Refusable<ActivityChanges> {
  const implemented = at.value('status') === 'implemented';
  const given = activityGiven(activity);
  if (after === 'triggered') return triggeredChanges(at, given);
  if (given) return givenStandingChanges(at, implemented, activity);
  const none: ActivityChanges = { changes: [], removed: [] };
  if (implemented) return heldStandingProblem(at) ?? none;
  return none;
}

/** The first line of the report: what was set or cleared. */
function describeChange(id: string, value: string | undefined, current: unknown, after: Presence, { probe, activeDeclared }: Activity): string {
  if (value !== undefined) return `Set the presence of ${id} to ${value}`;
  if (current !== undefined) return `Cleared the presence override of ${id}; it is ${after}, from its kind family`;
  // --clear on a note with no override changed only the activity given with it.
  return (
    `${id} has no presence override; it is ${after}, from its kind family. ` +
    `Set its ${probe !== undefined ? 'probe' : 'active_declared'} to ${JSON.stringify(probe ?? activeDeclared)}`
  );
}

export function presence(args: string[], env: Env = process.env): CommandResult {
  const call = presenceArgs(args);
  if ('problem' in call) return usage(call.problem);
  const { id, value, activity } = call;

  const problems = valueProblems(value, activity);
  if (problems.length > 0) {
    return refuse(`the presence of ${id} cannot be set with what was given:\n${problemList(problems)}`);
  }

  const at = readToolNoteAt(env, id);
  if ('problem' in at) return refuse(at.problem);
  const partner = partnerOf(at.vault, env);
  if ('problem' in partner) return refuse(partner.problem);
  const { tool, file } = at;
  const current = at.value('presence');

  const after = effectivePresence(at, value);
  if ('problem' in after) return refuse(after.problem);
  const activityChange = activityChanges(at, after.presence, activity);
  if ('problem' in activityChange) return refuse(activityChange.problem);
  const presenceChange = value !== undefined ? [entry('presence', value)] : current !== undefined ? [removal('presence')] : [];

  const spliced = spliceToolNote(at, [...presenceChange, ...activityChange.changes]);
  if ('problem' in spliced) return refuse(spliced.problem);
  if (spliced.source === file.source) {
    const unchanged = current === undefined && value === undefined ? `${tool.id} has no presence override` : `${tool.id} is already ${String(current)}`;
    return { exitCode: 0, stdout: `${unchanged}; nothing was changed.\n`, stderr: '' };
  }

  const failed = writeToolNote('presence', at, spliced.source, null);
  if (failed !== null) return refuse(failed.problem);

  const what = describeChange(tool.id, value, current, after.presence, activity);
  return {
    exitCode: 0,
    stdout: `${what}, as ${partner.handle}.\nWrote ${file.path} in ${at.vault}.\n${activityChange.removed.join('')}Nothing is committed for you: review the change and commit it.\n`,
    stderr: '',
  };
}
