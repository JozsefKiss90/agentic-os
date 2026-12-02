// The body edit: an edit to a note's body is applied by splicing only the
// changed text into the original source, so a diff shows the edit and nothing
// else. It is a function the commands may use; no route and no Jarvis view
// calls it.
import fc from 'fast-check';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { spliceBodyEdit } from '@/engine/translate';

const SEED = 20261202;
const runs = Number(process.env.AGENTIC_OS_PROPERTY_RUNS ?? 500);
const seed = Number(process.env.AGENTIC_OS_PROPERTY_SEED ?? SEED);

const NOTE = '---\ntype: note\ntitle: An idea\n---\n\nFirst paragraph.\n\nSecond paragraph.\n';

describe('spliceBodyEdit', () => {
  test('writes only the changed text, and says where it is', () => {
    const result = spliceBodyEdit(NOTE, '\nFirst paragraph.\n\nSecond, edited paragraph.\n');

    expect(result).toEqual({
      ok: true,
      source: '---\ntype: note\ntitle: An idea\n---\n\nFirst paragraph.\n\nSecond, edited paragraph.\n',
      changed: { start: 59, end: 67 },
    });
    if (result.ok) expect(result.source.slice(result.changed.start, result.changed.end)).toBe(', edited');
  });

  test('leaves the source as it is when the body is the same', () => {
    expect(spliceBodyEdit(NOTE, '\nFirst paragraph.\n\nSecond paragraph.\n')).toEqual({ ok: true, source: NOTE, changed: { start: 71, end: 71 } });
  });

  test('takes the whole source as the body of a note without frontmatter, such as the index', () => {
    expect(spliceBodyEdit('# Index\n\nText.\n', '# Index\n\nMore text.\n')).toEqual({
      ok: true,
      source: '# Index\n\nMore text.\n',
      changed: { start: 9, end: 15 },
    });
  });

  test('refuses a note whose frontmatter is not closed', () => {
    expect(spliceBodyEdit('---\ntype: note\n\nText.\n', 'Other.\n')).toEqual({ ok: false, problem: 'its frontmatter is not closed by a --- line' });
  });

  test('never splits a character written as two UTF-16 units', () => {
    const result = spliceBodyEdit('---\na: b\n---\n\u{1F600}\n', '\u{1F601}\n');

    expect(result).toMatchObject({ ok: true, changed: { start: 13, end: 15 } });
  });
});

/** A body of lines, some repeated, so an edit can land where the text around it repeats. */
const bodyArbitrary = fc.array(fc.oneof(fc.constantFrom('', 'a', 'aa', '- item', '<!-- generated:start -->', '\u{1F600}'), fc.string({ maxLength: 12 })), {
  maxLength: 8,
});

const caseArbitrary = fc
  .record({
    frontmatter: fc.oneof(fc.constant(''), fc.constantFrom('---\ntype: note\ntitle: T\n---\n', '---\r\na: b\r\n---\r\n')),
    body: bodyArbitrary.map((lines) => lines.join('\n')),
    at: fc.nat(),
    length: fc.nat({ max: 10 }),
    insert: fc.string({ maxLength: 10 }),
  })
  .map(({ frontmatter, body, at, length, insert }) => {
    const start = body.length === 0 ? 0 : at % (body.length + 1);
    const end = Math.min(body.length, start + length);
    // A body that starts with --- would read as frontmatter when there is none.
    const edited = `${body.slice(0, start)}${insert}${body.slice(end)}`;
    return { source: `${frontmatter}${body}`, frontmatter, body, edited, replaced: end - start, inserted: insert.length };
  })
  .filter(({ frontmatter, body, edited }) => frontmatter !== '' || (!body.startsWith('---') && !edited.startsWith('---')));

describe('the body edit property', () => {
  test('bytes outside the changed range are identical after a body edit, and the body is the edited one', () => {
    fc.assert(
      fc.property(caseArbitrary, ({ source, frontmatter, edited, replaced, inserted }) => {
        const result = spliceBodyEdit(source, edited);

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const { start, end } = result.changed;
        const tail = source.length - (result.source.length - end);
        // Every byte before and after the changed range is the byte that was there.
        expect(Buffer.from(result.source.slice(0, start))).toEqual(Buffer.from(source.slice(0, start)));
        expect(Buffer.from(result.source.slice(end))).toEqual(Buffer.from(source.slice(tail)));
        expect(result.source).toBe(`${frontmatter}${edited}`);
        expect(start).toBeGreaterThanOrEqual(frontmatter.length);
        // The range is never wider than the edit, apart from the halves of a character it cut, one at each end.
        expect(end - start).toBeLessThanOrEqual(inserted + 2);
        expect(tail - start).toBeLessThanOrEqual(replaced + 2);
      }),
      { numRuns: runs, seed },
    );
  });
});

describe('who calls the body edit', () => {
  test('no route and no Jarvis view: nothing under app/ refers to it', () => {
    const appDir = path.resolve('app');
    const files = fs.readdirSync(appDir, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(ts|tsx|js|jsx|mjs)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const text = fs.readFileSync(path.join(appDir, name), 'utf8');
      expect(text, name).not.toMatch(/spliceBodyEdit|body-splice/);
    }
  });
});
