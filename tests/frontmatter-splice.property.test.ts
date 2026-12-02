// The splice property from the spec's testing section: a frontmatter splice
// leaves every byte outside the changed keys as it was. For random tool notes,
// with comment lines between the keys, scalars and block lists, either line
// ending and a free body, and for random replacements, removals and insertions,
// the note with the changed keys' lines taken out is the same before and after.
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { parseNote } from '@/engine/read';
import { TOOL_NOTE_GENERATOR_KEYS, TOOL_NOTE_PARTNER_KEYS } from '@/engine/schema/tool-note';
import { type FrontmatterChange, spliceFrontmatter } from '@/engine/translate';

/** A fixed seed, so a failure here is a change in the code or a dependency and never luck. */
const SEED = 20261202;
const runs = Number(process.env.AGENTIC_OS_PROPERTY_RUNS ?? 300);
const seed = Number(process.env.AGENTIC_OS_PROPERTY_SEED ?? SEED);

const ORDER: readonly string[] = [...TOOL_NOTE_GENERATOR_KEYS, ...TOOL_NOTE_PARTNER_KEYS];

type Value = string | string[];

const word = fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/).map((text) => `v${text}`);
const valueArbitrary: fc.Arbitrary<Value> = fc.oneof(word, fc.array(word, { minLength: 1, maxLength: 3 }));

/** An entry's text, one key to a line, lists in block style, without a final line break. */
function entryText(key: string, value: Value, eol: string): string {
  return typeof value === 'string' ? `${key}: ${value}` : [`${key}:`, ...value.map((item) => `  - ${item}`)].join(eol);
}

const caseArbitrary = fc
  .record({
    eol: fc.constantFrom('\n', '\r\n'),
    // Each key of the note type: absent, or present with a value and maybe a comment line after it.
    keys: fc.tuple(...ORDER.map(() => fc.option(fc.record({ value: valueArbitrary, comment: fc.boolean() }), { nil: undefined }))),
    leadingComment: fc.boolean(),
    // Each key: left alone, removed, or set to a new value.
    changes: fc.tuple(...ORDER.map(() => fc.option(fc.option(valueArbitrary, { nil: null }), { nil: undefined }))),
    body: fc.array(fc.stringMatching(/^[^\r\n]{0,20}$/), { maxLength: 4 }),
  })
  .map(({ eol, keys, leadingComment, changes, body }) => {
    const lines: string[] = ['---'];
    if (leadingComment) lines.push('# keys below');
    ORDER.forEach((key, index) => {
      const present = keys[index];
      if (present === undefined) return;
      lines.push(entryText(key, present.value, eol));
      if (present.comment) lines.push(`# after ${key}`);
    });
    lines.push('---', '', ...body, '');
    const source = lines.join(eol);
    const changeList: FrontmatterChange[] = [];
    ORDER.forEach((key, index) => {
      const change = changes[index];
      if (change === undefined) return;
      changeList.push({ key, entry: change === null ? null : { text: entryText(key, change, '\n'), value: change } });
    });
    return { eol, source, changes: changeList };
  });

/** The source with every line of the named keys' entries taken out: the key's line and its list items. */
function withoutKeys(source: string, keys: ReadonlySet<string>): string {
  const lines = source.split(/(?<=\n)/);
  const kept: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const key = /^([a-z_]+):/.exec(line)?.[1];
    if (key !== undefined) skipping = keys.has(key);
    else if (!line.startsWith('  - ')) skipping = false;
    if (!skipping) kept.push(line);
  }
  return kept.join('');
}

describe('the frontmatter splice', () => {
  test('leaves every byte outside the changed keys as it was, and writes in the note\'s own line ending', () => {
    fc.assert(
      fc.property(caseArbitrary, ({ eol, source, changes }) => {
        const note = parseNote(source);
        expect(note.ok).toBe(true);
        if (!note.ok) return;

        const spliced = spliceFrontmatter(note.note, ORDER, changes);

        expect(spliced).toMatchObject({ ok: true });
        if (!spliced.ok) return;
        const changed = new Set(changes.map((change) => change.key));
        expect(withoutKeys(spliced.source, changed)).toBe(withoutKeys(source, changed));
        if (eol === '\r\n') expect(spliced.source.replaceAll('\r\n', '')).not.toContain('\n');
      }),
      { numRuns: runs, seed },
    );
  });
});
