// promote <id> --evidence <pointer> --attest [--probe <probe> | --active-declared yes|no] -- <invoke call…>
//
// Moves a tool from catalogued to implemented. The partner gives the evidence,
// the side-effect-free call (everything after `--`, one argument per word) and
// the attestation of real use; for a standing tool also a probe or a declared
// activity. The command writes the partner keys to the tool note by splice and
// appends one line to the move log. It leaves the commit to the partner.
//
// It checks the shape of what it is given, not the thing itself: whether the
// tool can be found, reached and called is the health check's to say.
//
// Everything is read and checked before the first byte is written.
import type { CommandResult, Env } from '../command-result';
import { git } from '../git';
import { frontmatterEntry, wikilink } from '../note/text';
import {
  type MatrixTool,
  MOVE_LOG_FILE,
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
import { writeFiles } from '../write-files';

export const PROMOTE_USAGE =
  'Usage: promote <id> --evidence <path:…|config:…|url:…> --attest [--probe <process:…|port:…|http:…|file:…> | --active-declared yes|no] -- <invoke call…>';

const TODAY_ENV = 'AGENTIC_OS_TODAY';

/** The heading a new move log starts with. */
const MOVE_LOG_HEADING = '# Move log\n\n';

const TOOL_NOTE_KEYS: readonly string[] = [...TOOL_NOTE_GENERATOR_KEYS, ...TOOL_NOTE_PARTNER_KEYS];

const DATE_KEYS: ReadonlySet<string> = new Set(['usable_on', 'moved_on']);

type Args = {
  id: string;
  evidence?: string;
  probe?: string;
  activeDeclared?: string;
  attest: boolean;
  invoke: string[];
};

const VALUE_FLAGS = { '--evidence': 'evidence', '--probe': 'probe', '--active-declared': 'activeDeclared' } as const;

function parseArgs(args: string[]): Args | { problem: string } {
  const split = args.indexOf('--');
  const flags = split === -1 ? args : args.slice(0, split);
  const invoke = split === -1 ? [] : args.slice(split + 1);
  const parsed: Partial<Args> & { attest: boolean } = { attest: false, invoke };
  for (let index = 0; index < flags.length; index += 1) {
    const arg = flags[index] as string;
    if (arg === '--attest') {
      if (parsed.attest) return { problem: '--attest is given more than once.' };
      parsed.attest = true;
    } else if (Object.hasOwn(VALUE_FLAGS, arg)) {
      const field = VALUE_FLAGS[arg as keyof typeof VALUE_FLAGS];
      const value = flags[index + 1];
      // No value starts with `--`, so a flag there means the value was left out.
      if (value === undefined || value.startsWith('--')) return { problem: `${arg} needs a value.` };
      if (parsed[field] !== undefined) return { problem: `${arg} is given more than once.` };
      parsed[field] = value;
      index += 1;
    } else if (arg.startsWith('-') || parsed.id !== undefined) {
      return { problem: `it does not know "${arg}".` };
    } else {
      parsed.id = arg;
    }
  }
  if (parsed.id === undefined) return { problem: 'it needs the id of the tool to promote.' };
  return parsed as Args;
}

function refuse(problem: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `promote refused: ${problem}\nNothing was written.\n` };
}

function usage(problem: string): CommandResult {
  return { exitCode: 2, stdout: '', stderr: `promote: ${problem}\n${PROMOTE_USAGE}\n` };
}

