import { describe, expect, test } from 'vitest';
import { htmlToMarkdown, markdownToHtml } from '@/engine/translate';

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
});
