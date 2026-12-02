// The closed markdown feature list, as an allow-list of node types walked over
// the engine's own tree. A node type that is not named here is reported, so a
// construct nobody thought of is rejected by default.
import type { Nodes, Parents } from 'mdast';
import { visit } from 'unist-util-visit';
import { fenceCommentOf, parseMarkdown } from './pipeline';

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

/** The characters a task box may hold: empty or done. */
const TASK_BOX_CHARACTERS: ReadonlySet<string> = new Set([' ', 'x', 'X']);

/**
 * The name of the construct this node is when it is outside the feature list,
 * or null when the node is allowed where it stands.
 */
function rejectedConstruct(node: Nodes, parent: Parents | undefined): string | null {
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
      return node.heading.includes('^') ? 'block link' : null;
    case 'code':
      return node.lang && PLUGIN_BLOCK_LANGUAGES.has(node.lang.toLowerCase()) ? 'plugin block' : null;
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
  visit(parseMarkdown(markdown), (node, _index, parent) => {
    const construct = rejectedConstruct(node, parent);
    if (construct === null) return;
    findings.push({
      construct,
      line: node.position?.start.line ?? 1,
      column: node.position?.start.column ?? 1,
    });
  });
  return findings;
}
