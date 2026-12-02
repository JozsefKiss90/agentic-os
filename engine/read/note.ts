// A note as the engine reads it before any markdown is parsed: where its
// frontmatter is, what each top-level key holds and where that key's text sits
// in the source, and where the generated block is. The offsets are what lets a
// command change one key or the block by splicing, leaving every other byte.
import { isMap, isScalar, parseDocument } from 'yaml';
import { GENERATED_END, GENERATED_START } from '../schema/tool-note';

/** A half-open range of the note's source. */
export type Span = { start: number; end: number };

export type FrontmatterEntry = Span & {
  key: string;
  /** The key's value as plain data. */
  value: unknown;
};

export type ParsedNote = {
  source: string;
  /** The YAML between the two `---` lines, without them. */
  frontmatter: Span;
  /** The top-level keys in file order. An entry spans from its key to the end of its value. */
  entries: FrontmatterEntry[];
  /** Where the body starts: after the closing `---` line. */
  bodyStart: number;
};

export type Read<T> = ({ ok: true } & T) | { ok: false; problem: string };

type Line = Span & { text: string };

/** The lines of the source from `from`, each without its line break. */
function linesFrom(source: string, from: number): Line[] {
  const lines: Line[] = [];
  let start = from;
  while (start <= source.length) {
    const next = source.indexOf('\n', start);
    const end = next === -1 ? source.length : next;
    lines.push({ start, end, text: source.slice(start, end).replace(/\r$/, '') });
    if (next === -1) break;
    start = next + 1;
  }
  return lines;
}

/** Reads the frontmatter of a note. The frontmatter must be one YAML map. */
export function parseNote(source: string): Read<{ note: ParsedNote }> {
  const lines = linesFrom(source, 0);
  const [first, ...rest] = lines;
  if (first === undefined || first.text.trimEnd() !== '---') {
    return { ok: false, problem: 'it does not start with frontmatter' };
  }
  const closing = rest.find((line) => line.text.trimEnd() === '---');
  if (closing === undefined) return { ok: false, problem: 'its frontmatter is not closed by a --- line' };

  const frontmatter = { start: Math.min(first.end + 1, source.length), end: closing.start };
  const yaml = source.slice(frontmatter.start, frontmatter.end);
  const document = parseDocument(yaml, { prettyErrors: false });
  const error = document.errors[0];
  if (error !== undefined) return { ok: false, problem: `its frontmatter is not valid YAML: ${error.message}` };

  const entries: FrontmatterEntry[] = [];
  if (document.contents !== null) {
    if (!isMap(document.contents)) return { ok: false, problem: 'its frontmatter is not a list of keys' };
    for (const pair of document.contents.items) {
      const key = pair.key;
      if (!isScalar(key) || typeof key.value !== 'string' || key.range == null) {
        return { ok: false, problem: 'its frontmatter has a key that is not plain text' };
      }
      const value = pair.value as { range?: [number, number, number] | null; toJS(doc: unknown): unknown } | null;
      const valueEnd = value?.range?.[1] ?? key.range[1];
      // A block list's range runs to the end of its last line; the entry stops at its last character.
      const length = yaml.slice(key.range[0], valueEnd).trimEnd().length;
      entries.push({
        key: key.value,
        start: frontmatter.start + key.range[0],
        end: frontmatter.start + key.range[0] + length,
        value: value === null ? null : value.toJS(document),
      });
    }
  }
  return { ok: true, note: { source, frontmatter, entries, bodyStart: Math.min(closing.end + 1, source.length) } };
}

/**
 * Where the generated block is: from the start fence comment to the end of the
 * end fence comment. Each comment must be alone on its line, and there must be
 * exactly one of each, in order.
 *
 * The lines are compared as text. Once the engine's markdown tree exists, a
 * fence comment written inside fenced code can be told apart from a real one;
 * until then such a note is reported as damaged, which is the safe reading.
 */
export function findGeneratedBlock(note: ParsedNote): Read<{ block: Span }> {
  const lines = linesFrom(note.source, note.bodyStart);
  const starts = lines.filter((line) => line.text.trimEnd() === GENERATED_START);
  const ends = lines.filter((line) => line.text.trimEnd() === GENERATED_END);
  const [start] = starts;
  const [end] = ends;
  if (start === undefined || end === undefined) return { ok: false, problem: 'a fence comment is missing' };
  if (starts.length > 1 || ends.length > 1) return { ok: false, problem: 'a fence comment is there more than once' };
  if (end.start < start.start) return { ok: false, problem: 'its fence comments are out of order' };
  return { ok: true, block: { start: start.start, end: end.start + GENERATED_END.length } };
}
