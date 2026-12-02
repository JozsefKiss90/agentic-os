// Generated notes for the round-trip property: frontmatter with the keys the
// spec gives each note type, a generated block between the two fence comments,
// and a free body built from the constructs on the closed feature list.
//
// The text inside those constructs is deliberately hostile: it is drawn from
// markdown and Obsidian punctuation, so a note may come out holding a tag, a
// highlight or another construct outside the list. The property keeps only the
// notes the feature-list check passes, which is what the guarantee is stated for.
import fc from 'fast-check';

const join =
  (separator: string) =>
  (parts: readonly string[]): string =>
    parts.join(separator);

/** Punctuation that markdown, GFM or Obsidian gives a meaning to, with a non-breaking space. */
const HOSTILE_CHARACTERS = [...'ab[](|)!#>*_-`\\=%^$~:1.+&<"\'/@', ' '];

const plainWord = fc.stringMatching(/^[A-Za-z]{1,8}$/);
const hostileWord = fc.array(fc.constantFrom(...HOSTILE_CHARACTERS), { minLength: 1, maxLength: 6 }).map(join(''));
const word = fc.oneof({ weight: 4, arbitrary: plainWord }, { weight: 1, arbitrary: hostileWord });
const words = fc.array(word, { minLength: 1, maxLength: 5 }).map(join(' '));
const plainWords = fc.array(plainWord, { minLength: 1, maxLength: 4 }).map(join(' '));

const toolId = fc.stringMatching(/^[a-z][a-z0-9-]{0,11}$/);
const clusterId = fc.stringMatching(/^[1-9][A-D]$/);
const tierId = fc.stringMatching(/^T[1-9]$/);
const needId = fc.stringMatching(/^N[0-9]{2}$/);
const noteId = fc.oneof(toolId, clusterId, tierId, needId);
const date = fc.stringMatching(/^20[2-3][0-9]-(0[1-9]|1[0-2])-(0[1-9]|1[0-9]|2[0-8])$/);

// ---------------------------------------------------------------------------
// Frontmatter
// ---------------------------------------------------------------------------

/** A scalar as the generator would write it: bare when it is a plain word, quoted otherwise. */
const scalar = fc.oneof(plainWords, words.map((value) => JSON.stringify(value)));

/** A block-style list. An item may start with a non-breaking space, as Obsidian 1.15.1 was seen to write. */
const blockList = (item: fc.Arbitrary<string>) =>
  fc
    .array(fc.tuple(fc.boolean(), item), { maxLength: 4 })
    .map((items) =>
      items.length === 0
        ? ' []'
        : items.map(([nonBreaking, value]) => `\n  - ${nonBreaking ? ' ' : ''}${value}`).join(''),
    );

const key = (name: string, value: fc.Arbitrary<string>) => value.map((written) => `${name}:${written}`);
const scalarKey = (name: string, value: fc.Arbitrary<string>) => key(name, value.map((written) => ` ${written}`));
const optional = (line: fc.Arbitrary<string>) => fc.option(line, { nil: undefined });

const moveKeys = [
  optional(scalarKey('evidence', fc.constantFrom('path:engine/cli.ts', 'config:package.json', 'url:https://example.org/x'))),
  optional(key('invoke', blockList(fc.constantFrom('npx', 'vitest', '--version', '"a b"')))),
  optional(scalarKey('usable_by', plainWord)),
  optional(scalarKey('usable_on', date)),
  optional(scalarKey('presence', fc.constantFrom('standing', 'triggered'))),
  optional(scalarKey('probe', fc.constantFrom('process:ollama', 'port:11434', 'http://localhost:3000/health', 'file:/tmp/x'))),
  optional(scalarKey('active_declared', fc.constantFrom('yes', 'no', '"yes"'))),
  optional(scalarKey('moved_by', plainWord)),
  optional(scalarKey('moved_on', date)),
  optional(scalarKey('moved_from', fc.constantFrom('catalogued', 'implemented', 'retired'))),
  optional(scalarKey('retired_reason', scalar)),
  optional(scalarKey('replaced_by', toolId)),
];

