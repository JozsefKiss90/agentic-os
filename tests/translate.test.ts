import { describe, expect, test } from 'vitest';
import { DATA_ATTRIBUTES, htmlToMarkdown, markdownToHtml, readMeaning } from '@/engine/translate';

const roundTrip = (markdown: string): string => htmlToMarkdown(markdownToHtml(markdown));

describe('a note as HTML', () => {
  test('marks a wikilink with its target id, alias and heading', () => {
    const html = markdownToHtml('See [[7A|Autonomous research]], [[T7]] and [[7A#Notes]].\n');

    expect(html).toContain(
      '<a data-wikilink-target="7A" data-wikilink-alias="Autonomous research">Autonomous research</a>',
    );
    expect(html).toContain('<a data-wikilink-target="T7">T7</a>');
    expect(html).toContain('<a data-wikilink-target="7A" data-wikilink-heading="Notes">');
  });

  test('gives a wikilink no address, so the reader decides where it leads', () => {
    expect(markdownToHtml('[[7A]]\n')).not.toContain('href');
  });

  test('carries the frontmatter and the two fence comments as data attributes', () => {
    const html = markdownToHtml(
      '---\ntype: tool\nid: serena\n---\n\n<!-- generated:start -->\n# Serena\n<!-- generated:end -->\n',
    );

    expect(html).toContain('<div data-frontmatter="type: tool\nid: serena" hidden></div>');
    expect(html).toContain('<div data-fence-comment="start" hidden></div>');
    expect(html).toContain('<div data-fence-comment="end" hidden></div>');
    expect(html).not.toContain('<!--');
  });

  test('gives a link an address only when it leads to a web page, a mail address or a place in the vault', () => {
    const html = markdownToHtml(
      '[a](https://example.org) [b](http://example.org) [c](mailto:partner@example.org) [d](notes/other.md) [e](#notes) [f](a/b:c)\n',
    );

    expect(html).toContain('href="https://example.org"');
    expect(html).toContain('href="http://example.org"');
    expect(html).toContain('href="mailto:partner@example.org"');
    expect(html).toContain('href="notes/other.md"');
    expect(html).toContain('href="#notes"');
    expect(html).toContain('href="a/b:c"');
  });

  test.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'javascript&#58;alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
  ])('gives a link to %s no address to follow', (address) => {
    const html = markdownToHtml(`[click](${address})\n`);

    expect(html).not.toContain('href');
    expect(html).toContain('<a data-link-address="');
  });
});

describe('the data attributes', () => {
  test('are the ones a note is rendered with', () => {
    const html = markdownToHtml(
      '---\nid: a\n---\n\n<!-- generated:start -->\n\n[[7A#Notes|the notes]] [a](<b c>) `d  e`\n\n```ts title="f"\ng\n```\n',
    );

    for (const attribute of Object.values(DATA_ATTRIBUTES)) expect(html).toContain(`${attribute}="`);
    expect(html.match(/data-[a-z-]+(?==)/g)?.every((name) => Object.values<string>(DATA_ATTRIBUTES).includes(name))).toBe(true);
  });
});

