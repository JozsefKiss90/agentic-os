// What the commands that change a tool note share: `promote`, `retire` and
// `presence`. Each reads and checks everything before the first byte is
// written, names the partner by the handle the partner list gives their git
// author email, changes the note's keys by splice, and leaves the commit to
// the partner.
import { type Env, problemList, type Refusable } from '../core/command-result';
import { git, gitToplevel } from '../core/git';
import { appendMoveLine } from '../note/move-log';
import { frontmatterEntry } from '../note/text';
import {
  type MatrixTool,
  MOVE_LOG_FILE,
  type NoteFile,
  type ParsedNote,
  matrixSnapshotDir,
  parseNote,
  partnersFile,
  readKindFamilies,
  readMatrix,
  readMoveLog,
  readPartners,
  readToolNoteFiles,
  vaultDir,
} from '../read';
import { partnerHandle } from '../schema/partners';
import { derivedPresence, PRESENCES, type Presence } from '../schema/presence';
import { TOOL_NOTE_GENERATOR_KEYS, TOOL_NOTE_PARTNER_KEYS, type ToolNotePartnerKey, toolNoteSchema } from '../schema/tool-note';
import { type FrontmatterChange, spliceFrontmatter } from '../translate';
import { type FileWrite, writeFiles } from '../core/write-files';

const TODAY_ENV = 'AGENTIC_OS_TODAY';

const TOOL_NOTE_KEYS: readonly string[] = [...TOOL_NOTE_GENERATOR_KEYS, ...TOOL_NOTE_PARTNER_KEYS];

const DATE_KEYS: ReadonlySet<string> = new Set(['usable_on', 'moved_on']);

export type Flags = { positionals: string[]; values: Map<string, string>; switches: Set<string> };

/**
 * Flags as `--name value` or `--name` alone, and the words between them. A
 * value flag followed by another flag counts as a missing value, since no
 * valid value starts with `--`.
 */
export function parseFlags(args: readonly string[], valueFlags: readonly string[], switchFlags: readonly string[]): Refusable<Flags> {
  const flags: Flags = { positionals: [], values: new Map(), switches: new Set() };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (switchFlags.includes(arg)) {
      if (flags.switches.has(arg)) return { problem: `${arg} is given more than once.` };
      flags.switches.add(arg);
    } else if (valueFlags.includes(arg)) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) return { problem: `${arg} needs a value.` };
      if (flags.values.has(arg)) return { problem: `${arg} is given more than once.` };
      flags.values.set(arg, value);
      index += 1;
    } else if (arg.startsWith('-')) {
      return { problem: `it does not know "${arg}".` };
    } else {
      flags.positionals.push(arg);
    }
  }
  return flags;
}

