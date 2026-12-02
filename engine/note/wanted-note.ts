// What the generator wants a note to hold: the values of its own keys and its
// generated block. The generator plans every kind of note from this one shape.
import { GENERATED_END, GENERATED_START } from '../schema/tool-note';
import { type FrontmatterValue, frontmatterEntry } from './text';

export type WantedNote = {
  /** The note's path inside the vault: `<folder>/<id>.md`. */
  path: string;
  /** The generator's keys in normal-form order, as the note type's schema declares them. */
  keys: readonly string[];
  /** What the matrix says each of the generator's keys holds. */
  values: Readonly<Record<string, FrontmatterValue>>;
  /** The generated block, from the start fence comment to the end one. */
  block: string;
  /** Partner keys written once, when the note is created, and never again. */
  firstWritten: Readonly<Record<string, FrontmatterValue>>;
};

/** The generator's entries, in normal-form order, each without a final line break. */
export function generatorEntries(note: WantedNote): { key: string; text: string }[] {
  return note.keys.map((key) => {
    const value = note.values[key];
    if (value === undefined) throw new Error(`${note.path}: the generator has no value for ${key}`);
    return { key, text: frontmatterEntry(key, value) };
  });
}

/** A generated block of markdown blocks, one blank line between each. */
export function generatedBlock(blocks: readonly string[]): string {
  return [GENERATED_START, ...blocks, GENERATED_END].join('\n\n');
}

/** The whole text of a note the generator creates. */
export function newNote(note: WantedNote): string {
  const frontmatter = [
    ...generatorEntries(note).map((entry) => entry.text),
    ...Object.entries(note.firstWritten).map(([key, value]) => frontmatterEntry(key, value)),
  ];
  return `---\n${frontmatter.join('\n')}\n---\n\n${note.block}\n`;
}
