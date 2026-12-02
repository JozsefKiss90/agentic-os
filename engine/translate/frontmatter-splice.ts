// Changing frontmatter keys by splicing. The frontmatter is read with the `yaml`
// package's document mode (see engine/read/note.ts) and new text is spliced into
// the original string at each key's range; the frontmatter is never printed
// whole, so every byte outside the changed keys is the byte that was there.
//
// Three rules, one per kind of change:
//
// - Replace: a key that is there has the text from its start to the end of its
//   value replaced. That is also how a first item is added to a list that is
//   empty (`invoke: []`) or has no value (`invoke:`): the whole entry becomes the
//   block list. A comment after the value on its line stays.
// - Remove: a key that is there loses its whole line or lines, from the start of
//   the key to the line break after its value, with a comment on the value's
//   last line. Comment lines before and after it stay.
// - Insert: a key that is not there goes in its normal-form position: on the
//   line after the value of the last key in the file that comes before it in
//   normal-form order, or first when the note has none of those. In a
//   note in normal form that is between its two neighbours; in a note whose keys
//   were shuffled by hand it is after every key that should precede it.
//   Insertions at one place keep normal-form order, and comment lines after the
//   key they follow stay after them.
//
// New text takes the line ending of the note's first line, so a CRLF note
// stays CRLF throughout.
//
// The result is read back before it is returned: the changed keys must hold
// what was asked and every other key what it held.
import { type FrontmatterEntry, type ParsedNote, parseNote } from '../read/note';

/** One key to change: its new entry text (without a final line break) and the value that text reads as, or null to remove it. */
export type FrontmatterChange = { key: string; entry: { text: string; value: unknown } | null };

export type SpliceResult = { ok: true; source: string } | { ok: false; problem: string };

type Edit = { start: number; end: number; text: string };

/** The offset after the line break that ends the line holding `offset`, or the frontmatter's end. */
function nextLineStart(note: ParsedNote, offset: number): number {
  const lineEnd = note.source.indexOf('\n', offset);
  return lineEnd === -1 || lineEnd >= note.frontmatter.end ? note.frontmatter.end : lineEnd + 1;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The note's source with `changes` spliced into its frontmatter. `order` is the
 * note type's keys in normal-form order; every changed key must be in it.
 */
export function spliceFrontmatter(note: ParsedNote, order: readonly string[], changes: readonly FrontmatterChange[]): SpliceResult {
  if (!note.keyPerLine) return { ok: false, problem: 'its frontmatter is not written one key to a line' };
  const present = new Map<string, FrontmatterEntry>();
  for (const entry of note.entries) {
    if (present.has(entry.key)) return { ok: false, problem: `its frontmatter has ${entry.key} more than once` };
    present.set(entry.key, entry);
  }

  const eol = note.source.slice(0, note.frontmatter.start).endsWith('\r\n') ? '\r\n' : '\n';
  const lines = (text: string) => (eol === '\n' ? text : text.replace(/\r?\n/g, eol));
  const edits: Edit[] = [];
  for (const change of [...changes].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))) {
    const position = order.indexOf(change.key);
    if (position === -1) throw new Error(`${change.key} is not a key of this note type`);
    const entry = present.get(change.key);
    if (entry !== undefined && change.entry !== null) {
      edits.push({ start: entry.start, end: entry.end, text: lines(change.entry.text) });
    } else if (entry !== undefined) {
      edits.push({ start: entry.start, end: nextLineStart(note, entry.end), text: '' });
    } else if (change.entry !== null) {
      const before = order
        .slice(0, position)
        .map((key) => present.get(key))
        .filter((found) => found !== undefined)
        .sort((a, b) => b.start - a.start)[0];
      const at = before !== undefined ? nextLineStart(note, before.end) : note.frontmatter.start;
      edits.push({ start: at, end: at, text: `${lines(change.entry.text)}${eol}` });
    }
  }

  // Edits are applied from the start of the source. At one offset they keep the
  // order above, which is normal-form order, so an insertion lands before the
  // key that follows it.
  const ordered = edits.map((edit, index) => ({ edit, index })).sort((a, b) => a.edit.start - b.edit.start || a.index - b.index);
  let source = '';
  let cursor = 0;
  for (const { edit } of ordered) {
    source += note.source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  source += note.source.slice(cursor);

  const reread = parseNote(source);
  const expected = new Map(note.entries.map((entry) => [entry.key, entry.value]));
  for (const change of changes) {
    if (change.entry === null) expected.delete(change.key);
    else expected.set(change.key, change.entry.value);
  }
  const readsBack =
    reread.ok &&
    reread.note.keyPerLine &&
    reread.note.entries.length === expected.size &&
    reread.note.entries.every((entry) => expected.has(entry.key) && sameValue(entry.value, expected.get(entry.key)));
  if (!readsBack) return { ok: false, problem: 'its frontmatter would not read as the intended keys after the change' };
  return { ok: true, source };
}
