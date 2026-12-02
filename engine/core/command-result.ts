/** What a person can observe from a command, apart from the files it wrote. */
export type CommandResult = {
  exitCode: number;
  /** The report of a run that did its work. */
  stdout: string;
  /** The report of a run that refused or failed. */
  stderr: string;
};

/** The environment variables a command reads. A test passes its own. */
export type Env = Readonly<Record<string, string | undefined>>;

/** A number and its noun, in the plural unless the number is 1: "1 note", "2 notes". */
export function count(number: number, noun: string): string {
  return `${number} ${noun}${number === 1 ? '' : 's'}`;
}

/** A value, or why a command cannot go on with it. */
export type Refusable<T> = T | { problem: string };

/** A run refused before it changed anything; `nothing` says what was not done. */
export function refuse(command: string, problem: string, nothing = 'Nothing was written.'): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `${command} refused: ${problem}\n${nothing}\n` };
}

/** A run that failed, perhaps after it changed something; `after` says what is left to do. */
export function failure(command: string, problem: string, after?: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `${command} failed: ${problem}\n${after === undefined ? '' : `${after}\n`}` };
}

/** A call the command cannot read, with its usage line. */
export function usage(command: string, usageLine: string, problem: string): CommandResult {
  return { exitCode: 2, stdout: '', stderr: `${command}: ${problem}\n${usageLine}\n` };
}

/** Problems one to a line, each indented under a dash. */
export function problemList(problems: readonly string[]): string {
  return problems.map((problem) => `  - ${problem}`).join('\n');
}

/** How many changed paths a refusal lists before it only counts the rest. */
const LISTED_CHANGES = 10;

/** The first changed paths one to a line, indented, and a count of the rest. */
export function listedChanges(changes: readonly string[]): string {
  const listed = changes.slice(0, LISTED_CHANGES).map((line) => `  ${line}`);
  if (changes.length > LISTED_CHANGES) listed.push(`  and ${changes.length - LISTED_CHANGES} more`);
  return listed.join('\n');
}
