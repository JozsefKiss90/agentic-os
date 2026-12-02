// The round-trip proof: for every note the feature-list check passes, markdown
// to HTML to markdown reaches a fixed point after one normalising pass and the
// note's meaning is unchanged. It runs through the translate functions, so it
// runs under the exact options the engine ships.
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { checkFeatureList, htmlToMarkdown, markdownToHtml, readMeaning } from '@/engine/translate';
import { hostileBodyArbitrary, noteArbitrary } from './note-arbitrary';

/** A fixed seed, so a failure here is a change in the code or a dependency and never luck. */
const SEED = 20261202;
const runs = (byDefault: number): number => Number(process.env.AGENTIC_OS_PROPERTY_RUNS ?? byDefault);
const seed = Number(process.env.AGENTIC_OS_PROPERTY_SEED ?? SEED);
/** A deeper run, asked for through the environment, is given an hour. */
const TIMEOUT = process.env.AGENTIC_OS_PROPERTY_RUNS ? 3_600_000 : 120_000;

const normalise = (markdown: string): string => htmlToMarkdown(markdownToHtml(markdown));

/** What the spec promises for one note that passes the check. */
function expectRoundTrip(markdown: string): string {
  const once = normalise(markdown);

  // A fixed point after one normalising pass.
  expect(normalise(once)).toBe(once);
  // The pass keeps the note within the feature list.
  expect(checkFeatureList(once)).toEqual([]);
  // Frontmatter values, tree shape and link targets are unchanged.
  expect(readMeaning(once)).toEqual(readMeaning(markdown));
  return once;
}

describe('markdown to HTML to markdown', () => {
  test('reaches a fixed point after one pass and keeps the meaning of a generated note', () => {
    fc.assert(
      fc.property(noteArbitrary, ({ markdown, frontmatter }) => {
        fc.pre(checkFeatureList(markdown).length === 0);

        const once = expectRoundTrip(markdown);

        // The frontmatter is carried, never re-printed.
        expect(once.startsWith(frontmatter)).toBe(true);
      }),
      { numRuns: runs(400), seed },
    );
  }, TIMEOUT);

  test('does the same for a body of hostile punctuation', () => {
    fc.assert(
      fc.property(hostileBodyArbitrary, (markdown) => {
        fc.pre(checkFeatureList(markdown).length === 0);

        expectRoundTrip(markdown);
      }),
      { numRuns: runs(3000), seed },
    );
  }, TIMEOUT);

  test('never throws, whatever the note holds', () => {
    fc.assert(
      fc.property(fc.oneof(hostileBodyArbitrary, fc.string({ unit: 'grapheme', maxLength: 80 })), (markdown) => {
        checkFeatureList(markdown);
        normalise(normalise(markdown));
      }),
      { numRuns: runs(1000), seed },
    );
  }, TIMEOUT);
});

describe('the generated notes', () => {
  const sample = fc.sample(noteArbitrary, { numRuns: 400, seed });
  const clean = sample.filter(({ markdown }) => checkFeatureList(markdown).length === 0);

  test('pass the feature-list check often enough for the property to mean something', () => {
    expect(clean.length).toBeGreaterThan(sample.length / 4);
  });

  test('reach every construct on the feature list', () => {
    const seen = new Set<string>();
    const walk = (shape: unknown): void => {
      if (!Array.isArray(shape)) return;
      seen.add(String(shape[0]).split(' ')[0] ?? '');
      shape.slice(1).forEach(walk);
    };
    let tasks = 0;
    let wikilinksWithAlias = 0;
    let wikilinksWithHeading = 0;
    for (const { markdown } of clean) {
      const meaning = readMeaning(markdown);
      walk(meaning.shape);
      tasks += JSON.stringify(meaning.shape).includes('listItem [x]') ? 1 : 0;
      wikilinksWithAlias += meaning.linkTargets.some((target) => /^\[\[[^#|]+\|/.test(target)) ? 1 : 0;
      wikilinksWithHeading += meaning.linkTargets.some((target) => /^\[\[[^|]+#/.test(target)) ? 1 : 0;
    }

    expect([...seen].sort()).toEqual(
      [
        'code',
        'emphasis',
        'heading',
        'html',
        'inlineCode',
        'link',
        'list',
        'listItem',
        'ordered',
        'paragraph',
        'root',
        'strong',
        'table',
        'tableCell',
        'tableRow',
        'text',
        'wikilink',
        'yaml',
      ].sort(),
    );
    expect(tasks).toBeGreaterThan(0);
    expect(wikilinksWithAlias).toBeGreaterThan(0);
    expect(wikilinksWithHeading).toBeGreaterThan(0);
  });

  test('always hold the two fence comments and readable frontmatter', () => {
    for (const { markdown } of clean) {
      const meaning = readMeaning(markdown);
      expect(JSON.stringify(meaning.shape).match(/\["html"\]/g)).toHaveLength(2);
      expect(meaning.frontmatter).toHaveProperty('type');
    }
  });
});
