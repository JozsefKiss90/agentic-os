// Normal form as a property: for random tool notes whose keys are shuffled,
// whose lists are written in any YAML style and whose dates are quoted, with
// comment lines and either line ending, one pass of normalise gives a note in
// normal form that a second pass leaves byte for byte, with the same values,
// its keys in normal-form order and its body untouched.
import fc from 'fast-check';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, test } from 'vitest';
import { parseNote } from '@/engine/read';
import { TOOL_NOTE_DATE_KEYS, TOOL_NOTE_GENERATOR_KEYS, TOOL_NOTE_PARTNER_KEYS } from '@/engine/schema/tool-note';
import { normaliseNote } from '@/engine/translate';

const SEED = 20261202;
const runs = Number(process.env.AGENTIC_OS_PROPERTY_RUNS ?? 300);
const seed = Number(process.env.AGENTIC_OS_PROPERTY_SEED ?? SEED);

const ORDER: readonly string[] = [...TOOL_NOTE_GENERATOR_KEYS, ...TOOL_NOTE_PARTNER_KEYS];
const DATE_KEYS: ReadonlySet<string> = new Set(TOOL_NOTE_DATE_KEYS);

/** Words, some of which a YAML reader would take for something other than text unless quoted. */
const word = fc.oneof(
  fc.stringMatching(/^[a-z][a-z0-9 ]{0,6}[a-z0-9]$/),
  fc.constantFrom('--version', 'yes', 'no', '1.0', 'null', 'a: b', '#x', 'x # y', "it's"),
);
const date = fc.date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));

type Written = { key: string; value: string | string[]; text: string[] };

/** A scalar as YAML text that reads as itself: quoted with double or single quotes. */
const quoted = (value: string, style: number) => (style === 0 ? JSON.stringify(value) : `'${value.replaceAll("'", "''")}'`);

/** One entry, written in one of several styles that all read as `value`. */
function entryArbitrary(key: string): fc.Arbitrary<Written> {
  if (DATE_KEYS.has(key)) {
    return fc.tuple(date, fc.integer({ min: 0, max: 2 })).map(([value, style]) => ({
      key,
      value,
      text: [`${key}: ${style === 2 ? value : quoted(value, style)}`],
    }));
  }
  const list = fc.tuple(fc.array(word, { maxLength: 3 }), fc.integer({ min: 0, max: 3 })).map(([items, style]) => {
    let text: string[];
    if (items.length === 0) text = [style === 0 ? `${key}: []` : `${key}: [ ]`];
    else if (style === 0) text = [`${key}: [${items.map((item) => quoted(item, 0)).join(', ')}]`];
    else if (style === 1) text = [`${key}:`, ...items.map((item) => `    - ${quoted(item, 1)}`)];
    else if (style === 2) text = [`${key}:`, ...items.map((item) => `- ${quoted(item, 0)}`)];
    else text = [`${key}:`, ...items.map((item) => `  - ${quoted(item, 0)}`)];
    return { key, value: items, text };
  });
  const scalar = fc.tuple(word, fc.integer({ min: 0, max: 1 })).map(([value, style]) => ({ key, value, text: [`${key}: ${quoted(value, style)}`] }));
  return fc.oneof(list, scalar);
}

const noteArbitrary = fc
  .record({
    eol: fc.constantFrom('\n', '\r\n'),
    entries: fc.tuple(...ORDER.map((key) => fc.option(entryArbitrary(key), { nil: undefined }))),
    shuffle: fc.array(fc.nat(), { minLength: ORDER.length, maxLength: ORDER.length }),
    comments: fc.array(fc.boolean(), { minLength: ORDER.length, maxLength: ORDER.length }),
    body: fc.array(fc.stringMatching(/^[^\r\n]{0,20}$/), { maxLength: 4 }),
  })
  .map(({ eol, entries, shuffle, comments, body }) => {
    const present = entries.filter((entry): entry is Written => entry !== undefined);
    const shuffled = present
      .map((entry, index) => ({ entry, rank: shuffle[index] ?? 0 }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ entry }) => entry);
    const lines = ['---'];
    shuffled.forEach((entry, index) => {
      lines.push(...entry.text);
      if (comments[index]) lines.push(`# after ${entry.key}`);
    });
    const bodyText = ['---', '', ...body, ''].join(eol);
    return { source: `${lines.join(eol)}${eol}${bodyText}`, values: Object.fromEntries(present.map((entry) => [entry.key, entry.value])), bodyText };
  });

describe('normal form', () => {
  test('one pass reaches a fixed point, with the same values, the keys in order and the body untouched', () => {
    fc.assert(
      fc.property(noteArbitrary, ({ source, values, bodyText }) => {
        const before = parseNote(source);
        expect(before.ok).toBe(true);
        if (!before.ok) return;
        expect(isDeepStrictEqual(Object.fromEntries(before.note.entries.map((e) => [e.key, e.value])), values)).toBe(true);

        const first = normaliseNote(source, 'tool');

        expect(first).toMatchObject({ ok: true });
        if (!first.ok) return;
        const second = normaliseNote(first.source, 'tool');
        expect(second).toEqual({ ok: true, problems: [], source: first.source });

        const after = parseNote(first.source);
        if (!after.ok) throw new Error(after.problem);
        expect(isDeepStrictEqual(Object.fromEntries(after.note.entries.map((e) => [e.key, e.value])), values)).toBe(true);
        const ranks = after.note.entries.map((entry) => ORDER.indexOf(entry.key));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        expect(first.source.endsWith(bodyText)).toBe(true);
        // Read independently of the code: lists in block style, two-space indented, and dates plain.
        for (const entry of after.note.entries) {
          const lines = first.source.slice(entry.start, entry.end).split(/\r?\n/);
          if (Array.isArray(entry.value)) {
            expect(lines).toHaveLength(entry.value.length === 0 ? 1 : entry.value.length + 1);
            if (entry.value.length === 0) expect(lines[0]).toBe(`${entry.key}: []`);
            else expect(lines.slice(1).every((line) => /^ {2}- \S/.test(line))).toBe(true);
          } else if (DATE_KEYS.has(entry.key)) {
            expect(lines).toEqual([`${entry.key}: ${String(entry.value)}`]);
          }
        }
        // A note already in normal form is reported as such and left byte for byte.
        if (first.problems.length === 0) expect(first.source).toBe(source);
      }),
      { numRuns: runs, seed },
    );
  });
});
