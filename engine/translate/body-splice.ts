// An edit to a note's body, applied by splicing only the changed text into the
// original source. The text the old and the new body share at their start and
// at their end is kept from the source, so every byte outside the changed range
// is the byte that was there, and a diff shows the edit and nothing else. The
// frontmatter is never touched; change it with the frontmatter splice.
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

/** Where the body starts: after the frontmatter, or at the start of a note that has none, such as the index. */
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

  const text = body.slice(prefix, body.length - suffix);
  const at = start + prefix;
  return {
    ok: true,
    source: `${source.slice(0, at)}${text}${source.slice(start + old.length - suffix)}`,
    changed: { start: at, end: at + text.length },
  };
}
