// sync-tokens --from <DESIGN.md> and check-tokens --design <DESIGN.md>: the
// copy of the Obelisk tokens Jarvis wears (design/obelisk-tokens.json), taken
// from and checked against the front matter of the roadmap repo's DESIGN.md.
//
// sync-tokens refuses a DESIGN.md outside a git checkout or with uncommitted
// changes, so the commit the copy records is always the one its tokens came
// from. check-tokens writes nothing. Neither reads the prose under the front
// matter. Kept apart from design/obelisk-tokens.ts so the YAML parser never
// enters the page's module graph.
import path from 'node:path';
import { type CommandResult, type Env, type Refusable, refuse as refuseFor, usage as usageFor } from '../core/command-result';
import { git } from '../core/git';
import { writeFiles } from '../core/write-files';
import { readTextFile, tokensFile } from '../read/design-tokens';
import { parseNote } from '../read/note';
import { frontmatterOf } from '../read/vault-notes';

/** Names the roadmap repo's DESIGN.md for the test of the committed copy. */
export const DESIGN_MD_ENV = 'AGENTIC_OS_DESIGN_MD';

export const SYNC_TOKENS_USAGE = 'Usage: sync-tokens --from <DESIGN.md>';
export const CHECK_TOKENS_USAGE = 'Usage: check-tokens --design <DESIGN.md>';

/** The front matter of DESIGN.md as data, or why it has none. */
function frontMatter(designMd: string): Refusable<{ tokens: Record<string, unknown> }> {
  const parsed = parseNote(designMd);
  if (!parsed.ok) return { problem: parsed.problem };
  return { tokens: frontmatterOf(parsed.note) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function show(value: unknown): string {
  return JSON.stringify(value);
}

function compare(where: string, source: unknown, held: unknown, out: string[]): void {
  if (isRecord(source) && isRecord(held)) {
    const keys = [...new Set([...Object.keys(source), ...Object.keys(held)])].sort();
    for (const key of keys) {
      const at = where === '' ? key : `${where}.${key}`;
      if (!(key in held)) out.push(`${at} is ${show(source[key])} in DESIGN.md and missing from the copy`);
      else if (!(key in source)) out.push(`${at} is missing from DESIGN.md and ${show(held[key])} in the copy`);
      else compare(at, source[key], held[key], out);
    }
    return;
  }
  if (show(source) !== show(held)) out.push(`${where} is ${show(source)} in DESIGN.md and ${show(held)} in the copy`);
}

/**
 * How the tokens in DESIGN.md's front matter differ from the copy, one line
 * per token, in key order. Empty when they are the same.
 */
export function tokenDifferences(designMd: string, held: unknown): string[] {
  const read = frontMatter(designMd);
  if ('problem' in read) return [`DESIGN.md has no front matter to hold the tokens: ${read.problem}`];
  const out: string[] = [];
  compare('', read.tokens, held, out);
  return out;
}

function onlyArgument(args: string[], flag: string, what: string): Refusable<{ value: string }> {
  if (args.length === 0) return { problem: `it needs ${what}.` };
  if (args[0] !== flag) return { problem: `it does not know "${args[0]}".` };
  if (args.length === 1 || args[1] === '') return { problem: `${flag} needs ${what}.` };
  if (args.length > 2) return { problem: `it does not know "${args[2]}".` };
  return { value: args[1] as string };
}

function textAt(file: string): Refusable<{ text: string }> {
  const text = readTextFile(file);
  return text === null ? { problem: `there is no file at ${file}.` } : { text };
}

export function syncTokens(args: string[], env: Env = process.env): CommandResult {
  const refuse = (problem: string) => refuseFor('sync-tokens', problem, 'Nothing was copied.');
  const parsed = onlyArgument(args, '--from', "the path of the roadmap repo's DESIGN.md");
  if ('problem' in parsed) return usageFor('sync-tokens', SYNC_TOKENS_USAGE, parsed.problem);

  const from = path.resolve(parsed.value);
  const read = textAt(from);
  if ('problem' in read) return refuse(read.problem);
  const toplevel = git(path.dirname(from), ['rev-parse', '--show-toplevel']);
  if (toplevel === null) return refuse(`${from} is not in a git checkout, so no commit describes it.`);
  const checkout = toplevel.toString('utf8').replace(/\n$/, '');
  const inRepo = path.relative(checkout, from).split(path.sep).join('/');

  const status = git(checkout, ['status', '--porcelain', '--', inRepo]);
  if (status === null) return refuse(`git could not read the state of ${from}.`);
  if (status.toString('utf8').trim() !== '') return refuse(`${from} has uncommitted changes, so no commit describes it. Commit them first.`);
  const last = git(checkout, ['log', '-1', '--format=%H', '--', inRepo])?.toString('utf8').trim() ?? '';
  if (last === '') return refuse(`${from} has never been committed in ${checkout}.`);

  const front = frontMatter(read.text);
  if ('problem' in front) return refuse(`${from} has no front matter to take the tokens from: ${front.problem}.`);

  const target = tokensFile(env);
  const content = `${JSON.stringify({ source: { file: inRepo, part: 'front matter', roadmapCommit: last }, tokens: front.tokens }, null, 2)}\n`;
  const at = `${inRepo} at roadmap commit ${last}`;
  if (readTextFile(target) === content) {
    return { exitCode: 0, stdout: `The token copy in ${target} is already ${at}. Nothing changed.\n`, stderr: '' };
  }
  try {
    writeFiles(path.dirname(target), [{ path: path.basename(target), content }], 'sync-tokens');
  } catch (error) {
    return refuse(`the copy could not be written to ${target}: ${(error as Error).message}`);
  }
  return { exitCode: 0, stdout: `Obelisk tokens taken from ${at}.\nWrote ${target}.\n`, stderr: '' };
}

export function checkTokens(args: string[], env: Env = process.env): CommandResult {
  const parsed = onlyArgument(args, '--design', "the path of the roadmap repo's DESIGN.md");
  if ('problem' in parsed) return usageFor('check-tokens', CHECK_TOKENS_USAGE, parsed.problem);
  const design = path.resolve(parsed.value);
  const read = textAt(design);
  if ('problem' in read) return refuseFor('check-tokens', read.problem, 'Nothing was checked.');
  const target = tokensFile(env);
  const copy = textAt(target);
  if ('problem' in copy) return refuseFor('check-tokens', `the token copy cannot be read: ${copy.problem}`, 'Nothing was checked.');
  let held: unknown;
  try {
    held = (JSON.parse(copy.text) as { tokens?: unknown }).tokens;
  } catch (error) {
    return refuseFor('check-tokens', `the token copy at ${target} is not JSON: ${(error as Error).message}`, 'Nothing was checked.');
  }

  const differences = tokenDifferences(read.text, held);
  if (differences.length === 0) {
    return { exitCode: 0, stdout: `The token copy in ${target} matches the front matter of ${design}.\n`, stderr: '' };
  }
  return {
    exitCode: 1,
    stdout:
      `The token copy in ${target} differs from the front matter of ${design}:\n` +
      `${differences.map((line) => `  - ${line}`).join('\n')}\n` +
      `Take a new copy with sync-tokens --from ${parsed.value}.\n`,
    stderr: '',
  };
}
