// The reads behind sync-tokens and check-tokens: the token copy's file and the
// text of a DESIGN.md or of the copy. See engine/commands/tokens.ts.
import fs from 'node:fs';
import path from 'node:path';

const TOKENS_FILE_ENV = 'AGENTIC_OS_TOKENS_FILE';
const DEFAULT_TOKENS_FILE = path.join('design', 'obelisk-tokens.json');

/** The token copy's file: design/obelisk-tokens.json, or the file AGENTIC_OS_TOKENS_FILE names. */
export function tokensFile(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const override = env[TOKENS_FILE_ENV];
  return path.resolve(override && override.length > 0 ? override : DEFAULT_TOKENS_FILE);
}

/** The text of the file at `file`, or null when there is no file there. */
export function readTextFile(file: string): string | null {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return fs.readFileSync(file, 'utf8');
}
