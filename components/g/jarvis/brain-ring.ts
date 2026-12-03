// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// components/GBrainRadial.tsx (`buildRing`, the ring radii and the freshness and
// health ramps). MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: the ring's geometry is lifted out of the component into pure
// functions over the brain route's answer, every spoke carries the polar
// position of its pearl, the health colours are the kit's status slots
// instead of FounderOS's mint and amber, the folders take the ring's own
// colours (design/jarvis-tokens.ts), and the keyboard order (each folder, then its
// pages round the ring) is derived beside the geometry. The viewBox is
// widened so the outermost pearls lie inside the panel.
import type { BrainPage, BrainRadial } from '@/engine/brain/radial';
import { ringColour } from '@/design/obelisk-palette';
import { plural } from './words';

/** Outer-ring pearl budget: the largest pages of each folder, in proportion. */
export const SHOW_MAX = 66;
/** The viewBox span: wide enough for the longest spoke's pearl (386 + 220 + 20) and its hit area, which bled past the frame in FounderOS. */
export const VB = 1340;

export const RING = {
  disc: 252,
  base: 300,
  pill: 322,
  track: 386,
  pearlGap: 20,
  sectorArc: 344,
} as const;

export type Spoke = {
  /** Index into the answer's pages. */
  pi: number;
  c: number;
  /** Degrees, 0 = right, clockwise. */
  angle: number;
  trackLen: number;
  page: BrainPage;
};
export type Sector = { c: number; a0: number; a1: number };
export type Ring = { sectors: Sector[]; spokes: Spoke[]; shownPages: number };

export function buildRing(data: Pick<BrainRadial, 'clusters' | 'pages' | 'totalPages'>): Ring {
  const sectors: Sector[] = [];
  const spokes: Spoke[] = [];
  if (data.clusters.length === 0) return { sectors, spokes, shownPages: 0 };

  // budget pages per folder proportionally (min 3, never more than it has)
  const per = data.clusters.map((c) => Math.min(c.pages, Math.max(3, Math.round((SHOW_MAX * c.pages) / data.totalPages))));
  let excess = per.reduce((s, n) => s + n, 0) - SHOW_MAX;
  for (let i = per.length - 1; excess > 0 && i >= 0; i--) {
    const cut = Math.min(excess, Math.max(0, (per[i] ?? 0) - 3));
    per[i] = (per[i] ?? 0) - cut;
    excess -= cut;
  }

  const shown = per.reduce((s, n) => s + n, 0);
  const GAP = 4; // degrees between sectors
  const usable = 360 - GAP * data.clusters.length;
  const maxWords = Math.max(1, ...data.pages.map((p) => p.words));
  let a = -90;
  data.clusters.forEach((_cl, ci) => {
    const budget = per[ci] ?? 0;
    const span = (usable * budget) / shown;
    const a0 = a;
    const a1 = a + span;
    sectors.push({ c: ci, a0, a1 });
    const members = data.pages
      .map((p, pi) => ({ p, pi }))
      .filter((x) => x.p.c === ci)
      .sort((x, y) => y.p.chunks - x.p.chunks)
      .slice(0, budget);
    const inset = Math.min(4, span / (members.length + 1));
    members.forEach((m, i) => {
      const t = members.length === 1 ? 0.5 : i / (members.length - 1);
      spokes.push({
        pi: m.pi,
        c: ci,
        angle: a0 + inset + (span - inset * 2) * t,
        trackLen: 70 + 150 * Math.sqrt(m.p.words / maxWords),
        page: m.p,
      });
    });
    a = a1 + GAP;
  });
  return { sectors, spokes, shownPages: shown };
}

/** The radius of a spoke's pearl. */
export const pearlRadius = (spoke: Spoke): number => RING.track + spoke.trackLen + RING.pearlGap;

/** Where a folder's pearl sits: mid-sector, on one of three staggered radii. */
export function folderPoint(sector: Sector): { x: number; y: number } {
  const mid = ((sector.a0 + sector.a1) / 2) * (Math.PI / 180);
  const r = 172 + (sector.c % 3) * 26;
  return { x: Math.cos(mid) * r, y: Math.sin(mid) * r };
}

/** An arc of the sector ring. */
export function sectorPath(sector: Sector, r: number = RING.sectorArc): string {
  const a0 = (sector.a0 * Math.PI) / 180;
  const a1 = (sector.a1 * Math.PI) / 180;
  const large = sector.a1 - sector.a0 > 180 ? 1 : 0;
  return `M ${(Math.cos(a0) * r).toFixed(1)} ${(Math.sin(a0) * r).toFixed(1)} A ${r} ${r} 0 ${large} 1 ${(Math.cos(a1) * r).toFixed(1)} ${(Math.sin(a1) * r).toFixed(1)}`;
}

/** A folder's colour: the ring's own colours, in turn, none a decision-class colour or Signal Mint. */
export const folderColour = (c: number): string => ringColour(c);

/** Context health: green above half, then amber, then red. */
export function healthColour(health: number): string {
  if (health >= 50) return 'var(--g-ok)';
  if (health >= 25) return 'var(--g-warn)';
  return 'var(--g-err)';
}

export function freshLabel(days: number): string {
  if (days === 0) return 'changed today';
  return days === 1 ? 'changed 1 day ago' : `changed ${days} days ago`;
}

/** A keyboard stop of the ring: a folder pearl or a page pearl. */
export type RingStop = { kind: 'folder'; c: number } | { kind: 'page'; pi: number };

export const stopKey = (stop: RingStop): string => (stop.kind === 'folder' ? `folder:${stop.c}` : `page:${stop.pi}`);

/** Keyboard order: each folder, then the pages of it the ring shows, round the ring. */
export function ringOrder(ring: Ring): RingStop[] {
  const order: RingStop[] = [];
  for (const sector of ring.sectors) {
    order.push({ kind: 'folder', c: sector.c });
    for (const spoke of ring.spokes) if (spoke.c === sector.c) order.push({ kind: 'page', pi: spoke.pi });
  }
  return order;
}

/** What a partner hears for a page. */
export function pageName(page: BrainPage, folder: string): string {
  return `Page ${page.title} (${page.t}) in ${folder}: ${plural(page.words, 'word')}, ${plural(page.chunks, 'chunk')}, ${plural(page.links, 'link')}, ${freshLabel(page.days)}, context health ${page.health}%`;
}

/** What a partner hears for a folder. */
export function folderName(name: string, pages: number): string {
  return `Folder ${name}: ${plural(pages, 'page')}`;
}

