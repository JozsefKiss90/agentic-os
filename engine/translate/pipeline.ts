// The one parse configuration of the Markdown Engine. The feature-list check,
// the HTML rendering and the markdown serialiser all work from the tree this
// file builds, under the options below and no others.
import remarkObsidian from '@quartz-community/remark-obsidian';
import type { Element, Properties } from 'hast';
import { defaultHandlers as hastToMdastHandlers, type State as ToMdastState } from 'hast-util-to-mdast';
import type { Code, Html, Nodes as MdastNodes, Root as MdastRoot, Yaml } from 'mdast';
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';

type Wikilink = Extract<MdastNodes, { type: 'wikilink' }>;

/**
 * The options the engine ships. Every Obsidian syntax stays switched on, so
 * the feature-list check sees an embed, a callout, a tag or a comment as its
 * own node and can reject it. `escapedLineBreaks` keeps a hard break a hard
 * break if one is ever written back.
 */
export const OBSIDIAN_OPTIONS = { preset: 'strict', escapedLineBreaks: true } as const;

/** How the serialiser writes markdown: lists with `-`, everything else as remark does it. */
export const STRINGIFY_OPTIONS = { bullet: '-' } as const;

/** The two fence comments that bound the generated block. */
export const FENCE_COMMENTS = {
  start: '<!-- generated:start -->',
  end: '<!-- generated:end -->',
} as const;

export type FenceComment = keyof typeof FENCE_COMMENTS;

/** Which fence comment this raw HTML is, or null when it is anything else. */
export function fenceCommentOf(html: string): FenceComment | null {
  if (html === FENCE_COMMENTS.start) return 'start';
  if (html === FENCE_COMMENTS.end) return 'end';
  return null;
}

/** The data attributes that carry what plain HTML has no element for. */
export const DATA_ATTRIBUTES = {
  frontmatter: 'data-frontmatter',
  fenceComment: 'data-fence-comment',
  wikilinkTarget: 'data-wikilink-target',
  wikilinkAlias: 'data-wikilink-alias',
  wikilinkHeading: 'data-wikilink-heading',
} as const;

function markdownParser() {
  return unified().use(remarkParse).use(remarkGfm).use(remarkObsidian, OBSIDIAN_OPTIONS);
}

const parser = markdownParser();

/** Markdown to the engine's tree. The source is passed to the run because the strict preset reads it. */
export function parseMarkdown(markdown: string): MdastRoot {
  return parser.runSync(parser.parse(markdown), markdown) as MdastRoot;
}

function element(tagName: string, properties: Properties, children: Element['children'] = []): Element {
  return { type: 'element', tagName, properties, children };
}

const toHtml = markdownParser()
  .use(remarkRehype, {
    handlers: {
      yaml(_state, node: Yaml) {
        return element('div', { dataFrontmatter: node.value, hidden: true });
      },
      html(_state, node: Html) {
        const fence = fenceCommentOf(node.value);
        // Any other raw HTML is outside the feature list and is not rendered.
        return fence ? element('div', { dataFenceComment: fence, hidden: true }) : undefined;
      },
      wikilink(_state, node: Wikilink) {
        const properties: Properties = { dataWikilinkTarget: node.path };
        if (node.alias) properties.dataWikilinkAlias = node.alias;
        if (node.heading) properties.dataWikilinkHeading = node.heading;
        return element('a', properties, [{ type: 'text', value: node.value }]);
      },
    },
  })
  .use(rehypeStringify);

/** The text inside an element, exactly as it stands in the HTML. */
function hastToText(node: Element | Element['children'][number]): string {
  if (node.type === 'text') return node.value;
  return 'children' in node ? node.children.map(hastToText).join('') : '';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const toMarkdown = unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeRemark, {
    handlers: {
      div(state: ToMdastState, node: Element) {
        const properties = node.properties;
        if (typeof properties.dataFrontmatter === 'string') {
          const yaml: Yaml = { type: 'yaml', value: properties.dataFrontmatter };
          return yaml;
        }
        const fence = properties.dataFenceComment;
        if (fence === 'start' || fence === 'end') {
          const html: Html = { type: 'html', value: FENCE_COMMENTS[fence] };
          return html;
        }
        return hastToMdastHandlers.div(state, node);
      },
      pre(state: ToMdastState, node: Element) {
        // The stock handler trims every trailing blank line of a code block.
        // Rendering adds exactly one line ending, so exactly one is taken off.
        const code = hastToMdastHandlers.pre(state, node) as Code;
        const value = hastToText(node);
        code.value = value.endsWith('\n') ? value.slice(0, -1) : value;
        return code;
      },
      a(state: ToMdastState, node: Element) {
        const properties = node.properties;
        if (typeof properties.dataWikilinkTarget === 'string') {
          const wikilink: Wikilink = {
            type: 'wikilink',
            // The writer reads an empty value as "an empty alias was written".
            value: hastToText(node) || properties.dataWikilinkTarget,
            embedded: false,
            path: properties.dataWikilinkTarget,
            heading: text(properties.dataWikilinkHeading),
            alias: text(properties.dataWikilinkAlias),
          };
          return wikilink;
        }
        return hastToMdastHandlers.a(state, node);
      },
    },
  })
  .use(remarkGfm)
  .use(remarkObsidian, OBSIDIAN_OPTIONS)
  .use(remarkStringify, STRINGIFY_OPTIONS);

/** A note as HTML. Wikilinks, frontmatter and the fence comments are carried as data attributes. */
export function renderHtml(markdown: string): string {
  return String(toHtml.processSync(markdown));
}

/** HTML the engine rendered, back to markdown in the serialiser's one style. */
export function serialiseHtml(html: string): string {
  return String(toMarkdown.processSync(html));
}

export type { Wikilink };
