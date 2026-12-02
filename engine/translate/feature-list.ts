// The closed markdown feature list, as an allow-list of node types walked over
// the engine's own tree. A node type that is not named here is reported, so a
// construct nobody thought of is rejected by default.
import type { Nodes } from 'mdast';
import { fenceCommentOf, parseMarkdown, type Wikilink } from './pipeline';

/** One construct outside the feature list, with where it starts in the note. */
export type FeatureListFinding = {
  /** What the construct is, in the words of the spec's feature list. */
  construct: string;
  line: number;
  column: number;
};

/** Node types the round trip preserves. Some carry a further condition, below. */
const ALLOWED_TYPES: ReadonlySet<string> = new Set([
  'root',
  'yaml',
  'heading',
  'paragraph',
  'text',
  'emphasis',
  'strong',
  'list',
  'listItem',
  'table',
  'tableRow',
  'tableCell',
  'inlineCode',
  'code',
  'link',
  'wikilink',
  'html',
]);

/** What a rejected node type is called in a report. An unlisted type is reported under its own name. */
const CONSTRUCT_NAMES: Readonly<Record<string, string>> = {
  blockquote: 'block quote',
  break: 'hard line break',
  callout: 'callout',
  comment: 'comment',
  definition: 'reference link',
  delete: 'strikethrough',
  footnote: 'footnote',
  footnoteDefinition: 'footnote',
  footnoteReference: 'footnote',
  highlight: 'highlight',
  image: 'image',
  imageReference: 'image',
  inlineMath: 'math',
  linkReference: 'reference link',
  math: 'math',
  tag: 'tag',
  thematicBreak: 'thematic break',
};

/** Fence languages that mark a plugin block. Compared without regard to case. */
const PLUGIN_BLOCK_LANGUAGES: ReadonlySet<string> = new Set(['dataview', 'dataviewjs', 'tasks']);

/**
 * Characters that are wikilink syntax themselves. Inside a target, a heading or
 * an alias the writer cannot spell them so that they read back the same.
 */
const WIKILINK_SYNTAX = /[[\]|\\\t\r\n]/;

/**
 * Whether the writer can spell this wikilink so that it reads back the same:
 * it leads somewhere, no part holds wikilink syntax or starts or ends with
 * white space, and a heading path has no empty step.
 */
function isPlainWikilink(node: Wikilink): boolean {
  const parts = [node.path, node.alias, ...(node.heading ? node.heading.split('#') : [])];
  if (parts.some((part) => WIKILINK_SYNTAX.test(part) || part !== part.trim())) return false;
  if (node.heading && node.heading.split('#').some((step) => step === '')) return false;
  return node.path !== '' || node.heading !== '';
}

/** The characters a task box may hold: empty or done. */
const TASK_BOX_CHARACTERS: ReadonlySet<string> = new Set([' ', 'x', 'X']);

/**
 * The name of the construct this node is when it is outside the feature list,
 * or null when the node is allowed where it stands.
 */
function rejectedConstruct(node: Nodes, ancestors: readonly Nodes[]): string | null {
  const parent = ancestors[ancestors.length - 1];
  if (!ALLOWED_TYPES.has(node.type)) {
    // A callout's title is part of the callout, which is reported once.
    if (node.type === 'calloutTitle') return null;
    return CONSTRUCT_NAMES[node.type] ?? node.type;
  }
  switch (node.type) {
    case 'html':
      // Only the two fence comments, each alone as a block of the note.
      return fenceCommentOf(node.value) && parent?.type === 'root' ? null : 'raw HTML';
    case 'wikilink':
      if (node.embedded) return 'embed';
      if (node.heading.includes('^')) return 'block link';
      // HTML has no link inside a link, so the inner one would not come back.
      if (ancestors.some((ancestor) => ancestor.type === 'link')) return 'wikilink inside a link';
      return isPlainWikilink(node) ? null : 'wikilink that is not a plain target, heading and alias';
    case 'code':
      return node.lang && PLUGIN_BLOCK_LANGUAGES.has(node.lang.toLowerCase()) ? 'plugin block' : null;
    case 'tableRow':
      // GFM ignores a cell past the header's last column, so HTML would drop what it holds.
      return parent?.type === 'table' && node.children.length > (parent.children[0]?.children.length ?? 0)
        ? 'table row wider than its header'
        : null;
    case 'listItem': {
      const taskChar = node.data?.taskChar;
      return taskChar !== undefined && !TASK_BOX_CHARACTERS.has(taskChar) ? 'custom task box' : null;
    }
    default:
      return null;
  }
}

/**
 * Every construct outside the closed feature list, in the order it appears.
 * An empty list means the note is within what the round trip preserves.
 */
export function checkFeatureList(markdown: string): FeatureListFinding[] {
  const findings: FeatureListFinding[] = [];
  const walk = (node: Nodes, ancestors: readonly Nodes[]): void => {
    const construct = rejectedConstruct(node, ancestors);
    if (construct !== null) {
      findings.push({
        construct,
        line: node.position?.start.line ?? 1,
        column: node.position?.start.column ?? 1,
      });
    }
    // A comment is reported once; what it hides is not part of the note.
    if ('children' in node && node.type !== 'comment') {
      const below = [...ancestors, node];
      for (const child of node.children as Nodes[]) walk(child, below);
    }
  };
  walk(parseMarkdown(markdown), []);
  return findings;
}
