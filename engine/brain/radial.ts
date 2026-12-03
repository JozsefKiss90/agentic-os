// The brain observatory's radial: a markdown store's folders, pages, chunks
// and wikilinks, every number read from the store. Adapted from FounderOS
// (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/gbrain-observatory.ts (`buildObservatoryData` and `pageHealth`).
// MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: FounderOS's two demo-mode helpers, `isFilming` and
// `demoContextHealth` from its lib/demo-mode, are gone: while filming they put
// a scripted context health in place of the store's. Here the health is
// always the store's own, and a store that is not configured, missing or
// empty is the route's answer (engine/routes/brain.ts), never invented data. The cluster
// colours, the status line and the canvas's per-note dot budget are left to
// the page, which draws them; the age of a page is counted in calendar days
// to the day the engine counts from (AGENTIC_OS_TODAY), so it is the same in
// every time zone and on every run of a test.
import { chunkText, parseNote } from './brain-graph';
import type { StorePage } from '../read/brain-store';

export type BrainCluster = { key: string; name: string; pages: number };

/** One page of the store, every number real. */
export type BrainPage = {
  /** Index into `clusters`. */
  c: number;
  /** Display file name: the base name, with its parent folder when another page shares it. */
  t: string;
  title: string;
  chunks: number;
  words: number;
  /** Whole calendar days since last modified. */
  days: number;
  /** Calendar year of last modification. */
  year: number;
  excerpt: string;
  /** Resolved wikilinks touching this page. */
  links: number;
  /** Word count of each chunk (first 24). */
  chunkWords: number[];
  /** Context health 0-100: how far a page can still be trusted as context. */
  health: number;
};

export type BrainRadial = {
  totalPages: number;
  totalChunks: number;
  /** Resolved wikilinks between pages, each pair once. */
  wikilinks: number;
  /** Folders by page count, ties by name; past seven the tail folds into `misc`. */
  clusters: BrainCluster[];
  /** Grouped by cluster, in path order within one. */
  pages: BrainPage[];
  /** Index pairs into `pages`: the resolved wikilinks. */
  links: [number, number][];
  /** Percent of pages changed in the last 30 days, and untouched for 90 or more; null with no pages. */
  freshPct: number | null;
  stalePct: number | null;
  /** Pages last modified per year, oldest first. */
  years: { year: number; count: number }[];
};

/**
 * Context health, 0-100, from signals the store itself yields:
 *
 *   freshness     45%  mtime decay: full at <=30d, floored at 0.2 past a year
 *   connectedness 25%  resolved wikilink degree: an isolated page rots unseen
 *   substance     30%  body length plus chunk density, so stubs score low
 */
export function pageHealth(p: { days: number | null; links: number; words: number; chunkWords: number[] }): number {
  // no mtime is not evidence of rot: score freshness neutral rather than dead
  const freshness = p.days == null ? 0.6 : p.days <= 30 ? 1 : Math.max(0.2, 1 - ((p.days - 30) / 335) * 0.8);
  const connectedness = Math.min(1, p.links / 4); // 4+ links = fully woven in
  const body = Math.min(1, p.words / 400);
  const avgChunk = p.chunkWords.length > 0 ? p.chunkWords.reduce((s, n) => s + n, 0) / p.chunkWords.length : 0;
  const density = Math.min(1, avgChunk / 180);
  const substance = 0.6 * body + 0.4 * density;
  return Math.round(100 * (0.45 * freshness + 0.25 * connectedness + 0.3 * substance));
}

const MAX_LOBES = 7;
const DAY_MS = 86_400_000;