describe('a note to HTML and back', () => {
  test('keeps wikilinks with an alias, a heading or neither', () => {
    const note = 'See [[7A|Autonomous research]], [[T7]], [[7A#Notes]] and [[7A#Notes|the notes]].\n';

    expect(roundTrip(note)).toBe(note);
  });

  test('keeps the escaped alias pipe of a wikilink inside a table', () => {
    const note = '| Tool            | Tier |\n| --------------- | ---- |\n| [[serena\\|Serena]] | T7   |\n';

    expect(roundTrip(note)).toContain('[[serena\\|Serena]]');
  });

  test('keeps the frontmatter byte for byte, a leading non-breaking space included', () => {
    const frontmatter = '---\ntype: tool\nid:   serena  # odd spacing\nneeds:\n  - N01\n  -  N02\naliases: [Serena]\n---\n';

    expect(roundTrip(`${frontmatter}\nBody.\n`)).toBe(`${frontmatter}\nBody.\n`);
  });

  test('keeps the two fence comments around the generated block', () => {
    const note = '<!-- generated:start -->\n\n# Serena\n\n<!-- generated:end -->\n\nA partner note.\n';

    expect(roundTrip(note)).toBe(note);
  });

  test('keeps a fenced code block to the line, blank lines at either end included', () => {
    const note = '```js\n\n  const a  =  1;\n\n```\n';

    expect(roundTrip(note)).toBe(note);
  });

  test('keeps the words after a fenced code block\'s language', () => {
    const note = '```ts title="a.ts"\nconst a = 1;\n```\n';

    expect(roundTrip(note)).toBe(note);
  });

  test('keeps a link address that HTML would write differently', () => {
    const note = '[a file](<notes/my file.md>)\n';

    expect(readMeaning(roundTrip(note)).linkTargets).toEqual(['notes/my file.md']);
  });

  test('keeps a link whose address is not followed', () => {
    const note = '[click](javascript:alert\\(1\\)) and [x](data:text/html,<b>)\n';

    expect(readMeaning(roundTrip(note)).linkTargets).toEqual(['javascript:alert(1)', 'data:text/html,<b>']);
  });

  test('keeps a tight list tight when an item holds a nested list', () => {
    const note = '- one\n  1. first\n  2. second\n- two\n';

    expect(roundTrip(note)).toBe(note);
  });

  test('writes a link in full, never in the short form', () => {
    expect(roundTrip('<https://example.org>\n')).toBe('[https://example.org](https://example.org)\n');
  });

  test('keeps the spaces inside a code span', () => {
    expect(roundTrip('Run `a  b` and `  `.\n')).toBe('Run `a  b` and `  `.\n');
  });
});

describe('the meaning of a note', () => {
  test('is its frontmatter values, its tree shape and its link targets', () => {
    const meaning = readMeaning(
      '---\nid: serena\nneeds: [N01, N02]\nmoved_on: 2026-11-25\n---\n\n# Serena\n\nSee [[7A#Notes|the notes]] and [the site](https://example.org).\n',
    );

    expect(meaning.frontmatter).toEqual({ id: 'serena', needs: ['N01', 'N02'], moved_on: '2026-11-25' });
    expect(meaning.linkTargets).toEqual(['[[7A#Notes|the notes]]', 'https://example.org']);
    expect(meaning.shape).toEqual([
      'root',
      ['yaml'],
      ['heading 1', ['text', 'Serena']],
      ['paragraph', ['text', 'See'], ['wikilink'], ['text', 'and'], ['link', ['text', 'the site']], ['text', '.']],
    ]);
  });

  test('is the same however the note is laid out', () => {
    const loose = '---\nneeds: [N01]\n---\nTitle\n=====\n\n    indented code\n\n* one\n* two   words\n';
    const tidy = '---\nneeds:\n  - N01\n---\n\n# Title\n\n```\nindented code\n```\n\n- one\n- two words\n';

    expect(readMeaning(loose)).toEqual(readMeaning(tidy));
  });

  test('differs when a link target, a frontmatter value or the tree differs', () => {
    const base = readMeaning('---\nid: a\n---\n\nSee [[7A]].\n');

    expect(readMeaning('---\nid: a\n---\n\nSee [[7B]].\n')).not.toEqual(base);
    expect(readMeaning('---\nid: b\n---\n\nSee [[7A]].\n')).not.toEqual(base);
    expect(readMeaning('---\nid: a\n---\n\n- See [[7A]].\n')).not.toEqual(base);
  });

  test('tells the start fence comment from the end one', () => {
    const inOrder = readMeaning('<!-- generated:start -->\n\n<!-- generated:end -->\n');
    const swapped = readMeaning('<!-- generated:end -->\n\n<!-- generated:start -->\n');

    expect(inOrder.shape).toEqual(['root', ['html start'], ['html end']]);
    expect(swapped).not.toEqual(inOrder);
  });
});
