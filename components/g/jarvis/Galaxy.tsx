// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// components/knowledge/KnowledgeCanvas.tsx. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: the business record kinds, the colour dimensions and the
// search are cut; the nodes are the graph route's five kinds, each drawn with
// its registry shape (engine/graph/registry.ts) and, for a tool, the status
// marks the registry names; the layout is the nested radial of
// galaxy-layout.ts; a focused node keeps the radial and dims what lies outside
// its two-hop neighbourhood; and every node is a button reached by one tab
// stop and the arrow keys.

'use client';

import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { GALAXY_LOOK, MARK_LOOK } from '@/design/obelisk-palette';
import { NODE_KIND_REGISTRY, type StatusMark } from '@/engine/graph/registry';
import type { GraphEdge, GraphNode, KnowledgeGraph } from '@/engine/schema/graph';
import { GEOMETRY, galaxyLayout, neighbourhood, polar, ringPath, type Placed } from './galaxy-layout';
import { edgeKind, markFill, markPath, nodeKind, shapePath, statusMark } from './kinds';
import { useSvgCamera } from './useSvgCamera';

const VIEW = 1000;
const LABEL_BUDGET = 22;

// useSvgCamera's arguments, named: the camera is on, leans 1.13 times toward
// the cursor, and leaves the wheel to the page.
const CAMERA_ON = true;
const CAMERA_LEAN = 1.13;
const CAMERA_TAKES_WHEEL = false;

export type GalaxyProps = {
  graph: KnowledgeGraph;
  /** The needs an implemented tool serves (graph-facts.ts). */
  covered: ReadonlySet<string>;
  focusId: string | null;
  onFocus: (id: string) => void;
};

/** What a partner hears for a node. */
function nameOf(node: GraphNode, covered: boolean): string {
  const kind = NODE_KIND_REGISTRY[node.kind].label;
  switch (node.kind) {
    case 'tool':
      return `${kind} ${node.label}, ${node.status ?? 'status not known'}`;
    case 'need':
      return `${kind} ${node.id} ${node.label}, ${covered ? 'covered' : 'uncovered'}`;
    case 'note':
      return `${kind} ${node.label}`;
    default:
      return `${kind} ${node.id} ${node.label}`;
  }
}

const short = (text: string, n = 26) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