/** Today as YYYY-MM-DD in local time, unless the environment names the day. */
function today(env: Env): string | { problem: string } {
  const named = env[TODAY_ENV];
  if (named !== undefined && named !== '') {
    return /^\d{4}-\d{2}-\d{2}$/.test(named) ? named : { problem: `${TODAY_ENV} is "${named}", not a date as YYYY-MM-DD.` };
  }
  const now = new Date();
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The first problem the schema finds with one partner key's value, or null. */
function schemaProblem(key: ToolNotePartnerKey, value: unknown): string | null {
  const result = toolNoteSchema.shape[key].safeParse(value);
  return result.success ? null : `${key}: ${result.error.issues[0]?.message ?? 'is not valid'}`;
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

/** The handle of the git author of the repo that holds the vault, or why there is none. */
function partnerOf(vault: string, env: Env): { handle: string } | { problem: string } {
  const toplevel = git(vault, ['rev-parse', '--show-toplevel']);
  if (toplevel === null) return { problem: `the vault at ${vault} is not in a git checkout.` };
  const ident = git(toplevel.toString('utf8').trim(), ['var', 'GIT_AUTHOR_IDENT']);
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

/** A code span holding `text` exactly, whatever backticks it has. */
function codeSpan(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** One move log line: date, wikilink to the tool, from and to, partner handle and evidence. */
function moveLogLine(date: string, tool: MatrixTool, from: string, to: string, handle: string, evidence: string): string {
  return `- ${date} · ${wikilink(tool.id, tool.name)} · ${from} → ${to} · ${handle} · ${codeSpan(evidence)}`;
}

function entry(key: string, value: string | string[]): FrontmatterChange {
  const text = DATE_KEYS.has(key) && typeof value === 'string' ? `${key}: ${value}` : frontmatterEntry(key, value);
  return { key, entry: { text, value } };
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

  const vault = vaultDir(env);
  const partner = partnerOf(vault, env);
  if ('problem' in partner) return refuse(partner.problem);

  const snapshotDir = matrixSnapshotDir(env);
  const read = readMatrix(snapshotDir);
  if (!read.ok) return refuse(`the matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation; run generate to see why.`);
  // Ids are compared without regard to case.
  const wantedId = parsed.id.toLowerCase();
  const tool = read.matrix.tools.find((candidate) => candidate.id.toLowerCase() === wantedId);
  if (tool === undefined) return refuse(`there is no tool ${parsed.id} in the matrix snapshot.`);
  const files = readToolNoteFiles(vault).filter((file) => file.id.toLowerCase() === wantedId);
  const [file] = files;
  if (file === undefined) return refuse(`there is no tool note for ${tool.id} in ${vault}; run generate first.`);
  if (files.length > 1) return refuse(`more than one note is named ${file.path}, apart from case.`);

  const note = parseNote(file.source);
  if (!note.ok) return refuse(`${file.path} cannot be read: ${note.problem}.`);
  const value = (key: string) => note.note.entries.find((candidate) => candidate.key === key)?.value;
  const status = value('status');
  if (status === 'retired') {
    return refuse(`${tool.id} is retired, and promoting a retired tool again is not supported yet.`);
  }
  if (status !== 'catalogued') {
    return refuse(`promote moves a catalogued tool to implemented, and ${tool.id} is ${typeof status === 'string' ? status : 'without a status'}.`);
  }

  const override = value('presence');
  let presence: Presence | null;
  if (override !== undefined) {
    if (!PRESENCES.includes(override as Presence)) return refuse(`${file.path}: presence must be standing or triggered.`);
    presence = override as Presence;
  } else {
    let families: Map<string, string>;
    try {
      families = readKindFamilies(snapshotDir);
    } catch (error) {
      return refuse(`${(error as Error).message}.`);
    }
    presence = derivedPresence(tool.kind, families.get(tool.kind) ?? null);
    if (presence === null) {
      return refuse(`the kind "${tool.kind}" of ${tool.id} has no family in the vocabulary, so its presence is not known. Set its presence on the note.`);
    }
  }
  const activity: FrontmatterChange[] = [];
  const removed: string[] = [];
  if (presence === 'standing') {
    if (parsed.probe !== undefined && parsed.activeDeclared !== undefined) {
      return refuse(`${tool.id} is a standing tool, which has exactly one of probe and active_declared: give --probe or --active-declared, not both.`);
    }
    if (parsed.probe === undefined && parsed.activeDeclared === undefined) {
      return refuse(`${tool.id} is a standing tool, which needs a probe or active_declared: give --probe or --active-declared.`);
    }
    const [givenKey, otherKey] = parsed.probe !== undefined ? (['probe', 'active_declared'] as const) : (['active_declared', 'probe'] as const);
    activity.push(entry(givenKey, (parsed.probe ?? parsed.activeDeclared) as string));
    const stale = value(otherKey);
    if (stale !== undefined) {
      activity.push({ key: otherKey, entry: null });
      removed.push(
        `Removed ${otherKey} (${JSON.stringify(stale)}) from ${tool.id}: a standing tool has exactly one of probe and active_declared.\n`,
      );
    }
  } else if (parsed.probe !== undefined || parsed.activeDeclared !== undefined) {
    return refuse(`${tool.id} is a triggered tool, which takes neither a probe nor active_declared.`);
  }

  const changes: FrontmatterChange[] = [
    entry('status', 'implemented'),
    entry('evidence', evidence),
    entry('invoke', parsed.invoke),
    entry('usable_by', partner.handle),
    entry('usable_on', date),
    ...activity,
    entry('moved_by', partner.handle),
    entry('moved_on', date),
    entry('moved_from', 'catalogued'),
  ];
  const spliced = spliceFrontmatter(note.note, TOOL_NOTE_KEYS, changes);
  if (!spliced.ok) return refuse(`${file.path} cannot be changed safely: ${spliced.problem}.`);
  const after = parseNote(spliced.source);
  if (!after.ok) return refuse(`${file.path} cannot be changed safely.`);
  const checked = toolNoteSchema.safeParse(Object.fromEntries(after.note.entries.map((found) => [found.key, found.value])));
  if (!checked.success) {
    const issues = checked.error.issues.map((issue) => `  - ${issue.path.join('.') || 'frontmatter'}: ${issue.message}`);
    return refuse(`${file.path} would fail the tool note schema:\n${issues.join('\n')}`);
  }

  let log: string | null;
  try {
    log = readMoveLog(vault);
  } catch (error) {
    return refuse(`${MOVE_LOG_FILE} cannot be read: ${(error as Error).message}.`);
  }
  const line = moveLogLine(date, tool, 'catalogued', 'implemented', partner.handle, evidence);
  const logText = log === null ? `${MOVE_LOG_HEADING}${line}\n` : `${log}${log === '' || log.endsWith('\n') ? '' : '\n'}${line}\n`;

  try {
    writeFiles(vault, [{ path: file.path, content: spliced.source }, { path: MOVE_LOG_FILE, content: logText }], 'promote');
  } catch (error) {
    return refuse(`the move could not be written to ${vault}: ${(error as Error).message}`);
  }

  return {
    exitCode: 0,
    stdout:
      `Promoted ${tool.id} from catalogued to implemented, as ${partner.handle}.\n` +
      `Wrote ${file.path} and ${MOVE_LOG_FILE} in ${vault}.\n` +
      removed.join('') +
      'Findable, available and invokable were not checked: the tool reads as "not checked" until the health check runs.\n' +
      'Nothing is committed for you: review the change and commit it.\n',
    stderr: '',
  };
}
