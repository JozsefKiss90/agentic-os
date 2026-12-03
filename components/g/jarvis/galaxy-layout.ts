// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/knowledge-views.ts (radialLayout, egoNetwork). MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: the flat ring of clusters became the nested radial of the
// Jarvis spec (a wedge per tier divided into arcs for its clusters, free notes
// in a ninth wedge, after the ticket 08 prototype); angle is measured clockwise
// from the top; radius and size are set by authority, a catalogued star drawn smaller; needs sit in an
// inner band of their home cluster's arc; the ribbons come from the graph
// route's cluster relations; and the ego view keeps the radial and returns
// only the hops, so the page dims what is outside the two-hop neighbourhood.
import { GALAXY_LOOK } from '@/design/obelisk-palette';
import type { GraphEdge, GraphNode, KnowledgeGraph } from '@/engine/schema/graph';
import { isTool } from './graph-facts';

export type Point = { x: number; y: number };
export type Placed = Point & { node: GraphNode; r: number };
export type Wedge = { id: string; label: string; a0: number; a1: number };
export type Arc = { cluster: string; tier: string; a0: number; a1: number };
export type Ribbon = { key: string; a: string; b: string; n: number; d: string };

export type GalaxyLayout = {
  placed: Map<string, Placed>;
  /** One per tier in id order, then the ninth wedge, `notes`, for free notes. */
  wedges: Wedge[];
  arcs: Arc[];
  ribbons: Ribbon[];
};

/** The geometry, in viewBox units around 0,0. */
export const GEOMETRY = {
  wedgeInner: 56,
  wedgeOuter: 440,
  /** Where a cluster's mark sits in its arc, and where its ribbons end. */
  clusterRing: 414,
  ribbonRing: 398,
  tierLabel: 466,
  toolInner: 120,
  toolOuter: 382,
  needInner: 72,
  needOuter: 104,
  gap: 0.014,
  /** The ninth wedge's share of the turn, drawn even when it is empty. */
  notesShare: 0.06,
} as const;

/** A point at angle `a` (clockwise from the top) and radius `r`. */
export function polar(a: number, r: number): Point {
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}

