// Putting a note's frontmatter into normal form, by splice. Normal form is
// declared in engine/schema/normal-form.ts: every key in normal-form order,
// lists in block style with two-space indentation, dates plain as YYYY-MM-DD.
//
// The note is changed with the frontmatter splice, so every byte outside the
// keys that change is the byte that was there:
//
// - A key whose value is not written in normal form has its text replaced. A
//   list keeps each item's own text when it is a scalar on one line. A comment
//   after the value on its last line stays; a comment on a list's key line, or
//   between or after its earlier items, goes, as it does when the generator
//   puts a list back. A comment never carries meaning, so none changes.
// - Keys out of order are moved, as few as can be: the longest run of keys
//   already in order stays where it is (on a tie, the keys earlier in the file),
//   and every other key is taken out and put back in its normal-form position,
//   with the comment after its value. Comment lines between keys stay where they
//   are.
//
// Each step is read back by the splice, so a value never changes. A second run
// on the result finds nothing to change.
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';
import { yamlScalar } from '../note/text';
import { type FrontmatterEntry, type ParsedNote, parseNote } from '../read/note';
import { NORMAL_FORM, type NoteType } from '../schema/normal-form';
import { type FrontmatterChange, spliceFrontmatter } from './frontmatter-splice';

export type NormalFormResult =
  | {
      ok: true;
      /** Why the note is not in normal form, one entry per key; empty when it is. */
      problems: string[];
      /** The note in normal form: the source itself when it already is. */
      source: string;
    }
  | { ok: false; problem: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Each item of a list entry as it is written, when it is a scalar on one line;
 * otherwise as the generator writes it. `text` is the entry's own text.
 */
function itemTexts(text: string, items: readonly string[]): string[] {
  const document = parseDocument(text);
  const pair = isMap(document.contents) ? document.contents.items[0] : undefined;
  const list = pair !== undefined && isSeq(pair.value) ? pair.value.items : [];
  return items.map((item, index) => {
    const node = list[index];
    const range = isScalar(node) && node.anchor === undefined ? node.range : undefined;
    const written = range == null ? undefined : text.slice(range[0], range[1]);
    return written !== undefined && written !== '' && !/[\r\n]/.test(written) ? written : yamlScalar(item);
  });
}

/**
 * The entry's text as normal form writes it, or null when normal form leaves
 * the value as it is written. A list goes in block style with two-space
 * indentation, each item as it is written; an empty list is `[]`.
 */
function normalText(entry: FrontmatterEntry, source: string, dateKeys: ReadonlySet<string>): string | null {
  const { key, value } = entry;
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    if (value.length === 0) return `${key}: []`;
    const items = itemTexts(source.slice(entry.start, entry.end), value);
    return [`${key}:`, ...items.map((item) => `  - ${item}`)].join('\n');
  }
  if (dateKeys.has(key) && typeof value === 'string' && DATE.test(value)) return `${key}: ${value}`;
  return null;
}

function styleProblem(entry: FrontmatterEntry): string {
  return Array.isArray(entry.value)
    ? `${entry.key} is not a list in block style with two-space indentation`
    : `${entry.key} is not a date written plain as YYYY-MM-DD`;
}

/**
 * The indices of the longest run of ranks in increasing order. On a tie, the
 * run that starts earlier, and then goes on earlier, in the file.
 */
function longestInOrder(ranks: readonly number[]): Set<number> {
  const length = ranks.map(() => 1);
  for (let i = ranks.length - 1; i >= 0; i -= 1) {
    for (let j = i + 1; j < ranks.length; j += 1) {
      if ((ranks[j] as number) > (ranks[i] as number)) length[i] = Math.max(length[i] as number, (length[j] as number) + 1);
    }
  }
  const kept = new Set<number>();
  let want = Math.max(0, ...length);
  let after = -1;
  for (let i = 0; i < ranks.length && want > 0; i += 1) {
    if (length[i] === want && (ranks[i] as number) > after) {
      kept.add(i);
      after = ranks[i] as number;
      want -= 1;
    }
  }
  return kept;
}

/** The text after an entry's value on its last line, without the line break: a comment, or nothing. */
function trailingText(note: ParsedNote, entry: FrontmatterEntry): string {
  const lineEnd = note.source.indexOf('\n', entry.end);
  const end = lineEnd === -1 || lineEnd >= note.frontmatter.end ? note.frontmatter.end : lineEnd;
  return note.source.slice(entry.end, end).replace(/\r?\n?$/, '');
}

/** The note in normal form, and why it was not. `type` names the note type whose schema it passed. */
export function normaliseFrontmatter(note: ParsedNote, type: NoteType): NormalFormResult {
  const { order, dateKeys } = NORMAL_FORM[type];
  if (!note.keyPerLine) return { ok: false, problem: 'its frontmatter is not written one key to a line' };
  const unknown = note.entries.find((entry) => !order.includes(entry.key));
  if (unknown !== undefined) return { ok: false, problem: `${unknown.key} is not a key of a ${type} note` };

  const kept = longestInOrder(note.entries.map((entry) => order.indexOf(entry.key)));
  const moved = note.entries.filter((_, index) => !kept.has(index));
  const restyled = note.entries
    .map((entry) => ({ entry, text: normalText(entry, note.source, dateKeys) }))
    .filter(({ entry, text }) => text !== null && text !== note.source.slice(entry.start, entry.end).replace(/\r\n/g, '\n'));
  const problems = [
    ...moved.map((entry) => `${entry.key} is out of normal-form order`),
    ...[...restyled].sort((a, b) => order.indexOf(a.entry.key) - order.indexOf(b.entry.key)).map(({ entry }) => styleProblem(entry)),
  ];
  if (problems.length === 0) return { ok: true, problems, source: note.source };

  const newText = new Map(restyled.map(({ entry, text }) => [entry.key, text as string]));
  // First the keys that stay get their new text and the keys that move are taken out…
  const first: FrontmatterChange[] = [
    ...moved.map((entry) => ({ key: entry.key, entry: null })),
    ...restyled
      .filter(({ entry }) => !moved.includes(entry))
      .map(({ entry, text }) => ({ key: entry.key, entry: { text: text as string, value: entry.value } })),
  ];
  const taken = spliceFrontmatter(note, order, first);
  if (!taken.ok) return taken;
  if (moved.length === 0) return { ok: true, problems, source: taken.source };
  // …then the keys that move are put back in their place, each with the comment after its value.
  const between = parseNote(taken.source);
  if (!between.ok) return { ok: false, problem: 'its frontmatter would not read as the same keys after the change' };
  const second: FrontmatterChange[] = moved.map((entry) => {
    const text = newText.get(entry.key) ?? note.source.slice(entry.start, entry.end);
    return { key: entry.key, entry: { text: `${text}${trailingText(note, entry)}`, value: entry.value } };
  });
  const placed = spliceFrontmatter(between.note, order, second);
  if (!placed.ok) return placed;
  return { ok: true, problems, source: placed.source };
}

/** A note's source in normal form, read first. `type` names the note type whose schema it passed. */
export function normaliseNote(source: string, type: NoteType): NormalFormResult {
  const parsed = parseNote(source);
  if (!parsed.ok) return parsed;
  return normaliseFrontmatter(parsed.note, type);
}
