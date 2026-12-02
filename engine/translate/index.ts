// The translate functions: a note to HTML and back. This is the engine's
// interface for translation; the pipeline behind it is not imported elsewhere.
import { checkFeatureList, type FeatureListFinding } from './feature-list';
import { readMeaning, type NoteMeaning, type ShapeNode } from './meaning';
import { DATA_ATTRIBUTES, renderHtml, serialiseHtml } from './pipeline';
import { readWikilinks, type NoteWikilink } from './wikilinks';

/** A note as HTML, with wikilinks, frontmatter and the fence comments carried as data attributes. */
export function markdownToHtml(markdown: string): string {
  return renderHtml(markdown);
}

/** HTML from `markdownToHtml`, back to a note. */
export function htmlToMarkdown(html: string): string {
  return serialiseHtml(html);
}

export {
  DATA_ATTRIBUTES,
  checkFeatureList,
  readMeaning,
  readWikilinks,
  type FeatureListFinding,
  type NoteMeaning,
  type NoteWikilink,
  type ShapeNode,
};
export { type FrontmatterChange, type SpliceResult, spliceFrontmatter } from './frontmatter-splice';
export { type NormalFormResult, normaliseFrontmatter, normaliseNote } from './normal-form';
export { type BodyEditResult, spliceBodyEdit } from './body-splice';