/** A local day as a count of days, so two days subtract to whole days. */
function dayNumber(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

/** The radial of the store's pages, aged against `today` (YYYY-MM-DD). */
export function buildRadial(raw: readonly StorePage[], today: string): BrainRadial {
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  const todayNumber = dayNumber(ty, tm, td);
  const parsed = raw.map((n) => {
    const note = parseNote(n.path, n.content);
    return { note, mtimeMs: n.mtimeMs, chunks: Math.max(1, chunkText(note.body).length) };
  });
  type Parsed = (typeof parsed)[number];

  // folders by page count; top lobes keep their name, the tail folds into misc
  const byFolder = new Map<string, Parsed[]>();
  for (const p of parsed) {
    const list = byFolder.get(p.note.folder) ?? [];
    list.push(p);
    byFolder.set(p.note.folder, list);
  }
  const folders = [...byFolder.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const head = folders.length > MAX_LOBES ? folders.slice(0, MAX_LOBES - 1) : folders;
  const tail = folders.length > MAX_LOBES ? folders.slice(MAX_LOBES - 1) : [];
  const groups: { key: string; name: string; items: Parsed[] }[] = head.map(([name, items]) => ({ key: name, name, items }));
  if (tail.length > 0) groups.push({ key: 'misc', name: 'misc', items: tail.flatMap(([, items]) => items) });

  const clusters: BrainCluster[] = groups.map((g) => ({ key: g.key, name: g.name, pages: g.items.length }));

  // shared basenames (every skill ships a SKILL.md) get their parent folder
  // in the display name so labels stay unambiguous
  const baseOf = (slug: string) => slug.split('/').pop() ?? slug;
  const baseCounts = new Map<string, number>();
  for (const p of parsed) baseCounts.set(baseOf(p.note.slug), (baseCounts.get(baseOf(p.note.slug)) ?? 0) + 1);

  const ordered: { p: Parsed; c: number; t: string }[] = [];
  const slugToIndex = new Map<string, number>();
  groups.forEach((g, ci) => {
    for (const p of g.items) {
      const base = baseOf(p.note.slug);
      const display = (baseCounts.get(base) ?? 0) > 1 ? p.note.slug.split('/').slice(-2).join('/') : base;
      slugToIndex.set(p.note.slug.toLowerCase(), ordered.length);
      if (!slugToIndex.has(base.toLowerCase())) slugToIndex.set(base.toLowerCase(), ordered.length);
      ordered.push({ p, c: ci, t: `${display}.md` });
    }
  });

  // resolve wikilinks between pages (dedupe, drop self-links)
  const seen = new Set<string>();
  const links: [number, number][] = [];
  ordered.forEach(({ p }, i) => {
    for (const target of p.note.wikilinks) {
      const t = target.toLowerCase().replace(/\.md$/, '');
      const j = slugToIndex.get(t) ?? slugToIndex.get(t.split('/').pop() ?? '');
      if (j == null || j === i) continue;
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push([i, j]);
    }
  });

  const degree = new Array<number>(ordered.length).fill(0);
  for (const [i, j] of links) {
    degree[i] = (degree[i] ?? 0) + 1;
    degree[j] = (degree[j] ?? 0) + 1;
  }

  const pages: BrainPage[] = ordered.map(({ p, c, t }, i) => {
    const modified = new Date(p.mtimeMs);
    const days = Math.max(0, todayNumber - dayNumber(modified.getFullYear(), modified.getMonth() + 1, modified.getDate()));
    const chunkWords = chunkText(p.note.body)
      .slice(0, 24)
      .map((chunk) => chunk.split(/\s+/).filter(Boolean).length);
    const linked = degree[i] ?? 0;
    return {
      c,
      t,
      title: p.note.title,
      chunks: p.chunks,
      words: p.note.wordCount,
      days,
      year: modified.getFullYear(),
      excerpt: p.note.excerpt,
      links: linked,
      chunkWords,
      health: pageHealth({ days, links: linked, words: p.note.wordCount, chunkWords }),
    };
  });

  const percent = (n: number) => (pages.length > 0 ? Math.round((n / pages.length) * 100) : null);
  const yearCounts = new Map<number, number>();
  for (const page of pages) yearCounts.set(page.year, (yearCounts.get(page.year) ?? 0) + 1);

  return {
    totalPages: pages.length,
    totalChunks: parsed.reduce((s, p) => s + p.chunks, 0),
    wikilinks: links.length,
    clusters,
    pages,
    links,
    freshPct: percent(pages.filter((p) => p.days <= 30).length),
    stalePct: percent(pages.filter((p) => p.days >= 90).length),
    years: [...yearCounts.entries()].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count })),
  };
}