/** The outline of a ring segment between two radii and two angles. */
export function ringPath(r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => {
    const { x, y } = polar(a, r);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)}A${r1},${r1} 0 ${big} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${big} 0 ${p(r0, a0)}Z`;
}

const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, 'en', { numeric: true });

/** Authority scaled 0 to 1 within a set of nodes, on a square-root scale so the crowded low end separates. */
function scale(nodes: GraphNode[]): (n: GraphNode) => number {
  const values = nodes.map((n) => n.authority);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return (n) => (max > min ? Math.sqrt((n.authority - min) / (max - min)) : 0);
}

/** Spreads `list` across the angles a0 to a1, most authority first, inward by authority. */
function spread(list: GraphNode[], a0: number, a1: number, inner: number, outer: number, t: (n: GraphNode) => number, size: (t: number, n: GraphNode) => number, out: Map<string, Placed>): void {
  const sorted = [...list].sort((a, b) => b.authority - a.authority || byId(a, b));
  sorted.forEach((node, i) => {
    const ti = t(node);
    // Most nodes sit in a narrow authority band, so a pure authority radius
    // lays a cluster out as one thin arc. A deterministic offset thickens the
    // band without breaking the reading that inward means more depended on.
    const band = sorted.length > 3 ? (((i * 7) % 9) - 4) * ((outer - inner) / 60) : 0;
    const r = Math.max(inner, Math.min(outer, outer - ti * (outer - inner) + band));
    const a = a0 + ((i + 0.5) / sorted.length) * (a1 - a0);
    out.set(node.id, { node, r: size(ti, node), ...polar(a, r) });
  });
}

export function galaxyLayout(graph: KnowledgeGraph): GalaxyLayout {
  const G = GEOMETRY;
  const tiers = graph.nodes.filter((n) => n.kind === 'tier').sort(byId);
  const clusters = graph.nodes.filter((n): n is Extract<GraphNode, { kind: 'cluster' }> => n.kind === 'cluster').sort(byId);
  const tools = graph.nodes.filter(isTool);
  const needs = graph.nodes.filter((n): n is Extract<GraphNode, { kind: 'need' }> => n.kind === 'need');
  const notes = graph.nodes.filter((n) => n.kind === 'note');

  const toolsIn = (cluster: string) => tools.filter((t) => t.cluster === cluster);
  const needsIn = (cluster: string) => needs.filter((n) => n.cluster === cluster);
  const toolScale = scale(tools);
  const needScale = scale(needs);
  const noteScale = scale(notes);
  // Authority sets a star's size; a catalogued star is small as well as faint.
  const starSize = (t: number, n: GraphNode) => (1.8 + t * 4.4) * (isTool(n) && n.status === 'catalogued' ? GALAXY_LOOK.cataloguedScale : 1);

  const placed = new Map<string, Placed>();
  const wedges: Wedge[] = [];
  const arcs: Arc[] = [];

  // A tier's sweep is its share of the catalogue plus a floor, so a small tier
  // still has an arc a label fits on.
  const weight = (tier: string) => tools.filter((t) => t.tier === tier).length + 4;
  const total = tiers.reduce((sum, t) => sum + weight(t.id), 0) || 1;
  const turn = Math.PI * 2 * (1 - G.notesShare) - G.gap * (tiers.length + 1);

  let cursor = 0;
  for (const tier of tiers) {
    const span = (turn * weight(tier.id)) / total;
    const a0 = cursor;
    const a1 = cursor + span;
    wedges.push({ id: tier.id, label: tier.label, a0, a1 });
    placed.set(tier.id, { node: tier, r: 0, ...polar((a0 + a1) / 2, G.tierLabel) });

    const own = clusters.filter((c) => c.tier === tier.id);
    const cw = (c: string) => toolsIn(c).length + needsIn(c).length + 2;
    const csum = own.reduce((sum, c) => sum + cw(c.id), 0) || 1;
    let b = a0;
    for (const cluster of own) {
      const b0 = b;
      const b1 = b + (span * cw(cluster.id)) / csum;
      arcs.push({ cluster: cluster.id, tier: tier.id, a0: b0, a1: b1 });
      placed.set(cluster.id, { node: cluster, r: 5, ...polar((b0 + b1) / 2, G.clusterRing) });
      const pad = Math.min(0.01, (b1 - b0) / 6);
      spread(toolsIn(cluster.id), b0 + pad, b1 - pad, G.toolInner, G.toolOuter, toolScale, starSize, placed);
      spread(needsIn(cluster.id), b0 + pad, b1 - pad, G.needInner, G.needOuter, needScale, () => 5, placed);
      b = b1;
    }
    cursor = a1 + G.gap;
  }

  const notesA0 = cursor;
  const notesA1 = Math.PI * 2 - G.gap;
  wedges.push({ id: 'notes', label: 'Free notes', a0: notesA0, a1: notesA1 });
  spread(notes, notesA0 + 0.01, notesA1 - 0.01, G.toolInner, G.toolOuter, noteScale, (t) => 3 + t * 2, placed);

  // At the catalogue's density every edge drawn at once is a hairball that
  // answers nothing, so the overview draws one ribbon per pair of clusters
  // that share cross-references, thicker for more, ending at each arc's middle.
  const arcAt = new Map(arcs.map((a) => [a.cluster, a]));
  const ribbons: Ribbon[] = [];
  for (const relation of graph.clusterRelations) {
    if (relation.a === relation.b) continue;
    const n = Object.values(relation.counts).reduce((sum, c) => sum + c, 0);
    const from = arcAt.get(relation.a);
    const to = arcAt.get(relation.b);
    if (n === 0 || !from || !to) continue;
    const p = polar((from.a0 + from.a1) / 2, G.ribbonRing);
    const q = polar((to.a0 + to.a1) / 2, G.ribbonRing);
    const [a, b] = relation.a < relation.b ? [relation.a, relation.b] : [relation.b, relation.a];
    ribbons.push({ key: `${a} ${b}`, a, b, n, d: `M${p.x.toFixed(1)},${p.y.toFixed(1)}Q0,0 ${q.x.toFixed(1)},${q.y.toFixed(1)}` });
  }
  ribbons.sort((x, y) => x.n - y.n);

  return { placed, wedges, arcs, ribbons };
}

/**
 * The hops from `focus` over the cross-references, two at most, each hop
 * capped so a hub's neighbourhood stays readable. Membership in a cluster or a
 * tier is not an edge, so a tier has no neighbourhood of its own.
 */
export function neighbourhood(focus: string, edges: readonly GraphEdge[], maxHops = 2, perHopCap = 90): Map<string, number> {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    for (const [x, y] of [
      [e.from, e.to],
      [e.to, e.from],
    ] as const) {
      const list = next.get(x);
      if (list) list.push(y);
      else next.set(x, [y]);
    }
  }
  const hops = new Map<string, number>([[focus, 0]]);
  let frontier = [focus];
  for (let h = 1; h <= maxHops && frontier.length > 0; h += 1) {
    const found = new Set<string>();
    for (const id of frontier) {
      for (const other of (next.get(id) ?? []).slice().sort()) {
        if (hops.has(other) || found.has(other)) continue;
        found.add(other);
        if (found.size >= perHopCap) break;
      }
      if (found.size >= perHopCap) break;
    }
    for (const id of found) hops.set(id, h);
    frontier = [...found];
  }
  return hops;
}
