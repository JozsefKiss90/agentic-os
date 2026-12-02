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
