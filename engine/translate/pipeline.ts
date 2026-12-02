// The one parse configuration of the Markdown Engine. The feature-list check,
// the HTML rendering and the markdown serialiser all work from the tree this
// file builds, under the options below and no others.
import remarkObsidian from '@quartz-community/remark-obsidian';
import type { Element, Properties } from 'hast';
import { defaultHandlers as hastToMdastHandlers, type State as ToMdastState } from 'hast-util-to-mdast';
import type { Code, Html, InlineCode, Link, Nodes as MdastNodes, Root as MdastRoot, Yaml } from 'mdast';
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype, { defaultHandlers as mdastToHastHandlers } from 'remark-rehype';
import remarkStringify, { type Options as RemarkStringifyOptions } from 'remark-stringify';
import { unified } from 'unified';

type Wikilink = Extract<MdastNodes, { type: 'wikilink' }>;

/**
 * The options the engine ships. Every Obsidian syntax stays switched on, so
 * the feature-list check sees an embed, a callout, a tag or a comment as its
 * own node and can reject it. `escapedLineBreaks` keeps a hard break a hard
 * break if one is ever written back.
 */
export const OBSIDIAN_OPTIONS = { preset: 'strict', escapedLineBreaks: true } as const;

/**
 * How the serialiser writes markdown. Three settings, each there because the
 * round-trip property failed without it (see docs/adr/0001):
 *
 * - `bullet`: lists are written with `-`.
 * - `resourceLink`: a link is always `[text](address)`. The short `<address>`
 *   form breaks when the address starts with `#`, which the plugin escapes.
 * - `unsafe`: a `#` in running text is escaped whenever something follows it.
 *   The plugin escapes a `#` only where it sees a tag could start, and misses
 *   one at the end of a text node, where `\_#` before `_a_` came back as a tag.
 */
export const STRINGIFY_OPTIONS: RemarkStringifyOptions = {
  bullet: '-',
  resourceLink: true,
  unsafe: [
    {
      character: '#',
      after: '[^\\s]',
      inConstruct: 'phrasing',
      notInConstruct: ['destinationLiteral', 'destinationRaw'],
    },
  ],
};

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
  linkAddress: 'data-link-address',
  codeSpan: 'data-code-span',
  codeMeta: 'data-code-meta',
} as const;

/** The schemes a rendered link may lead to. Any other, `javascript:` and `data:` among them, is not followed. */
const FOLLOWED_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto']);

/**
 * Whether a browser may follow this address: it has a followed scheme, or none
 * and so stays in the vault. The address is the one HTML writes, with white
 * space and control characters already encoded, so a scheme cannot hide behind them.
 */
function isFollowedAddress(href: string): boolean {
  const colon = href.indexOf(':');
  if (colon === -1) return true;
  // A `/`, `?` or `#` before the first colon makes the colon part of a path.
  if (/[/?#]/.test(href.slice(0, colon))) return true;
  return FOLLOWED_SCHEMES.has(href.slice(0, colon).toLowerCase());
}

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
      link(state, node: Link) {
        const rendered = mdastToHastHandlers.link(state, node) as Element;
        // HTML writes an address with its unsafe characters encoded. When that
        // changes it, the address as written is carried beside it.
        if (rendered.properties.href !== node.url) rendered.properties.dataLinkAddress = node.url;
        // A link that could run script when clicked keeps its address as data only.
        if (!isFollowedAddress(String(rendered.properties.href ?? ''))) {
          delete rendered.properties.href;
          rendered.properties.dataLinkAddress = node.url;
        }
        return rendered;
      },
      inlineCode(state, node: InlineCode) {
        const rendered = mdastToHastHandlers.inlineCode(state, node) as Element;
        // HTML counts a run of white space as one space; a code span does not.
        // A line ending inside a code span reads as a space, so it is carried as one.
        const value = node.value.replace(/\r\n|\r|\n/g, ' ');
        // A span of nothing but spaces shows as one space that HTML will not drop.
        const shown = value.replace(/\s+/g, ' ').trim() || '\u00a0';
        if (value !== shown) {
          rendered.properties.dataCodeSpan = value;
          // The element shows what HTML would show anyway, so that reading it
          // back never has to guess which white space belonged to the span.
          rendered.children = [{ type: 'text', value: shown }];
        }
        return rendered;
      },
      code(state, node: Code) {
        const rendered = mdastToHastHandlers.code(state, node) as Element;
        const code = rendered.children[0];
        if (node.meta && code?.type === 'element') code.properties.dataCodeMeta = node.meta;
        return rendered;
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

const htmlReader = unified()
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
      li(state: ToMdastState, node: Element) {
        const item = hastToMdastHandlers.li(state, node);
        // The stock handler guesses, and reads an item holding a nested list of
        // two items as set apart. Rendering writes a `<p>` in exactly the items
        // that are, so that is what is read back.
        item.spread = node.children.some((child) => child.type === 'element' && child.tagName === 'p');
        return item;
      },
      pre(state: ToMdastState, node: Element) {
        // The stock handler trims every trailing blank line of a code block.
        // Rendering adds exactly one line ending, so exactly one is taken off.
        const code = hastToMdastHandlers.pre(state, node) as Code;
        const value = hastToText(node);
        code.value = value.endsWith('\n') ? value.slice(0, -1) : value;
        const inner = node.children[0];
        const meta = inner?.type === 'element' ? inner.properties.dataCodeMeta : undefined;
        if (typeof meta === 'string') code.meta = meta;
        return code;
      },
      code(state: ToMdastState, node: Element) {
        const span = hastToMdastHandlers.code(state, node) as InlineCode;
        if (typeof node.properties.dataCodeSpan === 'string') span.value = node.properties.dataCodeSpan;
        return span;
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
        const link = hastToMdastHandlers.a(state, node);
        if (typeof properties.dataLinkAddress === 'string') link.url = properties.dataLinkAddress;
        return link;
      },
    },
  })
  .freeze();

// The writer is the parser's own configuration with the serialiser added. Only
// its `stringify` is called: the plugin's tree passes read the markdown source
// by position, and a tree that came from HTML has no markdown source.
const markdownWriter = markdownParser().use(remarkStringify, STRINGIFY_OPTIONS).freeze();

/** A note as HTML. Wikilinks, frontmatter and the fence comments are carried as data attributes. */
export function renderHtml(markdown: string): string {
  return String(toHtml.processSync(markdown));
}

/** HTML the engine rendered, back to markdown in the serialiser's one style. */
export function serialiseHtml(html: string): string {
  const tree = htmlReader.runSync(htmlReader.parse(html)) as MdastRoot;
  return markdownWriter.stringify(tree);
}

export type { Wikilink };
