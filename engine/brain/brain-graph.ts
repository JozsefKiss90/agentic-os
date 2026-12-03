// Parsing a brain store's markdown into pages and chunks. Copied from FounderOS
// (https://github.com/Bennettxai/FounderOS), commit e26392c, lib/brain-graph.ts
// (`chunkText`, `parseNote` and the frontmatter and tag helpers they use).
// MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: only the half the radial reads is taken. The graph assembly
// (`buildBrainGraph`), the lexical embedding and its projection, and the map
// of FounderOS's agents to folders feed the /brain page's graph view, which
// is left behind. A match group the type check cannot prove is there reads as
// empty text.

export type ParsedNote = {
  slug: string;
  folder: string;
  title: string;
  wikilinks: string[];
  tags: string[];
  excerpt: string;
  wordCount: number;
  body: string;
};

/**
 * Split a note body into chunks the way an embedding pipeline would:
 * paragraph-first, merged up to ~120 words per chunk.
 */
export function chunkText(text: string): string[] {
  const CHUNK_WORDS = 120;
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  let words = 0;
  for (const p of paragraphs) {
    const w = p.split(/\s+/).length;
    if (words > 0 && words + w > CHUNK_WORDS) {
      chunks.push(current);
      current = '';
      words = 0;
    }
    current = current ? `${current}\n\n${p}` : p;
    words += w;
    while (words > CHUNK_WORDS) {
      const all = current.split(/\s+/);
      chunks.push(all.slice(0, CHUNK_WORDS).join(' '));
      current = all.slice(CHUNK_WORDS).join(' ');
      words = current ? current.split(/\s+/).length : 0;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const WIKILINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const INLINE_TAG_RE = /(?:^|\s)#([a-z0-9][\w/-]*)/gi;

function splitFrontmatter(content: string): { frontmatter: string; body: string } {
  if (!content.startsWith('---')) return { frontmatter: '', body: content };
  const end = content.indexOf('\n---', 3);
  if (end === -1) return { frontmatter: '', body: content };
  return {
    frontmatter: content.slice(3, end),
    body: content.slice(content.indexOf('\n', end + 1) + 1),
  };
}

function frontmatterTags(frontmatter: string): string[] {
  const tags: string[] = [];
  const inline = frontmatter.match(/^tags:\s*\[([^\]]*)\]/m);
  if (inline) {
    tags.push(...(inline[1] ?? '').split(',').map((t) => t.trim().replace(/^['"]|['"]$/g, '')));
  } else {
    const block = frontmatter.match(/^tags:\s*\n((?:\s*-\s*.+\n?)+)/m);
    if (block) {
      for (const line of (block[1] ?? '').split('\n')) {
        const item = line.match(/-\s*(.+)/);
        if (item) tags.push((item[1] ?? '').trim().replace(/^['"]|['"]$/g, ''));
      }
    }
  }
  return tags.filter(Boolean);
}

export function parseNote(relPath: string, content: string): ParsedNote {
  const slug = relPath.replace(/\\/g, '/').replace(/\.md$/, '');
  const folder = slug.includes('/') ? (slug.split('/')[0] ?? '(root)') : '(root)';
  const { frontmatter, body } = splitFrontmatter(content);

  const h1 = body.match(/^#\s+(.+)$/m);
  const title = h1 ? (h1[1] ?? '').trim() : (slug.split('/').pop() ?? slug);

  const wikilinks = [...body.matchAll(WIKILINK_RE)].map((m) => (m[1] ?? '').trim());
  const tags = [...new Set([...frontmatterTags(frontmatter), ...[...body.matchAll(INLINE_TAG_RE)].map((m) => m[1] ?? '')])];

  const plain = body
    .replace(WIKILINK_RE, (_m, target: string) => target.split('/').pop() ?? '')
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/[*_`>\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    slug,
    folder,
    title,
    wikilinks,
    tags,
    excerpt: plain.slice(0, 220),
    wordCount: plain ? plain.split(/\s+/).length : 0,
    body,
  };
}
