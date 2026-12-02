import { describe, expect, test } from 'vitest';
import { checkFeatureList } from '@/engine/translate';

const ALLOWED_NOTE = `---
type: tool
id: serena
---

<!-- generated:start -->

# Serena

A paragraph with *emphasis*, **strong emphasis**, \`a code span\`, a [link](https://example.org "Example"),
a [[7A|wikilink with an alias]], a [[7A#Notes]] heading link and a plain [[T7]].

<!-- generated:end -->

## Lists

- one
- two
  1. nested
  2. ordered

- [ ] a task
- [x] a done task

| Tool               | Tier |
| ------------------ | :--: |
| [[serena\\|Serena]] | T7   |

\`\`\`ts
const a = 1;
\`\`\`
`;

describe('the feature-list check', () => {
  test('passes a note that uses every allowed construct', () => {
    expect(checkFeatureList(ALLOWED_NOTE)).toEqual([]);
  });

  test.each([
    ['an embed', '![[diagram.png]]', 'embed'],
    ['a block link', '[[7A#^block-id]]', 'block link'],
    ['a callout', '> [!warning] Mind this\n> body', 'callout'],
    ['a block quote', '> quoted', 'block quote'],
    ['raw HTML', '<div>raw</div>', 'raw HTML'],
    ['a footnote reference', 'text[^1]\n\n[^1]: the note', 'footnote'],
    ['an inline footnote', 'text ^[an aside]', 'footnote'],
    ['a hard line break', 'one\\\ntwo', 'hard line break'],
    ['an image', '![alt](picture.png)', 'image'],
    ['a thematic break', 'above\n\n***\n\nbelow', 'thematic break'],
    ['strikethrough', '~~gone~~', 'strikethrough'],
    ['a highlight', '==marked==', 'highlight'],
    ['a tag', 'a #tag here', 'tag'],
    ['inline math', 'so $x^2$ holds', 'math'],
    ['display math', '$$\nx^2\n$$', 'math'],
    ['a comment', 'a %%hidden%% word', 'comment'],
    ['a Dataview block', '```dataview\nTABLE file.name\n```', 'plugin block'],
    ['a Tasks block', '```tasks\nnot done\n```', 'plugin block'],
    ['a reference-style link', '[text][ref]\n\n[ref]: https://example.org', 'reference link'],
    ['a task box holding another character', '- [/] half done', 'custom task box'],
    ['a wikilink inside a link', '[see [[7A]] here](https://example.org)', 'wikilink inside a link'],
    ['a wikilink with a bracket in its alias', '[[7A|Research [beta] ]]', 'wikilink that is not a plain target, heading and alias'],
    ['a wikilink that leads nowhere', '[[|only an alias]]', 'wikilink that is not a plain target, heading and alias'],
    ['a wikilink with an empty step in its heading', '[[7A##Notes]]', 'wikilink that is not a plain target, heading and alias'],
    ['a table row with a cell past the last column', '| a |\n| - |\n| b | lost |', 'table row wider than its header'],
  ])('reports %s', (_name, markdown, construct) => {
    const findings = checkFeatureList(`# Title\n\n${markdown}\n`);

    expect(findings.map((finding) => finding.construct)).toContain(construct);
  });

  test('passes a wikilink to a heading of the same note, to a heading under a heading, and with spaces around it', () => {
    expect(checkFeatureList('[[#Notes]] [[7A#Notes#Open points|the open points]] [[ 7A ]]\n')).toEqual([]);
  });

  test('gives the line and column of each construct', () => {
    const findings = checkFeatureList('# Title\n\nA line with ==a highlight== in it.\n\n> quoted\n');

    expect(findings).toEqual([
      { construct: 'highlight', line: 3, column: 13 },
      { construct: 'block quote', line: 5, column: 1 },
    ]);
  });

  test('reports an HTML comment that is not one of the two fence comments', () => {
    const findings = checkFeatureList('<!-- generated:start -->\n\n<!-- a note to self -->\n\n<!-- generated:end -->\n');

    expect(findings).toEqual([{ construct: 'raw HTML', line: 3, column: 1 }]);
  });

  test('reports a fence comment that does not stand alone as a block', () => {
    const findings = checkFeatureList('Text <!-- generated:start --> on one line.\n\n- <!-- generated:end -->\n');

    expect(findings.map((finding) => [finding.construct, finding.line])).toEqual([
      ['raw HTML', 1],
      ['raw HTML', 3],
    ]);
  });

  test('counts lines from the top of the file, frontmatter included', () => {
    const findings = checkFeatureList('---\ntype: note\ntitle: A note\n---\n\n![[embedded]]\n');

    expect(findings).toEqual([{ construct: 'embed', line: 6, column: 1 }]);
  });
});
