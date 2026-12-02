// An edit to a note's body, applied by splicing only the changed text into the
// original source. The text the old and the new body share at their start and
// at their end is kept from the source, so every byte outside the changed range
// is the byte that was there, and a diff shows the edit and nothing else. The
// frontmatter is never touched; change it with the frontmatter splice.
//
// The result is read again before it is returned: an edit is refused when the
// body would no longer start where it did, as when a note without frontmatter
// (the index) is given a body that starts with a --- line. A note whose closing
// --- ends the file gets a line break before a new body, in the note's own line
// ending, so the body is not glued to the fence.
//
// It is a function for the commands. No route and no Jarvis view calls it:
// editing a note from Jarvis is outside this increment.
import { type Span, parseNote } from '../read/note';

export type BodyEditResult =
  | {
      ok: true;
      source: string;
      /** Where the new text is in the returned source. Empty when the body was the same. */
      changed: Span;
    }
  | { ok: false; problem: string };

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/**
 * Where the body starts: after the frontmatter, or at the start of a note that
 * has none, such as the index. A note whose first line is --- has frontmatter,
 * as every reader of the vault and Obsidian read it.
 */
function bodyStart(source: string): number | { problem: string } {
  if (!/^---[ \t]*(\r?\n|$)/.test(source)) return 0;
  const parsed = parseNote(source);
  return parsed.ok ? parsed.note.bodyStart : { problem: parsed.problem };
}

/** The note's source with its body replaced by `body`, splicing only the text that differs. */
export function spliceBodyEdit(source: string, body: string): BodyEditResult {
  const start = bodyStart(source);
  if (typeof start !== 'number') return { ok: false, problem: start.problem };
  const old = source.slice(start);

  let prefix = 0;
  const shorter = Math.min(old.length, body.length);
  while (prefix < shorter && old.charCodeAt(prefix) === body.charCodeAt(prefix)) prefix += 1;
  // A character written as two UTF-16 units is kept or replaced whole.
  if (prefix > 0 && isHighSurrogate(old.charCodeAt(prefix - 1))) prefix -= 1;
  let suffix = 0;
  while (suffix < shorter - prefix && old.charCodeAt(old.length - 1 - suffix) === body.charCodeAt(body.length - 1 - suffix)) suffix += 1;
  if (suffix > 0 && isLowSurrogate(old.charCodeAt(old.length - suffix))) suffix -= 1;

  // A closing --- that ends the file is followed by a line break before a new body.
  const lineBreak = start > 0 && start === source.length && body !== '' && !source.endsWith('\n') ? (/^---[ \t]*\r\n/.test(source) ? '\r\n' : '\n') : '';
  const text = `${lineBreak}${body.slice(prefix, body.length - suffix)}`;
  const at = start + prefix;
  const result = `${source.slice(0, at)}${text}${source.slice(start + old.length - suffix)}`;

  // The result must read with its body where the edited body was put.
  const after = bodyStart(result);
  if (after !== start + lineBreak.length) {
    return { ok: false, problem: 'the edited body starts with a --- line, which would read as frontmatter' };
  }
  return { ok: true, source: result, changed: { start: at, end: at + text.length } };
}
