// The wikilinks of a note, read from the engine's one parse, so lint resolves
// exactly the links the rendering and the serialiser see.
import type { Nodes } from 'mdast';
import { parseMarkdown } from './pipeline';

/** One wikilink of a note: what it leads to and where it starts. */
export type NoteWikilink = {
  /** The note part of the target; empty for a link to a heading of the same note. */
  target: string;
  /** The heading part, without `#`; empty when there is none. */
  heading: string;
  line: number;
  column: number;
};

/**
 * Every wikilink of the note, in the order it appears. A link inside a comment
 * is not part of the note and is left out.
 */
export function readWikilinks(markdown: string): NoteWikilink[] {
  const links: NoteWikilink[] = [];
  const walk = (node: Nodes): void => {
    if (node.type === 'wikilink') {
      links.push({
        target: node.path,
        heading: node.heading,
        line: node.position?.start.line ?? 1,
        column: node.position?.start.column ?? 1,
      });
    }
    if ('children' in node && node.type !== 'comment') for (const child of node.children as Nodes[]) walk(child);
  };
  walk(parseMarkdown(markdown));
  return links;
}
