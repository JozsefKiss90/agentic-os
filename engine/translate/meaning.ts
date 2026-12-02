// What a note means, apart from how it is laid out. The round trip promises
// that this is unchanged, so it is stated here once and compared in tests.
import type { Nodes } from 'mdast';
import { parseDocument } from 'yaml';
import { fenceCommentOf, parseMarkdown } from './pipeline';

/** A node of the tree shape: its label, then its text or its children. */
export interface ShapeNode extends Array<string | ShapeNode> {}

export type NoteMeaning = {
  /** The frontmatter's values, or null when the note has none. */
  frontmatter: unknown;
  /**
   * The tree: every node's type with what tells it apart (a heading's depth, a
   * task's box, a code block's language and text). Runs of white space in
   * running text count as one space, as they do in HTML.
   */
  shape: ShapeNode;
  /** Every link target in reading order: an address, or a wikilink with its heading and alias. */
  linkTargets: string[];
};

function frontmatterValues(yaml: string): unknown {
  const document = parseDocument(yaml);
  // Frontmatter that is not YAML has no values; its text stands in for them.
  return document.errors.length > 0 ? { unreadable: yaml } : document.toJS();
}

function words(value: string): string {
  return value.replace(/[ \t\r\n]+/g, ' ').trim();
}

/** A list whose items are set apart as paragraphs. It shows only when an item holds a paragraph. */
function isLooseList(node: Extract<Nodes, { type: 'list' }>): boolean {
  const spread = node.spread === true || node.children.some((item) => item.spread === true);
  return spread && node.children.some((item) => item.children.some((child) => child.type === 'paragraph'));
}

function label(node: Nodes): string {
  switch (node.type) {
    case 'heading':
      return `heading ${node.depth}`;
    case 'list':
      return [node.ordered ? `ordered list from ${node.start ?? 1}` : 'list', ...(isLooseList(node) ? ['loose'] : [])].join(' ');
    case 'listItem':
      return node.checked === true ? 'listItem [x]' : node.checked === false ? 'listItem [ ]' : 'listItem';
    case 'table':
      return ['table', ...(node.align ?? []).map((align) => align ?? 'none')].join(' ');
    case 'code':
      return ['code', ...(node.lang ? [node.lang] : []), ...(node.meta ? [node.meta] : [])].join(' ');
    case 'html': {
      // The two fence comments are told apart; any other raw HTML is outside the feature list.
      const fence = fenceCommentOf(node.value);
      return fence ? `html ${fence}` : 'html';
    }
    case 'link':
      return node.title ? `link ${JSON.stringify(node.title)}` : 'link';
    default:
      return node.type;
  }
}

/** A table row as wide as the table: a row written short has empty cells to the last column. */
function rowShape(row: Extract<Nodes, { type: 'tableRow' }>, width: number): ShapeNode {
  const cells = row.children.map(shapeOf);
  while (cells.length < width) cells.push(['tableCell']);
  return ['tableRow', ...cells];
}

function mergeInto(target: ShapeNode, next: ShapeNode): void {
  const [, ...content] = next;
  const last = target[target.length - 1];
  const first = content[0];
  // The text on either side of the seam becomes one run of text.
  if (Array.isArray(last) && Array.isArray(first) && last[0] === 'text' && first[0] === 'text') {
    last[1] = words(`${String(last[1])}${String(first[1])}`);
    content.shift();
  }
  target.push(...content);
}

function childShapes(children: Nodes[]): ShapeNode[] {
  const shapes: ShapeNode[] = [];
  let running = '';
  const closeText = () => {
    const value = words(running);
    if (value !== '') shapes.push(['text', value]);
    running = '';
  };
  for (const child of children) {
    // Text split over neighbouring nodes is one run of text.
    if (child.type === 'text') {
      running += child.value;
      continue;
    }
    closeText();
    const shape = shapeOf(child);
    const previous = shapes[shapes.length - 1];
    // Emphasis that follows emphasis with nothing between reads as one stretch.
    if ((child.type === 'emphasis' || child.type === 'strong') && previous?.[0] === child.type) {
      mergeInto(previous, shape);
      continue;
    }
    shapes.push(shape);
  }
  closeText();
  return shapes;
}

function shapeOf(node: Nodes): ShapeNode {
  if (node.type === 'code') return [label(node), node.value];
  // A line ending inside a code span reads as a space, in markdown as in HTML.
  if (node.type === 'inlineCode') return [label(node), node.value.replace(/\r\n|\r|\n/g, ' ')];
  if (node.type === 'table') {
    const width = node.children[0]?.children.length ?? 0;
    return [label(node), ...node.children.map((row) => rowShape(row, width))];
  }
  return [label(node), ...childShapes('children' in node ? (node.children as Nodes[]) : [])];
}

function wikilinkTarget(node: Extract<Nodes, { type: 'wikilink' }>): string {
  const heading = node.heading ? `#${node.heading}` : '';
  const alias = node.alias ? `|${node.alias}` : '';
  return `${node.embedded ? '!' : ''}[[${node.path}${heading}${alias}]]`;
}

function collect(node: Nodes, meaning: NoteMeaning): void {
  if (node.type === 'yaml') meaning.frontmatter = frontmatterValues(node.value);
  if (node.type === 'link') meaning.linkTargets.push(node.url);
  if (node.type === 'wikilink') meaning.linkTargets.push(wikilinkTarget(node));
  if ('children' in node) for (const child of node.children as Nodes[]) collect(child, meaning);
}

/** The meaning of a note: its frontmatter values, its tree shape and its link targets. */
export function readMeaning(markdown: string): NoteMeaning {
  const tree = parseMarkdown(markdown);
  const meaning: NoteMeaning = { frontmatter: null, shape: shapeOf(tree), linkTargets: [] };
  collect(tree, meaning);
  return meaning;
}