const toolFrontmatter = fc.tuple(
  fc.constant('type: tool'),
  scalarKey('id', toolId),
  scalarKey('name', scalar),
  key('aliases', blockList(scalar)),
  scalarKey('kind', plainWords),
  scalarKey('tier', tierId),
  scalarKey('cluster', clusterId),
  key('needs', blockList(needId)),
  key('used_by', blockList(plainWord)),
  scalarKey('decision_class', fc.constantFrom('Core v1', 'Reference', 'Guarded', 'Out of scope', 'Unverified')),
  scalarKey('status', fc.constantFrom('catalogued', 'implemented', 'retired')),
  ...moveKeys,
);

const clusterFrontmatter = fc.tuple(
  fc.constant('type: cluster'),
  scalarKey('id', clusterId),
  scalarKey('name', scalar),
  key('aliases', blockList(scalar)),
  scalarKey('tier', tierId),
);

const tierFrontmatter = fc.tuple(
  fc.constant('type: tier'),
  scalarKey('id', tierId),
  scalarKey('name', scalar),
  key('aliases', blockList(scalar)),
);

const needFrontmatter = fc.tuple(
  fc.constant('type: need'),
  scalarKey('id', needId),
  scalarKey('name', scalar),
  key('aliases', blockList(scalar)),
  scalarKey('home_cluster', clusterId),
  scalarKey('phase', plainWords),
);

const freeNoteFrontmatter = fc.tuple(fc.constant('type: note'), scalarKey('title', scalar));

const frontmatter: fc.Arbitrary<string> = fc
  .oneof<fc.Arbitrary<Array<string | undefined>>[]>(
    toolFrontmatter,
    clusterFrontmatter,
    tierFrontmatter,
    needFrontmatter,
    freeNoteFrontmatter,
  )
  .map((lines) => `---\n${lines.filter((line) => line !== undefined).join('\n')}\n---\n`);

// ---------------------------------------------------------------------------
// Inline content
// ---------------------------------------------------------------------------

const heading = plainWords;

