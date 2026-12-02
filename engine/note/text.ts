// The pieces of text the generator writes into any note: frontmatter entries,
// and the markdown of its generated block. Everything here is in normal form:
// lists in block style with two-space indentation (what Obsidian's Properties
// editor writes), and the body as the engine's serialiser writes it.
import { parse } from 'yaml';

function readsBackAs(text: string, value: string): boolean {
  // YAML 1.1 readers take yes, no, on and off for booleans, so both versions must agree.
  return (['1.1', '1.2'] as const).every((version) => {
    try {
      return parse(`key: ${text}\n`, { version }).key === value;
    } catch {
      return false;
    }
  });
}

/** A string as a YAML scalar: plain when every YAML reader takes it for that string, else quoted. */
export function yamlScalar(value: string): string {
  const plain = /^[\p{L}\p{N}](?:[\p{L}\p{N} _.\/()+-]*[\p{L}\p{N}_.\/()+-])?$/u.test(value) && readsBackAs(value, value);
  return plain ? value : JSON.stringify(value);
}

/** A frontmatter value: one string or a list of strings. Frontmatter is flat. */
export type FrontmatterValue = string | readonly string[];

/** One frontmatter entry, `key: value` or a block list, without a final line break. */
export function frontmatterEntry(key: string, value: FrontmatterValue): string {
  if (typeof value === 'string') return `${key}: ${yamlScalar(value)}`;
  if (value.length === 0) return `${key}: []`;
  return [`${key}:`, ...value.map((item) => `  - ${yamlScalar(item)}`)].join('\n');
}

/**
 * Matrix text as markdown that reads as that text: on one line, with every
 * character escaped that would start a construct, including the ones the closed
 * feature list rejects (a tag, a highlight, math, raw HTML).
 */
export function inlineText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*[\]<$]/g, '\\$&')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/&(?=#?[A-Za-z0-9]+;)/g, '\\&')
    .replace(/(?<=^|\s)#(?=[^\s#])/g, '\\#')
    .replace(/(?<=^|\s)\^/g, '\\^')
    .replace(/([~=%])(?=\1)|(?<=([~=%]))\2/g, (char) => `\\${char}`);
}

/** Inline text as a paragraph: also safe from the markers that only count at the start of a line. */
export function paragraph(text: string): string {
  return inlineText(text)
    .replace(/^([-+>#])/, '\\$1')
    .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}

/** Inline text as a heading: a closing run of # would be dropped. */
export function heading(text: string, level = 1): string {
  return `${'#'.repeat(level)} ${inlineText(text).replace(/(?<=\s)(#+)$/, '\\$1')}`;
}

/**
 * A wikilink to a note: its bare id, with the name of what it leads to as the
 * display alias. An alias cannot spell wikilink syntax, so a bracket, a pipe or
 * a backslash in the name is shown as the nearest character that is not syntax.
 * Inside a table the pipe before the alias is escaped, or it would end the cell.
 */
export function wikilink(id: string, name: string, place: 'text' | 'table' = 'text'): string {
  const alias =
    name
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\[/g, '(')
      .replace(/\]/g, ')')
      .replace(/[|\\]/g, '/') || id;
  return `[[${id}${place === 'table' ? '\\|' : '|'}${alias}]]`;
}

/** A list of items, one per line, each already written as markdown. */
export function list(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join('\n');
}

/**
 * A table of cells already written as markdown, padded as the serialiser pads
 * it: every column as wide as its widest cell, and never narrower than three.
 */
export function table(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = header.map((cell, column) =>
    Math.max(3, cell.length, ...rows.map((cells) => (cells[column] ?? '').length)),
  );
  const line = (cells: readonly string[]) =>
    `| ${widths.map((width, column) => (cells[column] ?? '').padEnd(width)).join(' | ')} |`;
  return [line(header), line(widths.map((width) => '-'.repeat(width))), ...rows.map(line)].join('\n');
}