/** Today as YYYY-MM-DD in local time, unless the environment names the day. */
export function today(env: Env): Refusable<string> {
  const named = env[TODAY_ENV];
  if (named !== undefined && named !== '') {
    return /^\d{4}-\d{2}-\d{2}$/.test(named) ? named : { problem: `${TODAY_ENV} is "${named}", not a date as YYYY-MM-DD.` };
  }
  const now = new Date();
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The first problem the schema finds with one partner key's value, or null. */
export function schemaProblem(key: ToolNotePartnerKey, value: unknown): string | null {
  const result = toolNoteSchema.shape[key].safeParse(value);
  return result.success ? null : `${key}: ${result.error.issues[0]?.message ?? 'is not valid'}`;
}

/** The handle of the git author of the repo that holds the vault, or why there is none. */
export function partnerOf(vault: string, env: Env): Refusable<{ handle: string }> {
  const checkout = gitToplevel(vault);
  if ('problem' in checkout) return { problem: `git cannot read the repo that holds the vault at ${vault}: ${checkout.problem}.` };
  if (checkout.toplevel === null) return { problem: `the vault at ${vault} is not in a git checkout.` };
  const ident = git(checkout.toplevel, ['var', 'GIT_AUTHOR_IDENT']);
  const email = ident === null ? null : /<([^>]*)>/.exec(ident.toString('utf8'))?.[1] ?? null;
  if (email === null || email === '') return { problem: 'git has no author email for the vault\'s repo. Set user.email.' };
  let handle: string | null;
  try {
    handle = partnerHandle(readPartners(partnersFile(env)), email);
  } catch (error) {
    return { problem: `${(error as Error).message}.` };
  }
  if (handle === null) {
    return { problem: `the git author email ${email} is not on the partner list, so the move cannot be made under a partner's handle.` };
  }
  return { handle };
}

/** A tool, its note and where they are, as a command found them. */
export type ToolNoteAt = {
  vault: string;
  snapshotDir: string;
  tool: MatrixTool;
  file: NoteFile;
  note: ParsedNote;
  /** The value of one frontmatter key, or undefined when the note lacks it. */
  value: (key: string) => unknown;
};

/** The tool with this id, matched without regard to case, and its note. */
export function readToolNoteAt(env: Env, id: string): Refusable<ToolNoteAt> {
  const vault = vaultDir(env);
  const snapshotDir = matrixSnapshotDir(env);
  const read = readMatrix(snapshotDir);
  if (!read.ok) return { problem: `the matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation; run generate to see why.` };
  const wantedId = id.toLowerCase();
  const tool = read.matrix.tools.find((candidate) => candidate.id.toLowerCase() === wantedId);
  if (tool === undefined) return { problem: `there is no tool ${id} in the matrix snapshot.` };
  const files = readToolNoteFiles(vault).filter((file) => file.id.toLowerCase() === wantedId);
  const [file] = files;
  if (file === undefined) return { problem: `there is no tool note for ${tool.id} in ${vault}; run generate first.` };
  if (files.length > 1) return { problem: `more than one note is named ${file.path}, apart from case.` };
  const note = parseNote(file.source);
  if (!note.ok) return { problem: `${file.path} cannot be read: ${note.problem}.` };
  const value = (key: string) => note.note.entries.find((candidate) => candidate.key === key)?.value;
  return { vault, snapshotDir, tool, file, note: note.note, value };
}

/** The tool note file with this id, matched without regard to case, or null. */
export function findToolNoteFile(vault: string, id: string): NoteFile | null {
  const wantedId = id.toLowerCase();
  return readToolNoteFiles(vault).find((file) => file.id.toLowerCase() === wantedId) ?? null;
}

/** The tool's presence: `override` (the note's `presence`) when there is one, else derived from the kind family. */
export function effectivePresence(at: ToolNoteAt, override: unknown): Refusable<{ presence: Presence }> {
  if (override !== undefined) {
    if (!PRESENCES.includes(override as Presence)) return { problem: `${at.file.path}: presence must be standing or triggered.` };
    return { presence: override as Presence };
  }
  let families: Map<string, string>;
  try {
    families = readKindFamilies(at.snapshotDir);
  } catch (error) {
    return { problem: `${(error as Error).message}.` };
  }
  const presence = derivedPresence(at.tool.kind, families.get(at.tool.kind) ?? null);
  if (presence === null) {
    return {
      problem: `the kind "${at.tool.kind}" of ${at.tool.id} has no family in the vocabulary, so its presence is not known. Set its presence on the note.`,
    };
  }
  return { presence };
}

/** The activity given with a call: a standing tool takes exactly one of the two. */
export type Activity = { probe: string | undefined; activeDeclared: string | undefined };

/** The frontmatter changes an activity needs, and a report line for each key removed. */
export type ActivityChanges = { changes: FrontmatterChange[]; removed: string[] };

/** The keys that hold a tool's activity. */
export const ACTIVITY_KEYS = ['probe', 'active_declared'] as const;

/** How a refusal speaks of the tool: as it is (promote), or as the call would leave it (presence). */
export type Tense = 'is' | 'would be';

/** Every shape problem with the activity given, before any file is read. */
export function activityProblems({ probe, activeDeclared }: Activity): string[] {
  const problems: string[] = [];
  if (probe !== undefined) {
    const problem = /[\r\n]/.test(probe) ? 'probe: must be on one line' : schemaProblem('probe', probe);
    if (problem !== null) problems.push(problem);
  }
  if (activeDeclared !== undefined) {
    const problem = schemaProblem('active_declared', activeDeclared);
    if (problem !== null) problems.push(`${problem} (yes or no)`);
  }
  return problems;
}

/** Whether the call gave a probe or a declared activity. */
export function activityGiven({ probe, activeDeclared }: Activity): boolean {
  return probe !== undefined || activeDeclared !== undefined;
}

/** Why a triggered tool cannot take the activity given. */
export function triggeredActivityProblem(id: string, tense: Tense): string {
  return `${id} ${tense} a triggered tool, which takes neither a probe nor active_declared.`;
}

/**
 * A standing tool given an activity takes it, and loses the other one if its
 * note holds it: a standing tool has exactly one. Both given is refused.
 */
export function givenStandingActivity(at: ToolNoteAt, { probe, activeDeclared }: Activity, tense: Tense): Refusable<ActivityChanges> {
  const id = at.tool.id;
  if (probe !== undefined && activeDeclared !== undefined) {
    return { problem: `${id} ${tense} a standing tool, which has exactly one of probe and active_declared: give --probe or --active-declared, not both.` };
  }
  const [givenKey, otherKey] = probe !== undefined ? (['probe', 'active_declared'] as const) : (['active_declared', 'probe'] as const);
  const result: ActivityChanges = { changes: [entry(givenKey, (probe ?? activeDeclared) as string)], removed: [] };
  const stale = at.value(otherKey);
  if (stale !== undefined) {
    result.changes.push(removal(otherKey));
    result.removed.push(`Removed ${otherKey} (${JSON.stringify(stale)}) from ${id}: a standing tool has exactly one of probe and active_declared.\n`);
  }
  return result;
}

/** A change that writes one key in normal form. */
export function entry(key: string, value: string | string[]): FrontmatterChange {
  const text = DATE_KEYS.has(key) && typeof value === 'string' ? `${key}: ${value}` : frontmatterEntry(key, value);
  return { key, entry: { text, value } };
}

/** A change that removes one key. */
export function removal(key: string): FrontmatterChange {
  return { key, entry: null };
}

/** The note's source with `changes` spliced in, read back through the tool note schema. */
export function spliceToolNote(at: ToolNoteAt, changes: readonly FrontmatterChange[]): Refusable<{ source: string }> {
  const spliced = spliceFrontmatter(at.note, TOOL_NOTE_KEYS, changes);
  if (!spliced.ok) return { problem: `${at.file.path} cannot be changed safely: ${spliced.problem}.` };
  const after = parseNote(spliced.source);
  if (!after.ok) return { problem: `${at.file.path} cannot be changed safely.` };
  const checked = toolNoteSchema.safeParse(Object.fromEntries(after.note.entries.map((found) => [found.key, found.value])));
  if (!checked.success) {
    const issues = checked.error.issues.map((issue) => `${issue.path.join('.') || 'frontmatter'}: ${issue.message}`);
    return { problem: `${at.file.path} would fail the tool note schema:\n${problemList(issues)}` };
  }
  return { source: spliced.source };
}

/**
 * Writes the note and, for a move, the move log with `line` appended, all or
 * none. Returns why it could not, or null when both are in place.
 */
export function writeToolNote(command: string, at: ToolNoteAt, source: string, line: string | null): { problem: string } | null {
  const writes: FileWrite[] = [{ path: at.file.path, content: source }];
  if (line !== null) {
    let log: string | null;
    try {
      log = readMoveLog(at.vault);
    } catch (error) {
      return { problem: `${MOVE_LOG_FILE} cannot be read: ${(error as Error).message}.` };
    }
    writes.push({ path: MOVE_LOG_FILE, content: appendMoveLine(log, line) });
  }
  try {
    writeFiles(at.vault, writes, command);
  } catch (error) {
    return { problem: `the change could not be written to ${at.vault}: ${(error as Error).message}` };
  }
  return null;
}