/** A wikilink: a bare id, with an alias, a heading or both. `pipe` is how the alias pipe is written. */
const wikilink = (pipe: string) =>
  fc
    .tuple(noteId, fc.option(heading, { nil: undefined }), fc.option(words, { nil: undefined }))
    .map(([id, toHeading, alias]) => `[[${id}${toHeading ? `#${toHeading}` : ''}${alias ? `${pipe}${alias}` : ''}]]`);

const address = fc.constantFrom(
  'https://example.org',
  'https://example.org/a/b?c=d&e=f#g',
  'https://github.com/quartz-community/remark-obsidian',
  'notes/other.md',
  'mailto:partner@example.org',
  'javascript:alert\\(1\\)',
  '<notes/my file.md>',
);

const link = fc
  .tuple(words, address, fc.option(plainWords, { nil: undefined }))
  .map(([text, to, title]) => `[${text}](${to}${title ? ` "${title}"` : ''})`);

const codeSpan = fc
  .array(fc.constantFrom(...'ab *_[]|#<>=$%~: '), { minLength: 1, maxLength: 8 })
  .map((characters) => `\`${characters.join('')}\``);

const inline = (pipe: string) =>
  fc
    .array(
      fc.oneof(
        { weight: 5, arbitrary: words },
        { weight: 1, arbitrary: words.map((text) => `*${text}*`) },
        { weight: 1, arbitrary: words.map((text) => `**${text}**`) },
        { weight: 1, arbitrary: words.map((text) => `***${text}***`) },
        { weight: 1, arbitrary: codeSpan },
        { weight: 1, arbitrary: link },
        { weight: 2, arbitrary: wikilink(pipe) },
      ),
      { minLength: 1, maxLength: 5 },
    )
    .map(join(' '));

const text = inline('|');
/** Inside a table the alias pipe of a wikilink is escaped. */
const cellText = inline('\\|');

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

const headingBlock = fc.tuple(fc.integer({ min: 1, max: 6 }), text).map(([depth, content]) => `${'#'.repeat(depth)} ${content}`);

const paragraph = fc.array(text, { minLength: 1, maxLength: 3 }).map(join('\n'));

const fencedCode = fc
  .tuple(
    fc.constantFrom('', 'ts', 'js', 'text', 'yaml', 'ts title="a.ts"'),
    fc.array(
      fc.array(fc.constantFrom(...'ab <>#*_[]|-=$%\t '), { maxLength: 12 }).map(join('')),
      { maxLength: 4 },
    ),
  )
  .map(([language, lines]) => `\`\`\`${language}\n${lines.map((line) => `${line}\n`).join('')}\`\`\``);

const table = fc
  .integer({ min: 1, max: 4 })
  .chain((width) =>
    fc.tuple(
      fc.array(plainWords, { minLength: width, maxLength: width }),
      fc.array(fc.constantFrom('---', ':--', '--:', ':-:'), { minLength: width, maxLength: width }),
      fc.array(fc.array(cellText, { minLength: width, maxLength: width }), { maxLength: 3 }),
    ),
  )
  .map(([header, alignment, rows]) => [header, alignment, ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n'));

type ListItem = { text: string; box: string; children: ListItem[] };

const listItem: fc.Arbitrary<ListItem> = fc.letrec<{ item: ListItem }>((tie) => ({
  item: fc.record({
    text,
    box: fc.constantFrom('', '', '[ ] ', '[x] '),
    children: fc.oneof(
      { depthSize: 'small', depthIdentifier: 'list' },
      fc.constant<ListItem[]>([]),
      fc.array(tie('item'), { maxLength: 3, depthIdentifier: 'list' }),
    ),
  }),
})).item;

function writeList(items: readonly ListItem[], ordered: boolean, indent: string): string {
  return items
    .map((item, index) => {
      const marker = ordered ? `${index + 1}. ` : '- ';
      const nested = item.children.length > 0 ? `\n${writeList(item.children, !ordered, indent + ' '.repeat(marker.length))}` : '';
      return `${indent}${marker}${item.box}${item.text}${nested}`;
    })
    .join('\n');
}

const list = fc
  .tuple(fc.array(listItem, { minLength: 1, maxLength: 4 }), fc.boolean())
  .map(([items, ordered]) => writeList(items, ordered, ''));

const block = fc.oneof(
  { weight: 2, arbitrary: headingBlock },
  { weight: 4, arbitrary: paragraph },
  { weight: 2, arbitrary: list },
  { weight: 1, arbitrary: table },
  { weight: 1, arbitrary: fencedCode },
);

const blocks = (constraints: fc.ArrayConstraints) => fc.array(block, constraints).map(join('\n\n'));

// ---------------------------------------------------------------------------
// The note
// ---------------------------------------------------------------------------

/**
 * The generated block: a heading with the name, a sentence, lines of wikilinks
 * and a repository link, as the spec gives a tool note; or lists and a table of
 * members, as it gives the other notes. The fence comments stand on their own
 * lines, with or without a blank line beside them.
 */
const generatedBlock = fc
  .tuple(
    words,
    words,
    fc.array(wikilink('|'), { maxLength: 4 }),
    fc.option(address, { nil: undefined }),
    blocks({ maxLength: 2 }),
    fc.boolean(),
  )
  .map(([name, sentence, links, repository, members, spaced]) => {
    const gap = spaced ? '\n\n' : '\n';
    const body = [
      `# ${name}`,
      `${sentence}.`,
      ...(links.length > 0 ? [links.map((written) => `- ${written}`).join('\n')] : []),
      ...(repository ? [`[Repository](${repository})`] : []),
      ...(members ? [members] : []),
    ].join('\n\n');
    return `<!-- generated:start -->${gap}${body}${gap}<!-- generated:end -->`;
  });

export type GeneratedNote = {
  /** The whole note. */
  markdown: string;
  /** Its frontmatter block, fences included, exactly as written. */
  frontmatter: string;
};

/** A whole note: frontmatter, a generated block and a free body. */
export const noteArbitrary: fc.Arbitrary<GeneratedNote> = fc
  .tuple(frontmatter, generatedBlock, blocks({ maxLength: 5 }))
  .map(([front, generated, body]) => ({
    markdown: `${front}\n${generated}\n${body ? `\n${body}\n` : ''}`,
    frontmatter: front,
  }));

/**
 * A body of nothing but hostile characters and line endings. It finds what the
 * structured notes are too well formed to find.
 */
export const hostileBodyArbitrary: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...HOSTILE_CHARACTERS, ' ', ' ', '\n', '\t'), { maxLength: 40 })
  .map(join(''));