export function Galaxy({ graph, covered, focusId, onFocus }: GalaxyProps) {
  const { svgRef, camGRef } = useSvgCamera(VIEW, CAMERA_ON, CAMERA_LEAN, CAMERA_TAKES_WHEEL);
  const layout = useMemo(() => galaxyLayout(graph), [graph]);
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);

  const focus = focusId ? byId.get(focusId) : undefined;
  const hops = useMemo(() => (focus && focus.kind !== 'tier' ? neighbourhood(focus.id, graph.edges) : null), [focus, graph.edges]);

  // Keyboard order: each tier, then each of its clusters with its tools and
  // needs, then the free notes, as the layout placed them.
  const order = useMemo(() => [...layout.placed.keys()], [layout]);
  const [cursor, setCursor] = useState<string | null>(null);
  useEffect(() => {
    if (focusId && layout.placed.has(focusId)) setCursor(focusId);
  }, [focusId, layout]);
  const stop = cursor && layout.placed.has(cursor) ? cursor : (order[0] ?? null);

  const moveTo = (id: string) => {
    setCursor(id);
    svgRef.current?.querySelector<SVGGElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const id = (event.target as Element).getAttribute('data-node');
    if (id === null) return;
    const i = order.indexOf(id);
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (i + 1) % order.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (i - 1 + order.length) % order.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = order.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onFocus(id);
      return;
    }
    const to = next === null ? undefined : order[next];
    if (to === undefined) return;
    event.preventDefault();
    moveTo(to);
  };

  // The neighbourhood's own edges, drawn only around a focus; the overview draws ribbons.
  const edges = useMemo(() => {
    if (!hops) return [];
    return graph.edges
      .filter((e) => hops.has(e.from) && hops.has(e.to))
      .map((e) => ({ e, a: layout.placed.get(e.from), b: layout.placed.get(e.to) }))
      .filter((x): x is { e: GraphEdge; a: Placed; b: Placed } => Boolean(x.a && x.b))
      .sort((x, y) => edgeKind(x.e.kind).drawOrder - edgeKind(y.e.kind).drawOrder);
  }, [hops, graph.edges, layout]);

  const labelled = useMemo(() => {
    const set = new Set<string>(focusId ? [focusId] : []);
    const first = hops ? [...hops].filter(([, h]) => h === 1).map(([id]) => id) : [];
    if (first.length <= LABEL_BUDGET) first.forEach((id) => set.add(id));
    return set;
  }, [hops, focusId]);

  const maxRibbon = Math.max(1, ...layout.ribbons.map((r) => r.n));
  const nodes = [...layout.placed.values()].sort((a, b) => NODE_KIND_REGISTRY[a.node.kind].drawOrder - NODE_KIND_REGISTRY[b.node.kind].drawOrder);
  const tierKind = nodeKind('tier');

  return (
    <div className="jv-galaxy">
      <svg
        ref={svgRef}
        data-galaxy=""
        role="group"
        aria-label="Galaxy: every tool, need, cluster and free note of the catalogue. Arrow keys move between nodes, Enter focuses one."
        viewBox={`${-VIEW / 2 - 40} ${-VIEW / 2} ${VIEW + 80} ${VIEW}`}
        preserveAspectRatio="xMidYMid meet"
        onKeyDown={onKeyDown}
      >
        <g ref={camGRef}>
          {/* A wedge per tier, and the ninth for free notes. */}
          <g>
            {layout.wedges.map((w, i) => (
              <path
                key={w.id}
                data-wedge={w.id}
                d={ringPath(GEOMETRY.wedgeInner, GEOMETRY.wedgeOuter, w.a0, w.a1)}
                fill={tierKind.colour}
                data-shape={w.id === 'notes' ? undefined : tierKind.shape}
                fillOpacity={focus?.id === w.id ? GALAXY_LOOK.wedgeFillFocused : GALAXY_LOOK.wedgeFill[i % 2]}
                stroke={focus?.id === w.id ? 'var(--g-ink)' : 'var(--g-line)'}
                strokeWidth={focus?.id === w.id ? 2 : 1}
                strokeDasharray={w.id === 'notes' ? GALAXY_LOOK.notesWedgeDash : undefined}
              />
            ))}
            {layout.arcs.map((a) => (
              <path key={a.cluster} d={ringPath(GEOMETRY.clusterRing - 12, GEOMETRY.clusterRing + 12, a.a0 + 0.003, a.a1 - 0.003)} fill="var(--g-line)" fillOpacity={0.35} />
            ))}
            {/* The ninth wedge is named, not focusable: free notes have no tier. */}
            {layout.wedges
              .filter((w) => w.id === 'notes')
              .map((w) => {
                const at = polar((w.a0 + w.a1) / 2, GEOMETRY.tierLabel);
                const count = graph.nodes.filter((n) => n.kind === 'note').length;
                return (
                  <text key="notes-label" className="jv-tier-label" x={at.x.toFixed(1)} y={at.y.toFixed(1)} textAnchor="middle" dominantBaseline="middle">
                    {`Free notes (${count})`}
                  </text>
                );
              })}
          </g>

          {/* Ribbons between clusters that share cross-references. */}
          <g opacity={hops ? GALAXY_LOOK.ribbonsWhileFocused : 1}>
            {layout.ribbons.map((r) => {
              const t = Math.sqrt(r.n / maxRibbon);
              return (
                <path key={r.key} data-ribbon={r.key} d={r.d} fill="none" stroke="var(--g-accent)" strokeOpacity={0.12 + t * 0.3} strokeWidth={0.6 + t * 5} strokeLinecap="round">
                  <title>{`${r.a} and ${r.b}: ${r.n} cross-reference${r.n === 1 ? '' : 's'}`}</title>
                </path>
              );
            })}
          </g>

          {/* The focused node's neighbourhood: its edges, by kind. */}
          <g>
            {edges.map(({ e, a, b }, i) => {
              const k = edgeKind(e.kind);
              const near = e.from === focusId || e.to === focusId;
              const mx = ((a.x + b.x) / 2) * 0.86;
              const my = ((a.y + b.y) / 2) * 0.86;
              return (
                <path
                  key={`${e.kind} ${e.from} ${e.to} ${i}`}
                  data-edge={`${e.kind} ${e.from} ${e.to}`}
                  d={`M${a.x.toFixed(1)},${a.y.toFixed(1)}Q${mx.toFixed(1)},${my.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`}
                  fill="none"
                  stroke={k.colour}
                  strokeOpacity={near ? 0.85 : 0.4}
                  strokeWidth={near ? 1.4 : 0.8}
                  strokeDasharray={k.dash}
                />
              );
            })}
          </g>

          <g>
            {nodes.map((p) => {
              const { node } = p;
              const kind = nodeKind(node.kind);
              const hop = hops?.get(node.id);
              const isFocus = node.id === focusId;
              const outside = hops !== null && hop === undefined;
              const isCovered = covered.has(node.id);
              const tabIndex = node.id === stop ? 0 : -1;
              const common = {
                'data-node': node.id,
                'data-kind': node.kind,
                'data-hop': hop,
                'data-focused': isFocus ? 'true' : undefined,
                'data-cluster': node.kind === 'need' || node.kind === 'tool' ? node.cluster : undefined,
                role: 'button',
                tabIndex,
                'aria-label': nameOf(node, isCovered),
                className: 'jv-node',
                opacity: outside ? GALAXY_LOOK.outside : 1,
                onClick: () => onFocus(node.id),
                onFocus: () => setCursor(node.id),
              } as const;

              if (node.kind === 'tier') {
                return (
                  <g key={node.id} {...common} transform={`translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`}>
                    <text className="jv-tier-label" textAnchor="middle" dominantBaseline="middle" fontWeight={isFocus ? 600 : 500}>
                      {`${node.id} ${short(node.label, 22)}`}
                    </text>
                  </g>
                );
              }

              const label = labelled.has(node.id) ? (
                <text className="jv-node-label" y={-(p.r + 9)} textAnchor="middle" fontSize={isFocus ? 15 : 11} fontWeight={isFocus ? 600 : 400}>
                  {short(node.label)}
                </text>
              ) : null;
              const ring = isFocus ? <circle r={Math.max(p.r, 5) + 8} fill="none" stroke="var(--g-ink)" strokeWidth={1.5} strokeDasharray="2 3" /> : null;

              // Every node's mark is its registry shape; for a tool, the status marks are drawn over it.
              const outline = shapePath(kind.shape, p.r);
              let mark;
              if (node.kind === 'tool') {
                const lit = node.status === 'implemented';
                mark = (
                  <>
                    <path data-star="" data-shape={kind.shape} d={outline} fill={kind.colour} style={{ opacity: lit ? 1 : GALAXY_LOOK.faint }} />
                    {(node.status === 'implemented' || node.status === 'retired') && <StatusMarkPath mark={node.status} r={p.r} />}
                  </>
                );
              } else if (node.kind === 'need') {
                mark = <path data-shape={kind.shape} d={outline} fill={isCovered ? kind.colour : 'var(--g-bg)'} stroke={kind.colour} strokeWidth={1.4} />;
              } else {
                mark = <path data-shape={kind.shape} d={outline} fill={kind.colour} fillOpacity={node.kind === 'cluster' ? 0.85 : 0.9} stroke="var(--g-ink)" strokeOpacity={0.35} strokeWidth={0.8} />;
              }

              return (
                <g key={node.id} {...common} data-status={node.kind === 'tool' ? (node.status ?? 'unknown') : undefined} data-covered={node.kind === 'need' ? String(isCovered) : undefined} transform={`translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`}>
                  {/* A wider hit area than the mark, so a small star can still be clicked. */}
                  <circle r={Math.max(7, p.r + 4)} fill="transparent" />
                  {ring}
                  {mark}
                  {label}
                  <title>{nameOf(node, isCovered)}</title>
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <GalaxyLegend />
    </div>
  );
}

/** A status mark over a star of radius `r`, in its registry shape and colour. */
function StatusMarkPath({ mark, r }: { mark: StatusMark; r: number }) {
  const look = statusMark(mark);
  const filled = markFill(look.shape);
  return (
    <path
      data-mark={mark}
      data-mark-shape={look.shape}
      d={markPath(look.shape, r)}
      fill={filled ? look.colour : 'none'}
      stroke={filled ? undefined : look.colour}
      strokeWidth={filled ? undefined : MARK_LOOK.stroke}
    />
  );
}

/** The marks the galaxy draws, by shape and in words, so it reads without colour. */
function GalaxyLegend() {
  const swatch = (children: ReactNode) => (
    <svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
  const tool = nodeKind('tool');
  const need = nodeKind('need');
  const entries: { key: string; mark: ReactNode; label: string }[] = [
    { key: 'tier', mark: swatch(<path d={ringPath(2, 8, -0.6, 0.6)} fill={nodeKind('tier').colour} fillOpacity={0.5} stroke="var(--g-line)" />), label: 'Tier: a wedge and its label' },
    { key: 'cluster', mark: swatch(<path d={shapePath(nodeKind('cluster').shape, 4.5)} fill={nodeKind('cluster').colour} />), label: 'Cluster' },
    { key: 'tool', mark: swatch(<path d={shapePath(tool.shape, 3)} fill={tool.colour} style={{ opacity: GALAXY_LOOK.faint }} />), label: 'Tool, catalogued: faint' },
    {
      key: 'implemented',
      mark: swatch(
        <>
          <path d={shapePath(tool.shape, 3)} fill={tool.colour} />
          <StatusMarkPath mark="implemented" r={3} />
        </>,
      ),
      label: statusMark('implemented').label,
    },
    {
      key: 'retired',
      mark: swatch(
        <>
          <path d={shapePath(tool.shape, 3)} fill={tool.colour} style={{ opacity: GALAXY_LOOK.faint }} />
          <StatusMarkPath mark="retired" r={3} />
        </>,
      ),
      label: statusMark('retired').label,
    },
    { key: 'need', mark: swatch(<path d={shapePath(need.shape, 4.5)} fill="var(--g-bg)" stroke={need.colour} strokeWidth={1.4} />), label: 'Need: hollow uncovered, filled covered' },
    { key: 'note', mark: swatch(<path d={shapePath(nodeKind('note').shape, 4.5)} fill={nodeKind('note').colour} />), label: 'Free note' },
  ];
  return (
    <ul className="jv-legend" aria-label="Legend">
      {entries.map((e) => (
        <li key={e.key}>
          {e.mark}
          <span>{e.label}</span>
        </li>
      ))}
      <li className="jv-legend-note">Nearer the centre and larger: more authority</li>
    </ul>
  );
}
