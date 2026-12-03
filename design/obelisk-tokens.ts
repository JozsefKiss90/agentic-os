// The Obelisk tokens: a copy of the front matter of the roadmap repo's
// DESIGN.md (ADR 0005 there), and the check that the copy still matches it.
// The copy is design/obelisk-tokens.json; never edit it by hand, take it again
// from DESIGN.md. Jarvis reads the tokens only through design/obelisk-palette.ts.
import { parse } from 'yaml';
import copy from './obelisk-tokens.json';

/** Names the roadmap repo's DESIGN.md for the check; `npm run check-tokens` sets it. */
export const DESIGN_MD_ENV = 'AGENTIC_OS_DESIGN_MD';

export type ObeliskTokens = typeof copy.tokens;
export type ObeliskColour = keyof ObeliskTokens['colors'];

export const OBELISK_TOKENS: { source: typeof copy.source; tokens: ObeliskTokens } = copy;

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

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
 * per token, in key order. Empty when they are the same. The prose under the
 * front matter is not compared.
 */
export function tokenDifferences(designMd: string, held: unknown): string[] {
  const match = FRONT_MATTER.exec(designMd);
  if (match === null) return ['DESIGN.md has no front matter to hold the tokens'];
  const out: string[] = [];
  compare('', parse(match[1] ?? ''), held, out);
  return out;
}
